"""
Serviço da Central Unificada de Digitalizadoras (SRP) — SIGAD FCJA.
Unifica o recebimento automático de documentos digitalizados pelos equipamentos do laboratório:
  1. Zeutschel OmniScan 12 (via 'Mover Job completo para' -> subpasta omniscan/ ou Agente Ponte)
  2. Image Access BookTEK 5 Scan2Net (http://192.168.1.50 -> Transport SMB/FTP -> booktek5/ ou HTTP)
  3. CZUR Planetary Scanner (via pasta de exportação -> subpasta czur/ ou Agente Ponte)
Permite pré-visualização (inclusive de matrizes TIFF), cálculo automático do tamanho físico real
em centímetros/milímetros e captura direta no servidor sem reenvio pesado pelo navegador.
"""

import base64
import io
import os
import platform
import re
import shutil
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image, ImageDraw
import pypdf
from sqlalchemy.orm import Session

import database
from models.componente_digital import ComponenteDigitalModel
from models.documento import DocumentoModel
from models.dossie import UnidadeArquivamentoModel
from models.quadro_arranjo import NoQuadroArranjoModel
from services.archivematica_service import obter_config_archivematica
from services.auditoria_service import registrar_evento
from services.controle_qualidade_service import (
    avaliar_conformidade_quadro2,
    obter_checklist_padrao_documento,
)
from services.fixidade_service import calcular_hash_sha256, identificar_formato_e_genero
from services.metrologia_optica_service import calcular_dimensoes_fisicas_arquivo
from services.nomenclatura_codearq_service import (
    gerar_nome_representante_digital_codearq,
    sanitizar_segmento_codearq,
)
from services.protocolo_service import gerar_numero_protocolo
from services.temporalidade_service import calcular_temporalidade_documento


EXTENSOES_ACEITAS_BANDEJA = {
    "tif": "tiff",
    "tiff": "tiff",
    "pdf": "pdf",
    "jpg": "tiff",
    "jpeg": "tiff",
    "png": "tiff",
    "docx": "docx",
    "doc": "docx",
    "xlsx": "xlsx",
    "xls": "xlsx",
    "csv": "xlsx",
}

MAPA_MAQUINAS_SCANNER = {
    "omniscan": {
        "codigo": "OMNISCAN_12",
        "nome": "Zeutschel OmniScan 12",
        "subpasta": "omniscan",
    },
    "booktek5": {
        "codigo": "BOOKTEK_5",
        "nome": "BookTEK 5 (Scan2Net 192.168.1.50)",
        "subpasta": "booktek5",
    },
    "czur": {
        "codigo": "CZUR",
        "nome": "CZUR Scanner Planetário",
        "subpasta": "czur",
    },
    "geral": {
        "codigo": "HOT_FOLDER",
        "nome": "Bandeja Geral de Rede",
        "subpasta": "geral",
    },
}

# Cache em memória para evitar reabrir matrizes TIFF grandes a cada polling da bandeja
_CACHE_METROLOGIA_BANDEJA: Dict[Tuple[str, int, int, float], Dict[str, Any]] = {}


def _limpar_nome_pasta(texto: str) -> str:
    return re.sub(r'[<>:"/\\|?*]', "_", str(texto or ""))


def _codificar_item_id(rel_path: str) -> str:
    norm = rel_path.replace("\\", "/").lstrip("/")
    return base64.urlsafe_b64encode(norm.encode("utf-8")).decode("ascii").rstrip("=")


def _decodificar_item_id(item_id: str) -> str:
    padding = "=" * (-len(item_id) % 4)
    rel = base64.urlsafe_b64decode((item_id + padding).encode("ascii")).decode("utf-8")
    base_abs = os.path.abspath(database.PASTA_ENTRADA_SCANNERS)
    alvo_abs = os.path.abspath(os.path.join(base_abs, rel))
    if not alvo_abs.startswith(base_abs + os.sep) and alvo_abs != base_abs:
        raise ValueError("Caminho inválido na bandeja de digitalização.")
    return alvo_abs


def _obter_fator_calibracao_maquina(cfg: Any, subpasta: str) -> float:
    mapa_attr = {
        "omniscan": "fator_calibracao_omniscan",
        "booktek5": "fator_calibracao_booktek5",
        "czur": "fator_calibracao_czur",
    }
    attr = mapa_attr.get(subpasta, "")
    raw = getattr(cfg, attr, "1.000") if (cfg and attr) else "1.000"
    try:
        val = float(str(raw or "1.0").replace(",", "."))
        return val if 0.1 <= val <= 10.0 else 1.0
    except Exception:
        return 1.0


def listar_bandeja_digitalizadoras(db: Session) -> Dict[str, Any]:
    """
    Varre o diretório monitorado PASTA_ENTRADA_SCANNERS (omniscan, booktek5, czur, geral),
    calcula automaticamente as dimensões físicas reais (cm/mm) via DPI e retorna a fila pronta.
    """
    cfg = obter_config_archivematica(db)
    base_dir = database.PASTA_ENTRADA_SCANNERS
    os.makedirs(base_dir, exist_ok=True)
    for sub in ("omniscan", "booktek5", "czur", "geral"):
        os.makedirs(os.path.join(base_dir, sub), exist_ok=True)

    agora = time.time()
    itens: List[Dict[str, Any]] = []
    contagem_por_maquina = {"OMNISCAN_12": 0, "BOOKTEK_5": 0, "CZUR": 0, "HOT_FOLDER": 0}

    for root, dirs, files in os.walk(base_dir):
        # Ignora diretórios ocultos/cache de miniaturas
        dirs[:] = [d for d in dirs if not d.startswith(".")]
        for nome_arq in sorted(files):
            if nome_arq.startswith(".") or nome_arq.startswith("~$"):
                continue
            baixo = nome_arq.lower()
            if baixo.endswith((".tmp", ".part", ".crdownload", ".lock")):
                continue

            ext_real = os.path.splitext(nome_arq)[1].lower().lstrip(".")
            if ext_real not in EXTENSOES_ACEITAS_BANDEJA:
                continue

            abs_path = os.path.join(root, nome_arq)
            try:
                st = os.stat(abs_path)
            except OSError:
                continue

            # Ignora arquivos vazios ou que acabaram de iniciar gravação (< 0.4s) via SMB
            if st.st_size == 0 or (agora - st.st_mtime) < 0.4:
                continue

            rel_path = os.path.relpath(abs_path, base_dir).replace("\\", "/")
            partes = rel_path.split("/")
            subpasta = partes[0].lower() if len(partes) > 1 else "geral"
            info_maq = MAPA_MAQUINAS_SCANNER.get(subpasta, MAPA_MAQUINAS_SCANNER["geral"])
            fator_cal = _obter_fator_calibracao_maquina(cfg, subpasta)

            chave_cache = (abs_path, st.st_size, st.st_mtime_ns, round(fator_cal, 4))
            metro = _CACHE_METROLOGIA_BANDEJA.get(chave_cache)
            if metro is None:
                metro = calcular_dimensoes_fisicas_arquivo(
                    abs_path, ext=ext_real, fator_calibracao=fator_cal
                )
                if len(_CACHE_METROLOGIA_BANDEJA) > 500:
                    _CACHE_METROLOGIA_BANDEJA.clear()
                _CACHE_METROLOGIA_BANDEJA[chave_cache] = metro

            cod_maq = info_maq["codigo"]
            contagem_por_maquina[cod_maq] = contagem_por_maquina.get(cod_maq, 0) + 1
            item_id = _codificar_item_id(rel_path)

            itens.append(
                {
                    "itemId": item_id,
                    "nomeArquivo": nome_arq,
                    "ext": ext_real,
                    "extensaoReal": ext_real,
                    "extSigad": EXTENSOES_ACEITAS_BANDEJA[ext_real],
                    "caminhoRelativo": rel_path,
                    "codigoMaquina": cod_maq,
                    "nomeMaquina": info_maq["nome"],
                    "codigoScanner": cod_maq,
                    "nomeScanner": info_maq["nome"],
                    "subpasta": subpasta,
                    "tamanhoBytes": st.st_size,
                    "recebidoEm": datetime.fromtimestamp(st.st_mtime).strftime("%d/%m/%Y %H:%M:%S"),
                    "timestampMtime": st.st_mtime,
                    "miniaturaUrl": f"/api/digitalizacao/bandeja/{item_id}/miniatura",
                    "possuiMiniatura": ext_real in ("tif", "tiff", "jpg", "jpeg", "png", "pdf"),
                    "metrologia": metro,
                    "conformidadeQuadro2": avaliar_conformidade_quadro2(
                        ext=ext_real,
                        categoria="",
                        suporte_fisico="",
                        resolucao_dpi=int(metro.get("resolucaoDpi") or 0),
                        compressao_matriz=str(metro.get("compressaoMatriz") or ""),
                        modo_cor=str(metro.get("modoCor") or ""),
                    ),
                }
            )

    # Ordena pelos mais recentes primeiro (ou ordem numérica natural dentro do mesmo lote)
    itens.sort(key=lambda x: (-int(x["timestampMtime"]), x["nomeArquivo"]))

    subpastas_dict = {
        "omniscan": os.path.join(base_dir, "omniscan"),
        "booktek5": os.path.join(base_dir, "booktek5"),
        "czur": os.path.join(base_dir, "czur"),
    }

    return {
        "diretorioMonitorado": base_dir,
        "subpastas": subpastas_dict,
        "subpastasScanners": subpastas_dict,
        "totalAguardando": len(itens),
        "contagemPorMaquina": contagem_por_maquina,
        "urlBooktek5": getattr(cfg, "url_scanner_booktek5", "") or "http://192.168.1.50",
        "fatoresCalibracao": {
            "omniscan": getattr(cfg, "fator_calibracao_omniscan", "1.000") or "1.000",
            "booktek5": getattr(cfg, "fator_calibracao_booktek5", "1.000") or "1.000",
            "czur": getattr(cfg, "fator_calibracao_czur", "1.000") or "1.000",
        },
        "itens": itens,
    }


def gerar_miniatura_jpeg_bandeja(item_id: str) -> bytes:
    """
    Converte sob demanda matrizes TIFF (.tif/.tiff), JPEG, PNG ou a 1ª imagem embutida de um PDF
    em uma miniatura JPEG leve (320x320) para pré-visualização imediata no navegador.
    """
    abs_path = _decodificar_item_id(item_id)
    if not os.path.isfile(abs_path):
        raise FileNotFoundError("Arquivo não encontrado na bandeja das digitalizadoras.")

    ext = os.path.splitext(abs_path)[1].lower().lstrip(".")

    if ext in ("tif", "tiff", "jpg", "jpeg", "png", "bmp", "webp"):
        with Image.open(abs_path) as img:
            try:
                img.seek(0)
            except Exception:
                pass
            quadro = img.convert("RGB")
            quadro.thumbnail((360, 360), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            quadro.save(buf, format="JPEG", quality=82)
            return buf.getvalue()

    if ext == "pdf":
        # Tenta extrair a imagem raster principal da 1ª página do PDF digitalizado
        try:
            reader = pypdf.PdfReader(abs_path)
            if len(reader.pages) > 0:
                page0 = reader.pages[0]
                for img_file in getattr(page0, "images", []):
                    with Image.open(io.BytesIO(img_file.data)) as pil_im:
                        quadro = pil_im.convert("RGB")
                        quadro.thumbnail((360, 360), Image.Resampling.LANCZOS)
                        buf = io.BytesIO()
                        quadro.save(buf, format="JPEG", quality=82)
                        return buf.getvalue()
        except Exception:
            pass

    # Fallback visual elegante (cartão de prévia técnica para PDF vetorial)
    placeholder = Image.new("RGB", (280, 360), (241, 245, 249))
    draw = ImageDraw.Draw(placeholder)
    draw.rectangle([16, 16, 264, 344], fill=(255, 255, 255), outline=(148, 163, 184), width=2)
    draw.rectangle([16, 16, 264, 68], fill=(30, 58, 138))
    draw.text((30, 34), f"DOCUMENTO {ext.upper()}", fill=(255, 255, 255))
    draw.text((30, 110), os.path.basename(abs_path)[:28], fill=(15, 23, 42))
    draw.text((30, 145), "Pronto para indexação", fill=(71, 85, 105))
    buf = io.BytesIO()
    placeholder.save(buf, format="JPEG", quality=85)
    return buf.getvalue()


def receber_arquivo_ponte_scanner(
    conteudo_bytes: bytes,
    nome_arquivo: str,
    scanner_origem: str = "omniscan",
) -> Dict[str, Any]:
    """
    Recebe um arquivo enviado pelo Agente Ponte (HTTP POST) de uma estação USB
    (OmniScan 12, CZUR ou BookTEK 5) e deposita na subpasta correspondente da bandeja.
    """
    sub = (scanner_origem or "geral").strip().lower()
    if sub not in MAPA_MAQUINAS_SCANNER:
        if "omni" in sub or "zeutschel" in sub:
            sub = "omniscan"
        elif "book" in sub or "scan2net" in sub:
            sub = "booktek5"
        elif "czur" in sub:
            sub = "czur"
        else:
            sub = "geral"

    nome_seguro = _limpar_nome_pasta(os.path.basename(nome_arquivo or "digitalizacao.tif"))
    ext = os.path.splitext(nome_seguro)[1].lower().lstrip(".")
    if ext not in EXTENSOES_ACEITAS_BANDEJA:
        raise ValueError(f"Extensão '.{ext}' não homologada para a bandeja de digitalização.")

    pasta_destino = os.path.join(database.PASTA_ENTRADA_SCANNERS, sub)
    os.makedirs(pasta_destino, exist_ok=True)

    caminho_final = os.path.join(pasta_destino, nome_seguro)
    if os.path.exists(caminho_final):
        base_n, sufixo_n = os.path.splitext(nome_seguro)
        stamp = datetime.now().strftime("%H%M%S")
        caminho_final = os.path.join(pasta_destino, f"{base_n}_{stamp}{sufixo_n}")

    # Grava de forma atômica usando arquivo .tmp e renomeando ao concluir
    caminho_tmp = f"{caminho_final}.tmp"
    with open(caminho_tmp, "wb") as f:
        f.write(conteudo_bytes)
    os.replace(caminho_tmp, caminho_final)
    # Como a gravação via ponte já é atômica (.tmp -> replace), ajusta mtime em -1s para listagem imediata
    ts_estavel = time.time() - 1.0
    try:
        os.utime(caminho_final, (ts_estavel, ts_estavel))
    except OSError:
        pass

    metro = calcular_dimensoes_fisicas_arquivo(caminho_final, ext=ext)
    rel_path = os.path.relpath(caminho_final, database.PASTA_ENTRADA_SCANNERS).replace("\\", "/")

    return {
        "sucesso": True,
        "itemId": _codificar_item_id(rel_path),
        "nomeArquivo": os.path.basename(caminho_final),
        "scanner": MAPA_MAQUINAS_SCANNER[sub]["nome"],
        "subpasta": sub,
        "tamanhoBytes": len(conteudo_bytes),
        "metrologia": metro,
    }


def remover_item_bandeja(item_id: str) -> bool:
    abs_path = _decodificar_item_id(item_id)
    if os.path.isfile(abs_path):
        os.remove(abs_path)
        return True
    return False


def diagnosticar_scanners_rede(db: Session) -> Dict[str, Any]:
    """
    Testa a acessibilidade do diretório Hot Folder das digitalizadoras e a conectividade HTTP
    com o scanner de rede BookTEK 5 (Scan2Net em http://192.168.1.50).
    """
    cfg = obter_config_archivematica(db)
    url_bt5 = (getattr(cfg, "url_scanner_booktek5", "") or "http://192.168.1.50").rstrip("/")
    url_wizard = f"{url_bt5}/ScanWizard.html"

    inicio = time.time()
    bt5_online = False
    status_http = 0
    detalhe_bt5 = ""

    try:
        req = urllib.request.Request(url_wizard, method="GET")
        with urllib.request.urlopen(req, timeout=2.2) as resp:
            status_http = resp.getcode()
            bt5_online = 200 <= status_http < 400
            detalhe_bt5 = f"BookTEK 5 Scan2Net ({url_bt5}) online (HTTP {status_http})."
    except urllib.error.HTTPError as e_http:
        status_http = e_http.code
        bt5_online = status_http in (200, 401, 403)
        detalhe_bt5 = f"BookTEK 5 ({url_bt5}) respondeu HTTP {status_http}."
    except Exception as e_rede:
        detalhe_bt5 = (
            f"BookTEK 5 ({url_bt5}) não alcançado neste ambiente ({e_rede.__class__.__name__}). "
            "Na LAN da FCJA, o Scan2Net fica ativo em 192.168.1.50."
        )

    latencia_ms = int((time.time() - inicio) * 1000)
    pasta_ok = os.path.isdir(database.PASTA_ENTRADA_SCANNERS) and os.access(
        database.PASTA_ENTRADA_SCANNERS, os.W_OK
    )

    return {
        "hotFolderAtivo": pasta_ok,
        "diretorioHotFolder": database.PASTA_ENTRADA_SCANNERS,
        "booktek5Online": bt5_online,
        "urlBooktek5": url_bt5,
        "urlScanWizard": url_wizard,
        "statusHttpBooktek5": status_http,
        "latenciaMs": latencia_ms,
        "mensagem": (
            f"Hot Folder ativo em '{database.PASTA_ENTRADA_SCANNERS}'. {detalhe_bt5}"
        ),
    }


def gerar_amostra_teste_scanner(scanner: str = "omniscan", dpi: int = 300) -> Dict[str, Any]:
    """
    Gera uma matriz TIFF calibrada em escala real 1:1 (ex.: Folha Manuscrito A4 a 300 DPI)
    diretamente na subpasta do scanner escolhido para validação imediata do fluxo em laboratório.
    """
    sub = scanner if scanner in ("omniscan", "booktek5", "czur") else "omniscan"
    # A4 real (21,0 x 29,7 cm): em 150 DPI = 1240 x 1754 px (leve e rápido, mantendo proporção física exata 21,0 x 29,7 cm!)
    dpi_efetivo = dpi if dpi in (150, 200, 300, 400) else 300
    w_px = int(round((21.0 / 2.54) * dpi_efetivo))
    h_px = int(round((29.7 / 2.54) * dpi_efetivo))

    img = Image.new("RGB", (w_px, h_px), (252, 249, 240))
    draw = ImageDraw.Draw(img)
    margem = max(24, w_px // 25)
    draw.rectangle(
        [margem, margem, w_px - margem, h_px - margem],
        outline=(180, 165, 135),
        width=max(2, dpi_efetivo // 100),
    )
    draw.text(
        (margem * 2, margem * 2),
        f"MATRIZ DE TESTE CALIBRADA 1:1 — {MAPA_MAQUINAS_SCANNER[sub]['nome']}",
        fill=(30, 41, 59),
    )
    draw.text(
        (margem * 2, margem * 3),
        f"Resolução Óptica: {dpi_efetivo} DPI | Dimensão Real: 21,0 x 29,7 cm (A4)",
        fill=(71, 85, 105),
    )

    buf = io.BytesIO()
    img.save(buf, format="TIFF", dpi=(dpi_efetivo, dpi_efetivo))
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    prefixo = "IMAGEM" if sub == "omniscan" else ("SCAN2NET" if sub == "booktek5" else "CZUR")
    nome_arq = f"{prefixo}_{stamp}_A4_{dpi_efetivo}dpi.tif"
    return receber_arquivo_ponte_scanner(buf.getvalue(), nome_arq, scanner_origem=sub)


def capturar_lote_bandeja_no_sigad(
    db: Session,
    item_ids: List[str],
    metadados: Dict[str, Any],
    agrupar_como_composto: bool,
    usuario_responsavel: str,
    papel_usuario: str,
    base_url: str,
    ip_origem: str = "127.0.0.1",
) -> List[Dict[str, Any]]:
    """
    Move os arquivos selecionados da Bandeja das Digitalizadoras diretamente para o
    repositório oficial PASTA_ARQUIVOS do SIGAD (sem tráfego pesado de re-upload pelo browser),
    calculando SHA-256, Protocolo NUP, Temporalidade TTD e Dimensões Físicas Reais (cm/mm).
    """
    if not item_ids:
        raise ValueError("Selecione ao menos um arquivo na Bandeja das Digitalizadoras.")

    cfg = obter_config_archivematica(db)
    arquivos_validados: List[Tuple[str, str, str, str, float]] = []
    for iid in item_ids:
        abs_p = _decodificar_item_id(iid)
        if not os.path.isfile(abs_p):
            continue
        rel_p = os.path.relpath(abs_p, database.PASTA_ENTRADA_SCANNERS).replace("\\", "/")
        sub = rel_p.split("/")[0].lower() if "/" in rel_p else "geral"
        cod_maq = MAPA_MAQUINAS_SCANNER.get(sub, MAPA_MAQUINAS_SCANNER["geral"])["codigo"]
        ext_real = os.path.splitext(abs_p)[1].lower().lstrip(".")
        fator_cal = _obter_fator_calibracao_maquina(cfg, sub)
        arquivos_validados.append((iid, abs_p, ext_real, cod_maq, fator_cal))

    if not arquivos_validados:
        raise ValueError("Os arquivos selecionados já foram capturados ou não estão mais na bandeja.")

    nucleo = str(metadados.get("nucleo") or "Fundação Casa de José Américo (FCJA)")
    sigla = str(metadados.get("sigla") or "")
    ano = int(metadados.get("ano") or datetime.now().year)
    categoria = str(metadados.get("categoria") or "Relatório")
    tipo_atividade = str(metadados.get("tipoAtividade") or "Atividade-Fim")
    codigo_classificacao = str(metadados.get("codigoClassificacao") or "")
    descricao_codigo = str(metadados.get("descricaoCodigo") or "")
    descricao_contextual = str(metadados.get("descricao") or "").strip()
    autor = str(metadados.get("autor") or "Fundação Casa de José Américo (FCJA)")
    status_documento = str(metadados.get("statusDocumento") or "ORIGINAL")
    nivel_acesso = str(metadados.get("nivelAcesso") or "OSTENSIVO")
    hipotese_legal = str(metadados.get("hipoteseLegal") or "")
    dossie_id_raw = str(metadados.get("dossieId") or "").strip()
    nomes_customizados: Dict[str, str] = metadados.get("nomesCustomizados") or {}
    arranjo_no_id_raw = str(metadados.get("arranjoNoId") or "").strip()
    unidade_info_raw = str(metadados.get("unidadeInformacao") or "ARQUIVO").strip()
    nivel_descricao = str(metadados.get("nivelDescricao") or "Item").strip()
    data_doc_original = str(metadados.get("dataDocumentoOriginal") or "").strip() or str(ano)
    local_digitalizacao = (
        str(metadados.get("localDigitalizacao") or "").strip()
        or "Laboratório Digitalih / GONGD / GEDA — FCJA"
    )
    pontos_acesso = str(metadados.get("pontosAcesso") or "").strip() or "000"
    estado_conservacao = str(metadados.get("estadoConservacao") or "Bom").strip()
    direitos_autorais = (
        str(metadados.get("direitosAutorais") or "").strip()
        or "Custódia FCJA — Lei nº 9.610/1998"
    )
    setor_origem = str(metadados.get("setorOrigem") or "").strip()
    higienizado = 1 if metadados.get("higienizadoDesmetalizado", True) else 0
    sistema_iluminacao = (
        str(metadados.get("sistemaIluminacao") or "").strip()
        or "Iluminação Planetária LED Controlada (Digitalih)"
    )
    padronizar_codearq = bool(metadados.get("padronizarNomesCodearq", False))
    padronizar_sigla_nucleo = bool(metadados.get("padronizarPelaSiglaNucleo", False))
    sigla_nucleo_pad = sanitizar_segmento_codearq(
        str(metadados.get("siglaNucleoPadronizacao") or "")
    )
    seq_nucleo_atual = 1
    if padronizar_sigla_nucleo and sigla_nucleo_pad:
        padrao_seq_nuc = re.compile(
            rf"^{re.escape(sigla_nucleo_pad)}_(\d+)(?:\.[A-Za-z0-9]+)?$",
            re.IGNORECASE,
        )
        existentes_nuc = (
            db.query(DocumentoModel.nome)
            .filter(DocumentoModel.nome.ilike(f"{sigla_nucleo_pad}_%"))
            .all()
        )
        maior_seq_nuc = 0
        for (nm_doc,) in existentes_nuc:
            m_nuc = padrao_seq_nuc.match(str(nm_doc or "").strip())
            if m_nuc:
                maior_seq_nuc = max(maior_seq_nuc, int(m_nuc.group(1)))
        seq_nucleo_atual = max(1, maior_seq_nuc + 1, len(existentes_nuc) + 1)

    no_arranjo = None
    if arranjo_no_id_raw and arranjo_no_id_raw not in ("null", "None", "NENHUM"):
        no_arranjo = (
            db.query(NoQuadroArranjoModel)
            .filter(NoQuadroArranjoModel.id == arranjo_no_id_raw)
            .first()
        )
    if no_arranjo:
        if not codigo_classificacao:
            codigo_classificacao = no_arranjo.codearq_completo
        if not descricao_codigo:
            descricao_codigo = no_arranjo.caminho_hierarquico
        if not sigla:
            sigla = no_arranjo.codearq_completo
    unidade_final = (
        no_arranjo.unidade_informacao
        if no_arranjo
        else ("ADMINISTRATIVO_APEPB" if tipo_atividade == "Atividade-Meio" else unidade_info_raw)
    )
    so_atual = f"{platform.system()} {platform.release()}".strip()

    nucleo_limpo = _limpar_nome_pasta(nucleo)
    categoria_limpa = _limpar_nome_pasta(categoria)
    subpasta_acervo = os.path.join(database.PASTA_ARQUIVOS, nucleo_limpo, str(ano), categoria_limpa)
    os.makedirs(subpasta_acervo, exist_ok=True)

    dossie_vinculado = None
    if dossie_id_raw and dossie_id_raw not in ("AVULSO", "NaN", "null", "None"):
        dossie_vinculado = (
            db.query(UnidadeArquivamentoModel)
            .filter(UnidadeArquivamentoModel.id == dossie_id_raw)
            .first()
        )
    dossie_id_final = dossie_vinculado.id if dossie_vinculado else ""
    codigo_dossie_final = dossie_vinculado.codigo_dossie if dossie_vinculado else ""
    volume_dossie_final = (dossie_vinculado.volume_atual or 1) if dossie_vinculado else 1

    calc_ttd = calcular_temporalidade_documento(
        db=db,
        ano_producao=ano,
        codigo_classificacao=codigo_classificacao,
        tipo_atividade=tipo_atividade,
        categoria=categoria,
    )

    agora_dt = datetime.now()
    data_upload = agora_dt.strftime("%d/%m/%Y")
    hora_upload = agora_dt.strftime("%H:%M:%S")
    data_hora_str = f"{data_upload} {hora_upload}"

    docs_criados_resposta: List[Dict[str, Any]] = []
    doc_principal_composto: Optional[DocumentoModel] = None

    for idx, (iid, abs_origem, ext_real, cod_maq, fator_cal) in enumerate(arquivos_validados, start=1):
        nome_orig = os.path.basename(abs_origem)
        if padronizar_sigla_nucleo and sigla_nucleo_pad:
            nome_escolhido = gerar_nome_representante_digital_codearq(
                codearq_base=sigla_nucleo_pad,
                sequencial=seq_nucleo_atual,
                ext=ext_real,
            )
            seq_nucleo_atual += 1
            if no_arranjo is not None:
                no_arranjo.proximo_sequencial_item = (no_arranjo.proximo_sequencial_item or 1) + 1
        elif padronizar_codearq and no_arranjo is not None:
            seq_item = max(1, int(no_arranjo.proximo_sequencial_item or 1))
            nome_escolhido = gerar_nome_representante_digital_codearq(
                codearq_base=no_arranjo.codearq_completo,
                sequencial=seq_item,
                ext=ext_real,
            )
            no_arranjo.proximo_sequencial_item = seq_item + 1
        else:
            nome_escolhido = _limpar_nome_pasta(nomes_customizados.get(iid) or nome_orig)
            if no_arranjo is not None:
                no_arranjo.proximo_sequencial_item = (no_arranjo.proximo_sequencial_item or 1) + 1
        if not os.path.splitext(nome_escolhido)[1]:
            nome_escolhido = f"{nome_escolhido}.{ext_real}"

        caminho_destino = os.path.join(subpasta_acervo, nome_escolhido)
        if os.path.exists(caminho_destino):
            b_n, s_n = os.path.splitext(nome_escolhido)
            nome_escolhido = f"{b_n}_{uuid.uuid4().hex[:6]}{s_n}"
            caminho_destino = os.path.join(subpasta_acervo, nome_escolhido)

        shutil.copy2(abs_origem, caminho_destino)
        tamanho_bytes = os.path.getsize(caminho_destino)
        hash_sha256 = calcular_hash_sha256(caminho_destino)
        ext_sigad = EXTENSOES_ACEITAS_BANDEJA.get(ext_real, "tiff")
        formato_mime, genero_doc = identificar_formato_e_genero(caminho_destino, ext_real)
        metro = calcular_dimensoes_fisicas_arquivo(
            caminho_destino, ext=ext_real, fator_calibracao=fator_cal
        )
        aval_q2 = avaliar_conformidade_quadro2(
            ext=ext_real,
            categoria=categoria,
            suporte_fisico=str(metadados.get("suporteFisico") or ""),
            resolucao_dpi=int(metro.get("resolucaoDpi") or 0),
            compressao_matriz=str(metro.get("compressaoMatriz") or ""),
            modo_cor=str(metro.get("modoCor") or ""),
            perfil_quadro2=str(metadados.get("perfilQuadro2") or ""),
            profundidade_cor=str(metro.get("profundidadeCor") or ""),
        )
        mapa_sw = {
            "OMNISCAN_12": "Zeutschel OmniScan V12.12 (64-Bit)",
            "BOOKTEK_5": "ScanWizard Scan2Net (BookTEK 5)",
            "CZUR": "CZUR Scanner Software",
        }
        sw_final = str(metro.get("softwareCaptura") or "") or mapa_sw.get(cod_maq, "Digitalih SIGAD FCJA")
        codearq_ref_item = no_arranjo.codearq_completo if no_arranjo else sigla
        caminho_arr_item = no_arranjo.caminho_hierarquico if no_arranjo else ""

        caminho_relativo = f"{nucleo_limpo}/{ano}/{categoria_limpa}/{nome_escolhido}"
        url_nova = f"{base_url.rstrip('/')}/arquivos/{urllib.parse.quote(caminho_relativo)}"

        if agrupar_como_composto and idx > 1 and doc_principal_composto is not None:
            # Anexa páginas 2..N como Componentes Digitais ordenados sob o mesmo NUP
            comp_anexo = ComponenteDigitalModel(
                id=str(uuid.uuid4()),
                documento_id=doc_principal_composto.id,
                ordem=idx,
                papel_componente="REPRESENTACAO_DIGITAL",
                descricao_componente=(
                    f"Página/Folha #{idx} ({cod_maq})"
                    + (f" — {metro['dimensoesFisicasTexto']}" if metro.get("dimensoesFisicasTexto") else "")
                ),
                nome_arquivo=nome_escolhido,
                ext=ext_sigad,
                formato_mime=formato_mime,
                tamanho_bytes=tamanho_bytes,
                hash_sha256=hash_sha256,
                algoritmo_hash="SHA-256",
                caminho_relativo=caminho_relativo,
                criado_em=data_hora_str,
                ultima_verificacao=data_hora_str,
                status_fixidade="INTEGRO",
            )
            db.add(comp_anexo)
            doc_principal_composto.tamanho = (doc_principal_composto.tamanho or 0) + tamanho_bytes
        else:
            doc_id = str(uuid.uuid4())
            numero_protocolo = gerar_numero_protocolo(db=db, sigla=sigla, nucleo=nucleo, ano=ano)
            novo_doc = DocumentoModel(
                id=doc_id,
                numero_protocolo=numero_protocolo,
                dossie_id=dossie_id_final,
                codigo_dossie=codigo_dossie_final,
                numero_volume=volume_dossie_final,
                tipo_atividade=tipo_atividade,
                codigo_classificacao=codigo_classificacao,
                descricao_codigo=descricao_codigo,
                nome=nome_escolhido,
                descricao=descricao_contextual,
                ext=ext_sigad,
                categoria=categoria,
                ano=ano,
                nucleo=nucleo,
                sigla=sigla,
                upload=data_upload,
                hora=hora_upload,
                url=url_nova,
                tamanho=tamanho_bytes,
                autor=autor,
                redator=str(metadados.get("redator") or "").strip()[:255],
                originador=str(metadados.get("originador") or "").strip()[:255],
                destinatario=str(metadados.get("destinatario") or "").strip()[:255],
                genero=str(metadados.get("genero") or "").strip() or genero_doc,
                status_documento=status_documento,
                meio=str(metadados.get("meio") or "DIGITAL").strip()[:50],
                fase_arquivistica=calc_ttd["fase_arquivistica"],
                prazo_corrente_anos=calc_ttd["prazo_corrente_anos"],
                prazo_intermediaria_anos=calc_ttd["prazo_intermediaria_anos"],
                ano_destinacao_final=calc_ttd["ano_destinacao_final"],
                destinacao_prevista=calc_ttd["destinacao_prevista"],
                nivel_acesso=nivel_acesso,
                hipotese_legal=hipotese_legal,
                previsao_desclassificacao=str(metadados.get("previsaoDesclassificacao") or "").strip()[:40],
                formato_mime=formato_mime,
                hash_sha256=hash_sha256,
                fixidade_verificada=1,
                ultima_verificacao_fixidade=data_hora_str,
                usuario_captura=usuario_responsavel,
                origem_captura=cod_maq,
                resolucao_dpi=int(metro.get("resolucaoDpi") or 0),
                largura_px=int(metro.get("larguraPx") or 0),
                altura_px=int(metro.get("alturaPx") or 0),
                largura_cm=str(metro.get("larguraCm") or ""),
                altura_cm=str(metro.get("alturaCm") or ""),
                dimensoes_fisicas=str(metro.get("dimensoesFisicasTexto") or ""),
                unidade_informacao=unidade_final,
                arranjo_no_id=no_arranjo.id if no_arranjo else "",
                codearq_referencia=codearq_ref_item,
                caminho_arranjo=caminho_arr_item,
                nivel_descricao=nivel_descricao,
                data_documento_original=data_doc_original,
                local_digitalizacao=local_digitalizacao,
                pontos_acesso=pontos_acesso,
                estado_conservacao=estado_conservacao,
                direitos_autorais=direitos_autorais,
                setor_origem=setor_origem,
                higienizado_desmetalizado=higienizado,
                localizacao_fisica=str(metadados.get("localizacaoFisica") or "").strip()[:500],
                suporte_fisico=str(metadados.get("suporteFisico") or "").strip()[:120],
                quantidade_itens_fisicos=str(metadados.get("quantidadeItensFisicos") or "").strip()[:80],
                acesso_fisico_permitido=str(metadados.get("acessoFisicoPermitido") or "LIVRE_COM_SUPERVISAO").strip()[:80],
                observacao_descritiva=str(metadados.get("observacaoDescritiva") or "").strip()[:1000],
                perfil_quadro2=str(aval_q2.get("codigoPerfilQuadro2") or metadados.get("perfilQuadro2") or "").strip()[:80],
                profundidade_cor=str(metro.get("profundidadeCor") or ""),
                modo_cor=str(metro.get("modoCor") or ""),
                compressao_matriz=str(metro.get("compressaoMatriz") or ""),
                perfil_cor_icc=str(metro.get("perfilCorIcc") or ""),
                software_captura=sw_final,
                sistema_operacional_captura=so_atual,
                sistema_iluminacao=sistema_iluminacao,
                status_cq="PENDENTE_CQ",
                conformidade_quadro2=aval_q2["status"],
            )
            db.add(novo_doc)
            doc_principal_composto = novo_doc

            comp_prin = ComponenteDigitalModel(
                id=str(uuid.uuid4()),
                documento_id=doc_id,
                ordem=1,
                papel_componente="PRINCIPAL",
                descricao_componente=(
                    f"Matriz capturada da digitalizadora ({cod_maq})"
                    + (f" — {metro['dimensoesFisicasTexto']}" if metro.get("dimensoesFisicasTexto") else "")
                ),
                nome_arquivo=nome_escolhido,
                ext=ext_sigad,
                formato_mime=formato_mime,
                tamanho_bytes=tamanho_bytes,
                hash_sha256=hash_sha256,
                algoritmo_hash="SHA-256",
                caminho_relativo=caminho_relativo,
                criado_em=data_hora_str,
                ultima_verificacao=data_hora_str,
                status_fixidade="INTEGRO",
            )
            db.add(comp_prin)

            registrar_evento(
                db=db,
                categoria_evento="CICLO_VIDA",
                tipo_evento="CAPTURA_DIGITALIZADORA_UNIFICADA",
                documento_id=doc_id,
                numero_protocolo=numero_protocolo,
                usuario_responsavel=usuario_responsavel,
                papel_usuario=papel_usuario,
                resultado="SUCESSO",
                hash_evidencia=hash_sha256,
                ip_origem=ip_origem,
                detalhes=(
                    f"Documento '{nome_escolhido}' recebido automaticamente da digitalizadora '{cod_maq}' "
                    f"e indexado sob protocolo {numero_protocolo}. "
                    f"Metrologia calculada: {metro.get('dimensoesFisicasTexto') or 'N/A'}."
                ),
            )

            docs_criados_resposta.append(
                {
                    "id": doc_id,
                    "numeroProtocolo": numero_protocolo,
                    "dossieId": dossie_id_final,
                    "codigoDossie": codigo_dossie_final,
                    "nome": nome_escolhido,
                    "ext": ext_sigad,
                    "categoria": categoria,
                    "ano": ano,
                    "nucleo": nucleo,
                    "sigla": sigla,
                    "upload": data_upload,
                    "hora": hora_upload,
                    "url": url_nova,
                    "tamanho": tamanho_bytes,
                    "tipoAtividade": tipo_atividade,
                    "codigoClassificacao": codigo_classificacao,
                    "descricaoCodigo": descricao_codigo,
                    "descricao": descricao_contextual,
                    "autor": autor,
                    "genero": genero_doc,
                    "statusDocumento": status_documento,
                    "meio": "DIGITAL",
                    "faseArquivistica": calc_ttd["fase_arquivistica"],
                    "prazoCorrenteAnos": calc_ttd["prazo_corrente_anos"],
                    "prazoIntermediariaAnos": calc_ttd["prazo_intermediaria_anos"],
                    "anoDestinacaoFinal": calc_ttd["ano_destinacao_final"],
                    "destinacaoPrevista": calc_ttd["destinacao_prevista"],
                    "nivelAcesso": nivel_acesso,
                    "hipoteseLegal": hipotese_legal,
                    "formatoMime": formato_mime,
                    "hashSha256": hash_sha256,
                    "fixidadeVerificada": True,
                    "ultimaVerificacaoFixidade": data_hora_str,
                    "usuarioCaptura": usuario_responsavel,
                    "origemCaptura": cod_maq,
                    "resolucaoDpi": int(metro.get("resolucaoDpi") or 0),
                    "larguraPx": int(metro.get("larguraPx") or 0),
                    "alturaPx": int(metro.get("alturaPx") or 0),
                    "larguraCm": str(metro.get("larguraCm") or ""),
                    "alturaCm": str(metro.get("alturaCm") or ""),
                    "dimensoesFisicas": str(metro.get("dimensoesFisicasTexto") or ""),
                    "unidadeInformacao": unidade_final,
                    "arranjoNoId": no_arranjo.id if no_arranjo else "",
                    "codearqReferencia": codearq_ref_item,
                    "caminhoArranjo": caminho_arr_item,
                    "nivelDescricao": nivel_descricao,
                    "dataDocumentoOriginal": data_doc_original,
                    "localDigitalizacao": local_digitalizacao,
                    "pontosAcesso": pontos_acesso,
                    "estadoConservacao": estado_conservacao,
                    "direitosAutorais": direitos_autorais,
                    "setorOrigem": setor_origem,
                    "higienizadoDesmetalizado": bool(higienizado),
                    "profundidadeCor": str(metro.get("profundidadeCor") or ""),
                    "modoCor": str(metro.get("modoCor") or ""),
                    "compressaoMatriz": str(metro.get("compressaoMatriz") or ""),
                    "perfilCorIcc": str(metro.get("perfilCorIcc") or ""),
                    "softwareCaptura": sw_final,
                    "sistemaOperacionalCaptura": so_atual,
                    "sistemaIluminacao": sistema_iluminacao,
                    "statusCq": "PENDENTE_CQ",
                    "conformidadeQuadro2": aval_q2["status"],
                    "checklistCq": obter_checklist_padrao_documento(novo_doc),
                }
            )

        # Remove da bandeja de entrada após persistência segura no repositório
        try:
            os.remove(abs_origem)
        except OSError:
            pass

    db.commit()
    return docs_criados_resposta

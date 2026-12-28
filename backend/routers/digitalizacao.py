"""
Router da Central Unificada de Digitalizadoras & Derivadas DIP Individuais (SRP) — SIGAD FCJA.
Unifica o recebimento de documentos digitalizados pelo Zeutschel OmniScan 12,
Image Access BookTEK 5 (Scan2Net 192.168.1.50) e CZUR Planetary Scanner, além de servir
cópias de difusão DIP individuais com Marca d'Água FCJA e Régua Gráfica Digital Calibrada.
"""

import io
import os
import re
import urllib.parse
from typing import Any, Dict, List, Optional, Tuple
from fastapi import APIRouter, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response
from PIL import Image
from pydantic import BaseModel

import database
from core.dependencies import exigir_papeis, extrair_agente_requisicao
from models.componente_digital import ComponenteDigitalModel
from models.documento import DocumentoModel
from services.archivematica_service import obter_config_archivematica
from services.controle_qualidade_service import (
    CRITERIOS_QUADRO5_CQ,
    PERFIS_QUADRO2_FCJA,
    exportar_planilha_apendice1_cq_xlsx,
    obter_estatisticas_controle_qualidade,
    registrar_controle_qualidade_documento,
    registrar_controle_qualidade_lote,
)
from services.ordem_digitalizacao_service import (
    ETAPAS_FLUXOGRAMA_DIGITALIH,
    SCANNERS_DIGITALIH_OPCOES,
    atualizar_etapa_ordem_digitalizacao,
    criar_ordem_digitalizacao,
    excluir_ordem_digitalizacao,
    listar_ordens_digitalizacao,
)
from services.dip_marca_dagua_service import (
    estampar_imagem_dip_bytes,
    gerar_copia_dip_documento_individual,
)
from services.metrologia_optica_service import calcular_dimensoes_fisicas_arquivo
from services.scanner_inbox_service import (
    capturar_lote_bandeja_no_sigad,
    diagnosticar_scanners_rede,
    gerar_amostra_teste_scanner,
    gerar_miniatura_jpeg_bandeja,
    listar_bandeja_digitalizadoras,
    receber_arquivo_ponte_scanner,
    remover_item_bandeja,
)

router = APIRouter()


class SimularAmostraScannerSchema(BaseModel):
    scanner: str = "omniscan"
    dpi: int = 300


class CapturarLoteBandejaSchema(BaseModel):
    itemIds: List[str]
    agruparComoComposto: bool = False
    nucleo: str
    sigla: Optional[str] = ""
    ano: int = 2026
    categoria: str = "Relatório"
    tipoAtividade: str = "Atividade-Fim"
    codigoClassificacao: Optional[str] = ""
    descricaoCodigo: Optional[str] = ""
    descricao: Optional[str] = ""
    autor: Optional[str] = "Fundação Casa de José Américo (FCJA)"
    redator: Optional[str] = ""
    originador: Optional[str] = ""
    destinatario: Optional[str] = ""
    genero: Optional[str] = ""
    meio: Optional[str] = "DIGITAL"
    statusDocumento: Optional[str] = "ORIGINAL"
    nivelAcesso: Optional[str] = "OSTENSIVO"
    hipoteseLegal: Optional[str] = ""
    previsaoDesclassificacao: Optional[str] = ""
    dossieId: Optional[str] = ""
    nomesCustomizados: Optional[Dict[str, str]] = None
    unidadeInformacao: Optional[str] = "ARQUIVO"
    arranjoNoId: Optional[str] = ""
    nivelDescricao: Optional[str] = "Item"
    dataDocumentoOriginal: Optional[str] = ""
    localDigitalizacao: Optional[str] = "Laboratório Digitalih / GONGD / GEDA — FCJA"
    pontosAcesso: Optional[str] = ""
    localizacaoFisica: Optional[str] = ""
    suporteFisico: Optional[str] = ""
    quantidadeItensFisicos: Optional[str] = ""
    acessoFisicoPermitido: Optional[str] = "LIVRE_COM_SUPERVISAO"
    observacaoDescritiva: Optional[str] = ""
    estadoConservacao: Optional[str] = "Bom"
    direitosAutorais: Optional[str] = "Custódia FCJA — Lei nº 9.610/1998"
    setorOrigem: Optional[str] = ""
    higienizadoDesmetalizado: Optional[bool] = True
    perfilQuadro2: Optional[str] = ""
    sistemaIluminacao: Optional[str] = "Iluminação Planetária LED Controlada (Digitalih)"
    padronizarNomesCodearq: Optional[bool] = False
    padronizarPelaSiglaNucleo: Optional[bool] = False
    siglaNucleoPadronizacao: Optional[str] = ""


class RegistroControleQualidadeSchema(BaseModel):
    statusCq: str = "APROVADO_CQ"
    checklist: Dict[str, str] = {}
    observacoesCq: Optional[str] = ""
    resolucaoCq: Optional[str] = ""


class ControleQualidadeLoteSchema(BaseModel):
    documentoIds: List[str]
    statusCq: str = "APROVADO_CQ"
    observacoesCq: Optional[str] = ""
    resolucaoCq: Optional[str] = ""


class CriarOrdemDigitalizacaoSchema(BaseModel):
    tituloConjunto: str
    setorOrigem: Optional[str] = "Arquivo Geral FCJA"
    solicitante: Optional[str] = ""
    unidadeInformacao: Optional[str] = "ARQUIVO"
    arranjoNoId: Optional[str] = ""
    codearqReferencia: Optional[str] = ""
    quantidadeItens: Optional[str] = ""
    suportePredominante: Optional[str] = "Papel / Documentos Avulsos"
    prioridade: Optional[str] = "NORMAL"
    criterioPriorizacao: Optional[str] = "Demanda de acesso e valor informacional"
    localAcomodacao: Optional[str] = "Estante de Entrada — Digitalih (Ordem de chegada)"
    possuiOrganizacaoPrevia: bool = True
    higienizadoDesmetalizado: bool = True
    motivoDevolucaoTriagem: Optional[str] = ""
    integridadeOriginalVerificada: bool = False
    scannerSelecionado: Optional[str] = ""
    perfilQuadro2Planejado: Optional[str] = "TEXTO_IMPRESSO_COR"
    episVerificados: bool = False
    maquinarioVerificado: bool = False
    aplicarOcrDerivadas: bool = True
    observacoes: Optional[str] = ""


class AtualizarEtapaOrdemSchema(BaseModel):
    statusEtapa: str
    possuiOrganizacaoPrevia: Optional[bool] = None
    higienizadoDesmetalizado: Optional[bool] = None
    motivoDevolucaoTriagem: Optional[str] = None
    integridadeOriginalVerificada: Optional[bool] = None
    scannerSelecionado: Optional[str] = None
    perfilQuadro2Planejado: Optional[str] = None
    episVerificados: Optional[bool] = None
    maquinarioVerificado: Optional[bool] = None
    aplicarOcrDerivadas: Optional[bool] = None
    integridadeDevolucaoConferida: Optional[bool] = None
    recebidoDevolucaoPor: Optional[str] = None
    observacoes: Optional[str] = None
    notaEtapa: Optional[str] = ""


def _limpar_pasta(texto: str) -> str:
    return re.sub(r'[<>:"/\\|?*]', "_", str(texto or ""))


def _resolver_caminho_fisico_documento(db, doc: DocumentoModel) -> str:
    caminho_padrao = os.path.join(
        database.PASTA_ARQUIVOS,
        _limpar_pasta(doc.nucleo),
        str(doc.ano),
        _limpar_pasta(doc.categoria),
        doc.nome,
    )
    if os.path.isfile(caminho_padrao):
        return caminho_padrao

    comp = (
        db.query(ComponenteDigitalModel)
        .filter(ComponenteDigitalModel.documento_id == str(doc.id))
        .order_by(ComponenteDigitalModel.ordem.asc())
        .first()
    )
    if comp and comp.caminho_relativo:
        caminho_comp = os.path.join(database.PASTA_ARQUIVOS, comp.caminho_relativo.replace("/", os.sep))
        if os.path.isfile(caminho_comp):
            return caminho_comp

    return caminho_padrao


EXTENSOES_IMAGEM_VISUALIZADOR = {"tif", "tiff", "jpg", "jpeg", "png", "bmp", "webp"}


def _coletar_paginas_imagem_documento(
    db, doc: DocumentoModel
) -> List[Tuple[str, int, str]]:
    """
    Mapeia todas as páginas/frames de imagem do documento, suportando tanto:
      1. Matriz TIFF multipágina (n_frames > 1);
      2. Documento Composto com múltiplos componentes digitais de imagem (e-ARQ 2.1.3).
    Retorna lista de (caminho_fisico, indice_frame, rotulo_pagina).
    """
    paginas: List[Tuple[str, int, str]] = []
    comps = (
        db.query(ComponenteDigitalModel)
        .filter(ComponenteDigitalModel.documento_id == str(doc.id))
        .order_by(ComponenteDigitalModel.ordem.asc())
        .all()
    )

    arquivos_candidatos: List[Tuple[str, str]] = []
    for c in comps:
        if c.caminho_relativo:
            p_abs = os.path.join(
                database.PASTA_ARQUIVOS, c.caminho_relativo.replace("/", os.sep)
            )
            ext_c = os.path.splitext(p_abs)[1].lower().lstrip(".")
            if os.path.isfile(p_abs) and ext_c in EXTENSOES_IMAGEM_VISUALIZADOR:
                arquivos_candidatos.append((p_abs, c.nome_arquivo or os.path.basename(p_abs)))

    if not arquivos_candidatos:
        p_padrao = _resolver_caminho_fisico_documento(db, doc)
        ext_p = os.path.splitext(p_padrao)[1].lower().lstrip(".")
        if os.path.isfile(p_padrao) and (
            ext_p in EXTENSOES_IMAGEM_VISUALIZADOR or (doc.ext or "").lower() == "tiff"
        ):
            arquivos_candidatos.append((p_padrao, doc.nome or os.path.basename(p_padrao)))

    for p_arq, nome_arq in arquivos_candidatos:
        try:
            with Image.open(p_arq) as im:
                n_frames = int(getattr(im, "n_frames", 1) or 1)
        except Exception:
            n_frames = 1
        for f_idx in range(n_frames):
            rotulo = (
                f"{nome_arq} (Frame {f_idx + 1}/{n_frames})"
                if n_frames > 1
                else nome_arq
            )
            paginas.append((p_arq, f_idx, rotulo))

    return paginas


@router.get("/api/digitalizacao/bandeja")
def obter_bandeja_digitalizadoras():
    """Lista os documentos recém-digitalizados aguardando indexação arquivística na Bandeja Unificada."""
    with database.SessionLocal() as db:
        return listar_bandeja_digitalizadoras(db)


@router.get("/api/digitalizacao/bandeja/{item_id}/miniatura")
def obter_miniatura_item_bandeja(item_id: str):
    """Serve miniatura JPEG leve (suporta inclusive matrizes .tif/.tiff não suportadas nativamente pelos browsers)."""
    try:
        jpeg_bytes = gerar_miniatura_jpeg_bandeja(item_id)
        return Response(
            content=jpeg_bytes,
            media_type="image/jpeg",
            headers={"Cache-Control": "private, max-age=60"},
        )
    except (FileNotFoundError, ValueError) as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.delete("/api/digitalizacao/bandeja/{item_id}")
def descartar_item_bandeja(
    item_id: str,
    authorization: Optional[str] = Header(None),
):
    """Descarta uma digitalização de teste ou duplicada da bandeja de entrada antes da captura oficial."""
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(agente, {"arquivista", "admin"}, "Descarte de Item da Bandeja de Digitalização")
    try:
        ok = remover_item_bandeja(item_id)
        if not ok:
            raise HTTPException(status_code=404, detail="Arquivo não encontrado na bandeja.")
        return {"sucesso": True, "mensagem": "Arquivo removido da bandeja de digitalização."}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/api/digitalizacao/ponte-upload")
async def receber_upload_agente_ponte(
    file: UploadFile = File(...),
    scanner: str = Form("omniscan"),
    x_scanner_bridge_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
):
    """
    Endpoint receptor do Agente Ponte FCJA (`scripts/scanners/agente_ponte_fcja.py`) para estações USB
    (Zeutschel OmniScan 12, CZUR ou BookTEK 5). Aceita chave `X-Scanner-Bridge-Key` configurada em `.env`
    ou sessão autenticada de arquivista/admin.
    """
    chave_env = (os.getenv("FCJA_SCANNER_BRIDGE_KEY") or "").strip()
    if chave_env:
        if (x_scanner_bridge_key or "").strip() != chave_env and not authorization:
            raise HTTPException(
                status_code=401,
                detail="Chave X-Scanner-Bridge-Key inválida para a Ponte de Digitalização FCJA.",
            )

    conteudo = await file.read()
    if not conteudo:
        raise HTTPException(status_code=400, detail="Arquivo enviado pela estação de digitalização está vazio.")

    try:
        return receber_arquivo_ponte_scanner(
            conteudo_bytes=conteudo,
            nome_arquivo=file.filename or "digitalizacao.tif",
            scanner_origem=scanner,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/api/digitalizacao/simular-amostra")
def simular_amostra_calibrada_scanner(
    dados: SimularAmostraScannerSchema,
    authorization: Optional[str] = Header(None),
):
    """
    Deposita uma matriz TIFF A4 calibrada 1:1 (ex.: 300 DPI -> 21,0 x 29,7 cm) na subpasta da
    digitalizadora escolhida para homologação imediata do fluxo sem precisar acionar o hardware físico.
    """
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(agente, {"arquivista", "admin"}, "Geração de Matriz de Homologação na Bandeja")
    return gerar_amostra_teste_scanner(scanner=dados.scanner, dpi=dados.dpi)


@router.post("/api/digitalizacao/diagnosticar")
def diagnosticar_digitalizadoras():
    """Executa diagnóstico do Hot Folder unificado e conectividade HTTP com o BookTEK 5 (192.168.1.50)."""
    with database.SessionLocal() as db:
        return diagnosticar_scanners_rede(db)


@router.post("/api/digitalizacao/bandeja/capturar")
def capturar_arquivos_da_bandeja(
    dados: CapturarLoteBandejaSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    """
    Captura oficialmente os arquivos selecionados na Bandeja das Digitalizadoras dentro do SIGAD FCJA,
    gerando Protocolo NUP, Hash SHA-256, Temporalidade TTD e Dimensões Físicas Reais (cm/mm) diretamente no servidor.
    """
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(agente, {"arquivista", "admin"}, "Captura Oficial da Bandeja das Digitalizadoras")

    base_url = str(request.base_url).rstrip("/") if request else "http://localhost:8000"
    ip = request.client.host if (request and request.client) else "127.0.0.1"

    with database.SessionLocal() as db:
        try:
            docs = capturar_lote_bandeja_no_sigad(
                db=db,
                item_ids=dados.itemIds,
                metadados=dados.model_dump(),
                agrupar_como_composto=bool(dados.agruparComoComposto),
                usuario_responsavel=agente["nome"],
                papel_usuario=agente["papel"],
                base_url=base_url,
                ip_origem=ip,
            )
            return {
                "sucesso": True,
                "totalCapturados": len(docs),
                "documentos": docs,
            }
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))


@router.get("/api/documentos/{doc_id}/download-dip")
def baixar_copia_dip_documento_individual(
    doc_id: str,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    """
    Gera e baixa sob demanda a Cópia de Difusão (DIP) de um documento individual do acervo
    com Marca d'Água institucional da FCJA e Faixa Externa de Escala Física Real (cm/mm),
    mantendo a matriz original 100% intacta.
    """
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="pesquisador")
    ip = request.client.host if (request and request.client) else "127.0.0.1"

    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == str(doc_id)).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado no acervo.")

        nivel = (doc.nivel_acesso or "OSTENSIVO").upper()
        if nivel != "OSTENSIVO" and agente["papel"] not in ("arquivista", "admin"):
            raise HTTPException(
                status_code=403,
                detail="Documento com restrição de acesso (LAI/LGPD). Apenas Arquivistas ou Administradores podem gerar derivada.",
            )

        caminho_fisico = _resolver_caminho_fisico_documento(db, doc)
        try:
            conteudo, media_type, nome_saida = gerar_copia_dip_documento_individual(
                db=db,
                doc=doc,
                caminho_fisico=caminho_fisico,
                usuario_responsavel=agente["nome"],
                ip_origem=ip,
            )
        except FileNotFoundError as e:
            raise HTTPException(status_code=404, detail=str(e))
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))

    nome_ascii = urllib.parse.quote(nome_saida)
    return Response(
        content=conteudo,
        media_type=media_type,
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{nome_ascii}",
        },
    )


@router.get("/api/documentos/{doc_id}/imagem-info")
def obter_metadados_visualizador_imagem(
    doc_id: str,
    authorization: Optional[str] = Header(None),
):
    """
    Retorna informações de paginação (suporte a TIFF multipágina e Documento Composto)
    e metadados ópticos/técnicos (Quadro 3 FCJA) para o visualizador integrado no navegador.
    """
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="pesquisador")
    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == str(doc_id)).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado.")
        if (doc.nivel_acesso or "OSTENSIVO").upper() == "SIGILOSO_LAI" and agente["papel"] == "pesquisador":
            raise HTTPException(status_code=403, detail="Acesso restrito por grau de sigilo (LAI).")

        paginas = _coletar_paginas_imagem_documento(db, doc)
        if not paginas:
            raise HTTPException(
                status_code=404,
                detail="Componente digital de imagem não localizado em disco.",
            )

        p0, _, _ = paginas[0]
        ext_real = os.path.splitext(p0)[1].lower().lstrip(".")
        metro = calcular_dimensoes_fisicas_arquivo(p0, ext=ext_real)

        return {
            "documentoId": doc.id,
            "numeroProtocolo": doc.numero_protocolo or "",
            "nome": doc.nome or "",
            "extReal": ext_real,
            "totalPaginas": len(paginas),
            "paginas": [
                {"numero": idx + 1, "rotulo": rot}
                for idx, (_, _, rot) in enumerate(paginas)
            ],
            "larguraPx": doc.largura_px or metro.get("larguraPx") or 0,
            "alturaPx": doc.altura_px or metro.get("alturaPx") or 0,
            "resolucaoDpi": doc.resolucao_dpi or metro.get("resolucaoDpi") or 0,
            "dimensoesFisicas": doc.dimensoes_fisicas or metro.get("dimensoesFisicasTexto") or "",
            "modoCor": doc.modo_cor or metro.get("modoCor") or "",
            "profundidadeCor": doc.profundidade_cor or metro.get("profundidadeCor") or "",
            "compressaoMatriz": doc.compressao_matriz or metro.get("compressaoMatriz") or "",
        }


@router.get("/api/documentos/{doc_id}/visualizar-imagem")
def renderizar_imagem_navegador(
    doc_id: str,
    pagina: int = Query(1, ge=1),
    dip: bool = Query(False),
    rotacao: int = Query(0),
    max_px: int = Query(2400, ge=400, le=4500),
    authorization: Optional[str] = Header(None),
):
    """
    Converte sob demanda matrizes TIFF (.tif/.tiff — Bitonal, 8/16 bits Cinza, CMYK ou 24 bits RGB,
    inclusive multipágina) e imagens de alta resolução em JPEG compatível com qualquer navegador,
    permitindo alternar ao vivo entre Matriz Original Limpa e Prévia DIP (Marca d'Água FCJA + Régua 1:1),
    com rotação real de layout (0°, 90°, 180°, 270°) sem corte de bordas no scroll.
    """
    rotacao_norm = (rotacao % 360 + 360) % 360
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="pesquisador")
    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == str(doc_id)).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado.")
        if (doc.nivel_acesso or "OSTENSIVO").upper() == "SIGILOSO_LAI" and agente["papel"] == "pesquisador":
            raise HTTPException(status_code=403, detail="Acesso restrito por grau de sigilo (LAI).")

        paginas = _coletar_paginas_imagem_documento(db, doc)
        if not paginas:
            raise HTTPException(status_code=404, detail="Arquivo de imagem não encontrado em disco.")

        idx = min(max(0, pagina - 1), len(paginas) - 1)
        caminho_arq, frame_idx, _ = paginas[idx]

        if dip and frame_idx == 0:
            cfg = obter_config_archivematica(db)
            jpeg_bytes = estampar_imagem_dip_bytes(
                caminho_imagem=caminho_arq,
                cfg=cfg,
                protocolo_nup=doc.numero_protocolo or "",
                aip_uuid=doc.aip_uuid_archivematica or "",
            )
            if rotacao_norm in (90, 180, 270):
                with Image.open(io.BytesIO(jpeg_bytes)) as im_dip:
                    im_rot = im_dip.rotate(-rotacao_norm, expand=True)
                    buf_dip = io.BytesIO()
                    im_rot.save(buf_dip, format="JPEG", quality=90)
                    jpeg_bytes = buf_dip.getvalue()
            return Response(
                content=jpeg_bytes,
                media_type="image/jpeg",
                headers={"Cache-Control": "no-store"},
            )

        try:
            with Image.open(caminho_arq) as im:
                if frame_idx > 0:
                    try:
                        im.seek(frame_idx)
                    except EOFError:
                        im.seek(0)
                # Normaliza qualquer modo (1-bit, I;16, CMYK, RGBA) para RGB de exibição web
                if im.mode == "I;16":
                    quadro = im.point(lambda i: i * (1.0 / 256)).convert("L").convert("RGB")
                elif im.mode == "RGBA":
                    fundo = Image.new("RGB", im.size, (255, 255, 255))
                    fundo.paste(im, mask=im.split()[3])
                    quadro = fundo
                else:
                    quadro = im.convert("RGB")

                if max(quadro.size) > max_px:
                    quadro.thumbnail((max_px, max_px), Image.Resampling.LANCZOS)

                if rotacao_norm in (90, 180, 270):
                    quadro = quadro.rotate(-rotacao_norm, expand=True)

                buf = io.BytesIO()
                quadro.save(buf, format="JPEG", quality=90)
                jpeg_out = buf.getvalue()
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Falha ao decodificar matriz de imagem: {e}")

    return Response(
        content=jpeg_out,
        media_type="image/jpeg",
        headers={"Cache-Control": "private, max-age=120"},
    )


@router.get("/api/digitalizacao/controle-qualidade/criterios")
def listar_criterios_quadro5_cq():
    """Retorna os 11+1 critérios oficiais do Quadro 5 (pág. 20) e Apêndice 1 (pág. 39) das Diretrizes FCJA."""
    return {
        "criterios": [
            {"chave": ch, "titulo": tit, "definicao": df}
            for ch, tit, df in CRITERIOS_QUADRO5_CQ
        ]
    }


@router.post("/api/documentos/{doc_id}/controle-qualidade")
def salvar_controle_qualidade_documento(
    doc_id: str,
    dados: RegistroControleQualidadeSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    """Registra o parecer do Controle de Qualidade da Imagem (Quadro 5 das Diretrizes FCJA)."""
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(agente, {"arquivista", "admin"}, "Controle de Qualidade da Imagem (Quadro 5 FCJA)")
    ip = request.client.host if (request and request.client) else "127.0.0.1"

    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == str(doc_id)).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado.")
        res = registrar_controle_qualidade_documento(
            db=db,
            doc=doc,
            status_cq=dados.statusCq,
            checklist=dados.checklist,
            observacoes_cq=dados.observacoesCq or "",
            usuario_responsavel=agente["nome"],
            ip_origem=ip,
            resolucao_cq=dados.resolucaoCq or "",
        )
        return {"sucesso": True, **res}


@router.get("/api/digitalizacao/quadro2/perfis")
def listar_perfis_quadro2_fcja():
    """Retorna os 11 perfis oficiais do Quadro 2 (págs. 15–16 das Diretrizes de Digitalização FCJA)."""
    return {"perfis": PERFIS_QUADRO2_FCJA}


@router.get("/api/digitalizacao/controle-qualidade/estatisticas")
def obter_metricas_cq_melhoria_continua():
    """Retorna indicadores de Controle de Qualidade e ranking de não conformidades do Quadro 5 (Seção 6, pág. 20)."""
    with database.SessionLocal() as db:
        return obter_estatisticas_controle_qualidade(db)


@router.post("/api/digitalizacao/controle-qualidade/lote")
def aplicar_controle_qualidade_em_lote(
    dados: ControleQualidadeLoteSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    """Aplica Controle de Qualidade em lote ou sobre amostra estatística (Seção 6, pág. 20)."""
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(agente, {"auxiliar", "arquivista", "admin"}, "Controle de Qualidade em Lote (Quadro 5 FCJA)")
    ip = request.client.host if (request and request.client) else "127.0.0.1"
    with database.SessionLocal() as db:
        try:
            return registrar_controle_qualidade_lote(
                db=db,
                documento_ids=dados.documentoIds,
                status_cq=dados.statusCq,
                observacoes_cq=dados.observacoesCq or "",
                resolucao_cq=dados.resolucaoCq or "",
                usuario_responsavel=agente["nome"],
                ip_origem=ip,
            )
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))


@router.get("/api/digitalizacao/ordens")
def listar_ordens_digitalih(status_etapa: Optional[str] = Query("")):
    """Lista as Ordens / Solicitações de Digitalização no Laboratório Digitalih (Quadro 1 & Figura 1)."""
    with database.SessionLocal() as db:
        return listar_ordens_digitalizacao(db, status_etapa=status_etapa or "")


@router.post("/api/digitalizacao/ordens")
def registrar_ordem_digitalih(
    dados: CriarOrdemDigitalizacaoSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    """Registra um novo Formulário de Solicitação e Recebimento de Digitalização no Digitalih (Quadro 1)."""
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(agente, {"auxiliar", "arquivista", "admin"}, "Registro de Ordem de Digitalização (Quadro 1)")
    ip = request.client.host if (request and request.client) else "127.0.0.1"
    with database.SessionLocal() as db:
        try:
            ordem = criar_ordem_digitalizacao(
                db=db,
                dados=dados.model_dump(),
                usuario_responsavel=agente["nome"],
                papel_usuario=agente["papel"],
                ip_origem=ip,
            )
            return {"sucesso": True, "ordem": ordem}
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))


@router.put("/api/digitalizacao/ordens/{ordem_id}/etapa")
def atualizar_etapa_ordem_digitalih(
    ordem_id: str,
    dados: AtualizarEtapaOrdemSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    """Atualiza etapa do fluxograma (Figura 1) e checklists de preparo/EPI/maquinário/devolução (Quadro 1)."""
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(agente, {"auxiliar", "arquivista", "admin"}, "Atualização de Etapa de Digitalização (Quadro 1)")
    ip = request.client.host if (request and request.client) else "127.0.0.1"
    payload = {k: v for k, v in dados.model_dump().items() if v is not None}
    with database.SessionLocal() as db:
        try:
            ordem = atualizar_etapa_ordem_digitalizacao(
                db=db,
                ordem_id=ordem_id,
                dados=payload,
                usuario_responsavel=agente["nome"],
                papel_usuario=agente["papel"],
                ip_origem=ip,
            )
            return {"sucesso": True, "ordem": ordem}
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))


@router.delete("/api/digitalizacao/ordens/{ordem_id}")
def remover_ordem_digitalih(
    ordem_id: str,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    """Exclui uma ordem de digitalização (somente Arquivista ou Administrador)."""
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(agente, {"arquivista", "admin"}, "Exclusão de Ordem de Digitalização")
    ip = request.client.host if (request and request.client) else "127.0.0.1"
    with database.SessionLocal() as db:
        ok = excluir_ordem_digitalizacao(
            db=db,
            ordem_id=ordem_id,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip,
        )
        if not ok:
            raise HTTPException(status_code=404, detail="Ordem de digitalização não encontrada.")
        return {"sucesso": True}


@router.get("/api/digitalizacao/controle-qualidade/exportar-apendice1")
def baixar_planilha_apendice1_cq(
    unidade: Optional[str] = Query(None),
    arranjo_no_id: Optional[str] = Query(None),
):
    """
    Exporta a Planilha Oficial de Controle de Qualidade — APÊNDICE 1 (pág. 39 das Diretrizes FCJA)
    em formato Excel (.xlsx) com todas as 12 colunas normativas.
    """
    with database.SessionLocal() as db:
        q = db.query(DocumentoModel)
        if arranjo_no_id:
            q = q.filter(DocumentoModel.arranjo_no_id == str(arranjo_no_id))
        elif unidade and unidade.upper() not in ("TODAS", "TODOS", ""):
            q = q.filter(DocumentoModel.unidade_informacao == unidade.upper())
        docs = q.order_by(DocumentoModel.id.desc()).all()
        xlsx_bytes = exportar_planilha_apendice1_cq_xlsx(docs)

    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": 'attachment; filename="Planilha_Controle_Qualidade_Apendice1_FCJA.xlsx"',
        },
    )

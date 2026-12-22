"""
Serviço de Pré-Extração Local de Conteúdo, Propriedades Internas, OCR (Tesseract) e Heurísticas LGPD (SRP)
— SIGAD FCJA.

Responsabilidades:
  1. Extrair texto nativo, contagem de páginas/planilhas, software gerador e metadados embutidos
     de PDF, DOCX, XLSX, CSV e imagens (TIFF/PNG/JPEG);
  2. Executar OCR local via Tesseract (quando disponível no servidor/estação) sem falhar caso ausente;
  3. Gerar miniatura JPEG otimizada em Base64 (máx. 1024 px) de imagens/TIFFs e PDFs escaneados para
     alimentar modelos de Visão Computacional local (Ollama Multimodal);
  4. Inferir heurísticas completas para as 4 abas: Ano de Produção, Data(s) do Original, Originador,
     Setor de Origem, Meio (Digital vs. Híbrido), Status (Original/Minuta/Cópia), Suporte Físico,
     Quantidade de Itens/Páginas, Previsão de Desclassificação, Observação Descritiva, Tipologia,
     Gênero, 3 a 5 Pontos de Acesso e Alerta LGPD/LAI.
"""

import base64
import datetime
import io
import os
import re
import shutil
import xml.etree.ElementTree as ET
import zipfile
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image
import pypdf


MESES_PT = {
    "janeiro": "01",
    "fevereiro": "02",
    "março": "03",
    "marco": "03",
    "abril": "04",
    "maio": "05",
    "junho": "06",
    "julho": "07",
    "agosto": "08",
    "setembro": "09",
    "outubro": "10",
    "novembro": "11",
    "dezembro": "12",
}

MAPA_TIPOLOGIAS_HEURISTICA: List[Tuple[str, str, str]] = [
    (r"\bof[íi]cio\b", "Ofício", "Textual"),
    (r"\bata\s+d[aeo]\b|\bata\s+n[ºo°]?\b", "Ata", "Textual"),
    (r"\bportaria\b", "Portaria", "Textual"),
    (r"\bdecreto\b", "Decreto", "Textual"),
    (r"\bnota\s+t[ée]cnica\b", "Nota técnica", "Textual"),
    (r"\brelat[óo]rio\b|\bdiagn[óo]stico\b", "Relatório", "Textual"),
    (r"\bmemorando\b", "Memorando", "Textual"),
    (r"\bparecer\b", "Parecer", "Textual"),
    (r"\bedital\b", "Edital", "Textual"),
    (r"\bcontrato\b|\bconv[êe]nio\b", "Contrato", "Textual"),
    (r"\bformul[áa]rio\b|\bquestion[áa]rio\b", "Formulário", "Textual"),
    (r"\bmanual\b|\bdiretrizes\b|\binstru[çc][ãa]o\b", "Manual", "Textual"),
    (r"\bartigo\b|\bresenha\b|\bensaio\b", "Artigo/texto/resenha", "Textual"),
    (r"\bprontu[áa]rio\b", "Prontuário", "Textual"),
    (r"\bcadastro\b|\bficha\b", "Cadastro", "Textual"),
    (r"\bcarta\b|\bprezado\b|\bmeu\s+caro\b", "Correspondência / Carta", "Textual"),
    (r"\bmanuscrito\b", "Manuscrito", "Textual"),
    (r"\bplanta\b", "Planta / Mapa Cartográfico", "Cartográfico"),
    (r"\bmapa\b|\bcartogr", "Planta / Mapa Cartográfico", "Cartográfico"),
    (r"\bnegativo\b|\bdiapositivo\b", "Negativo Fotográfico / Diapositivo", "Iconográfico"),
    (r"\bfotografia\b|\bretrato\b|\bfoto\b", "Fotografia", "Iconográfico"),
    (r"\bgravura\b|\bcartaz\b|\bdesenho\b", "Gravura / Cartaz / Desenho", "Iconográfico"),
]

PADROES_SETOR_ORIGEM_FCJA: List[Tuple[str, str]] = [
    (r"\bdigitalih\b|\blaborat[óo]rio\s+de\s+digitaliza", "Laboratório Digitalih / GONGD / GEDA"),
    (r"\bgongd\b|\bnormaliza[çc][ãa]o\s+e\s+gest[ãa]o\s+documental", "Gerência Operacional de Normalização e Gestão Documental (GONGD)"),
    (r"\bgeda\b|\bger[êe]ncia\s+executiva\s+de\s+documenta[çc][ãa]o\s+e\s+arquivo", "Gerência Executiva de Documentação e Arquivo (GEDA)"),
    (r"\barquivo\s+dos\s+governadores\b", "Arquivo dos Governadores — FCJA"),
    (r"\bhemeroteca\b|\bbiblioteca\b", "Biblioteca & Hemeroteca — FCJA"),
    (r"\bmuseu\s+casa\s+de\s+jos[ée]\s+am[ée]rico\b|\bmuseu\b", "Museu Casa de José Américo — FCJA"),
    (r"\bmemorial\s+da\s+democracia\b", "Memorial da Democracia da Paraíba — FCJA"),
    (r"\bpresid[êe]ncia\b", "Presidência — FCJA"),
    (r"\bdiretoria\s+administrativa\b|\badministra[çc][ãa]o\b|\brecursos\s+humanos\b", "Diretoria Administrativa — FCJA"),
]

PADROES_ORIGINADOR_EXTERNO: List[Tuple[str, str]] = [
    (r"\bsecties\b|\bsecretaria\s+de\s+estado\s+da\s+ci[êe]ncia", "SECTIES — Secretaria de Estado da Ciência, Tecnologia, Inovação e Ensino Superior"),
    (r"\bfapesq\b|\bfunda[çc][ãa]o\s+de\s+apoio\s+[àa]\s+pesquisa", "FAPESQ-PB — Fundação de Apoio à Pesquisa do Estado da Paraíba"),
    (r"\bsecult\b|\bsecretaria\s+de\s+estado\s+da\s+cultura", "SECULT-PB — Secretaria de Estado da Cultura da Paraíba"),
    (r"\bapepb\b|\barquivo\s+p[úu]blico\s+do\s+estado\s+da\s+para[íi]ba", "APEPB — Arquivo Público do Estado da Paraíba"),
    (r"\bufpb\b|\buniversidade\s+federal\s+da\s+para[íi]ba", "UFPB — Universidade Federal da Paraíba"),
    (r"\buepb\b|\buniversidade\s+estadual\s+da\s+para[íi]ba", "UEPB — Universidade Estadual da Paraíba"),
    (r"\bifpb\b|\binstituto\s+federal\s+da\s+para[íi]ba", "IFPB — Instituto Federal da Paraíba"),
    (r"\bfunda[çc][ãa]o\s+casa\s+de\s+jos[ée]\s+am[ée]rico\b|\bfcja\b", "Fundação Casa de José Américo (FCJA)"),
]

STOPWORDS_PT = {
    "para", "como", "mais", "sobre", "entre", "pelo", "pela", "pelos", "pelas",
    "este", "esta", "estes", "estas", "esse", "essa", "isso", "aquilo", "onde",
    "quando", "muito", "mesmo", "também", "tambem", "foram", "será", "sera",
    "sendo", "tendo", "após", "apos", "desde", "contra", "através", "atraves",
    "estado", "documento", "arquivo", "página", "pagina", "folha", "data",
}


def verificar_disponibilidade_ocr() -> Dict[str, Any]:
    """Verifica se pytesseract e o binário tesseract estão disponíveis na máquina local."""
    bin_path = shutil.which("tesseract")
    candidatos_win = [
        r"C:\Program Files\Tesseract-OCR\tesseract.exe",
        r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
    ]
    if not bin_path:
        for cand in candidatos_win:
            if os.path.isfile(cand):
                bin_path = cand
                break

    tem_modulo = False
    try:
        import pytesseract  # noqa: F401
        tem_modulo = True
    except Exception:
        tem_modulo = False

    return {
        "disponivel": bool(bin_path and tem_modulo),
        "binarioEncontrado": bool(bin_path),
        "caminhoBinario": bin_path or "",
        "moduloPytesseract": tem_modulo,
    }


def _normalizar_imagem_para_rgb(im: Image.Image) -> Image.Image:
    if im.mode == "I;16":
        return im.point(lambda i: i * (1.0 / 256)).convert("L").convert("RGB")
    if im.mode == "RGBA":
        fundo = Image.new("RGB", im.size, (255, 255, 255))
        fundo.paste(im, mask=im.split()[3])
        return fundo
    return im.convert("RGB")


def _gerar_miniatura_base64_pil(im: Image.Image, max_px: int = 1024) -> str:
    quadro = _normalizar_imagem_para_rgb(im)
    if max(quadro.size) > max_px:
        quadro.thumbnail((max_px, max_px), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    quadro.save(buf, format="JPEG", quality=84)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _executar_ocr_pil(im: Image.Image) -> str:
    status_ocr = verificar_disponibilidade_ocr()
    if not status_ocr["disponivel"]:
        return ""
    try:
        import pytesseract
        if status_ocr["caminhoBinario"]:
            pytesseract.pytesseract.tesseract_cmd = status_ocr["caminhoBinario"]
        quadro = _normalizar_imagem_para_rgb(im)
        if max(quadro.size) > 2200:
            quadro.thumbnail((2200, 2200), Image.Resampling.LANCZOS)
        try:
            return (pytesseract.image_to_string(quadro, lang="por+eng") or "").strip()
        except Exception:
            return (pytesseract.image_to_string(quadro) or "").strip()
    except Exception:
        return ""


def _extrair_ooxml_core_props(zf: zipfile.ZipFile) -> Dict[str, str]:
    props: Dict[str, str] = {}
    if "docProps/core.xml" in zf.namelist():
        try:
            root = ET.fromstring(zf.read("docProps/core.xml"))
            for elem in root.iter():
                tag = elem.tag.split("}")[-1].lower()
                val = (elem.text or "").strip()
                if val and tag in ("title", "creator", "subject", "description", "keywords", "created"):
                    props[tag] = val
        except Exception:
            pass
    if "docProps/app.xml" in zf.namelist():
        try:
            root_app = ET.fromstring(zf.read("docProps/app.xml"))
            for elem in root_app.iter():
                tag = elem.tag.split("}")[-1].lower()
                val = (elem.text or "").strip()
                if val and tag in ("application", "pages"):
                    props[tag] = val
        except Exception:
            pass
    return props


def extrair_texto_e_propriedades_arquivo(
    caminho_arquivo: str,
    nome_arquivo: str = "",
) -> Dict[str, Any]:
    """
    Extrai texto, contagem de páginas, software gerador, metadados nativos e (quando aplicável)
    miniatura JPEG Base64 para análise multimodal local pelo Ollama.
    """
    nome_ref = nome_arquivo or os.path.basename(caminho_arquivo)
    ext = os.path.splitext(nome_ref)[1].lower().lstrip(".")
    resultado: Dict[str, Any] = {
        "extensao": ext,
        "textoExtraido": "",
        "fonteTexto": "NENHUMA",
        "imagemBase64": "",
        "propriedadesNativas": {},
        "totalPaginas": 1,
        "ehNatoDigital": ext in ("docx", "doc", "xlsx", "xls", "csv", "txt"),
        "produtorSoftware": "",
    }

    if not caminho_arquivo or not os.path.isfile(caminho_arquivo):
        return resultado

    # 1. PDF (nato-digital ou digitalizado)
    if ext == "pdf":
        try:
            reader = pypdf.PdfReader(caminho_arquivo)
            total_pags = len(reader.pages)
            resultado["totalPaginas"] = max(1, total_pags)
            meta = reader.metadata or {}
            props: Dict[str, str] = {}
            for k_pdf, k_out in [
                ("/Title", "title"),
                ("/Author", "creator"),
                ("/Subject", "subject"),
                ("/Keywords", "keywords"),
                ("/CreationDate", "created"),
                ("/Producer", "producer"),
                ("/Creator", "application"),
            ]:
                v = str(meta.get(k_pdf) or "").strip()
                if v:
                    props[k_out] = v
            resultado["propriedadesNativas"] = props
            resultado["produtorSoftware"] = props.get("application") or props.get("producer") or ""

            trechos: List[str] = []
            for p in reader.pages[:6]:
                t = (p.extract_text() or "").strip()
                if t:
                    trechos.append(t)
            texto_pdf = "\n".join(trechos).strip()
            if texto_pdf:
                resultado["textoExtraido"] = texto_pdf[:6500]
                resultado["fonteTexto"] = "PDF_TEXTO_NATIVO"
                resultado["ehNatoDigital"] = len(texto_pdf) >= 50

            # Se o PDF for escaneado (sem camada de texto), extrai a maior imagem raster da 1ª página
            if len(texto_pdf) < 40 and total_pags > 0:
                resultado["ehNatoDigital"] = False
                page0 = reader.pages[0]
                try:
                    for img_file in getattr(page0, "images", [])[:2]:
                        with Image.open(io.BytesIO(img_file.data)) as im_pdf:
                            resultado["imagemBase64"] = _gerar_miniatura_base64_pil(im_pdf)
                            texto_ocr = _executar_ocr_pil(im_pdf)
                            if texto_ocr:
                                resultado["textoExtraido"] = texto_ocr[:6500]
                                resultado["fonteTexto"] = "TESSERACT_OCR_PDF"
                            break
                except Exception:
                    pass
        except Exception:
            pass
        return resultado

    # 2. DOCX
    if ext == "docx":
        try:
            with zipfile.ZipFile(caminho_arquivo) as zf:
                props = _extrair_ooxml_core_props(zf)
                resultado["propriedadesNativas"] = props
                resultado["produtorSoftware"] = props.get("application", "Microsoft Word / OOXML")
                if props.get("pages", "").isdigit():
                    resultado["totalPaginas"] = max(1, int(props["pages"]))
                if "word/document.xml" in zf.namelist():
                    root = ET.fromstring(zf.read("word/document.xml"))
                    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
                    paragrafos = [
                        "".join(t.text or "" for t in p.findall(".//w:t", ns)).strip()
                        for p in root.findall(".//w:p", ns)
                    ]
                    texto_docx = "\n".join(p for p in paragrafos if p)
                    if texto_docx:
                        resultado["textoExtraido"] = texto_docx[:6500]
                        resultado["fonteTexto"] = "DOCX_OOXML"
        except Exception:
            pass
        return resultado

    # 3. XLSX
    if ext == "xlsx":
        try:
            with zipfile.ZipFile(caminho_arquivo) as zf:
                props = _extrair_ooxml_core_props(zf)
                resultado["propriedadesNativas"] = props
                resultado["produtorSoftware"] = props.get("application", "Planilha OOXML")
                qtd_abas = sum(1 for n in zf.namelist() if n.startswith("xl/worksheets/sheet"))
                resultado["totalPaginas"] = max(1, qtd_abas)
                if "xl/sharedStrings.xml" in zf.namelist():
                    root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
                    termos = [(el.text or "").strip() for el in root.iter() if el.tag.endswith("}t")]
                    texto_xlsx = " | ".join(t for t in termos if t)
                    if texto_xlsx:
                        resultado["textoExtraido"] = texto_xlsx[:5000]
                        resultado["fonteTexto"] = "XLSX_CELULAS"
        except Exception:
            pass
        return resultado

    # 4. CSV / TXT
    if ext in ("csv", "txt"):
        try:
            with open(caminho_arquivo, "rb") as f:
                bruto = f.read(8192)
            texto_csv = bruto.decode("utf-8", errors="ignore")
            resultado["textoExtraido"] = texto_csv[:5000]
            resultado["fonteTexto"] = "TEXTO_DIRETO"
        except Exception:
            pass
        return resultado

    # 5. Imagens e Matrizes (TIFF, PNG, JPG, JPEG, WEBP, BMP)
    if ext in ("tif", "tiff", "png", "jpg", "jpeg", "webp", "bmp"):
        resultado["ehNatoDigital"] = False
        try:
            with Image.open(caminho_arquivo) as im:
                n_frames = int(getattr(im, "n_frames", 1) or 1)
                resultado["totalPaginas"] = max(1, n_frames)
                try:
                    im.seek(0)
                except Exception:
                    pass
                props_img: Dict[str, str] = {}
                try:
                    exif = im.getexif()
                    if exif:
                        if exif.get(270):
                            props_img["description"] = str(exif.get(270)).strip()
                        if exif.get(315):
                            props_img["creator"] = str(exif.get(315)).strip()
                        if exif.get(306):
                            props_img["created"] = str(exif.get(306)).strip()
                        if exif.get(305):
                            resultado["produtorSoftware"] = str(exif.get(305)).strip()
                except Exception:
                    pass
                resultado["propriedadesNativas"] = props_img
                resultado["imagemBase64"] = _gerar_miniatura_base64_pil(im)

                texto_ocr = _executar_ocr_pil(im)
                if texto_ocr:
                    resultado["textoExtraido"] = texto_ocr[:6500]
                    resultado["fonteTexto"] = "TESSERACT_OCR_IMAGEM"
        except Exception:
            pass
        return resultado

    return resultado


def _validar_cpf_mod11(cpf_str: str) -> bool:
    digs = re.sub(r"\D", "", cpf_str)
    if len(digs) != 11 or len(set(digs)) == 1:
        return False
    for pos in (9, 10):
        soma = sum(int(digs[i]) * ((pos + 1) - i) for i in range(pos))
        resto = (soma * 10) % 11
        dv = 0 if resto == 10 else resto
        if dv != int(digs[pos]):
            return False
    return True


def _extrair_ano_inteiro(data_str: str, created_prop: str = "") -> int:
    ano_atual = datetime.datetime.now().year
    for fonte in (data_str, created_prop):
        if not fonte:
            continue
        # PDF D:20241115... ou ISO 2024-11-15 ou ano histórico 1932
        m = re.search(r"(18\d{2}|19\d{2}|20[0-3]\d)", fonte)
        if m:
            val = int(m.group(1))
            if 1800 <= val <= ano_atual + 1:
                return val
    return 0


def analisar_heuristicas_e_lgpd(
    texto: str,
    nome_arquivo: str = "",
    propriedades_nativas: Optional[Dict[str, str]] = None,
    total_paginas: int = 1,
    eh_nato_digital: bool = True,
    produtor_software: str = "",
) -> Dict[str, Any]:
    """
    Analisa texto extraído, estrutura do arquivo e propriedades nativas para inferir
    automaticamente metadados para todas as 4 abas da Captura / Edição.
    """
    props = propriedades_nativas or {}
    combinado = f"{nome_arquivo}\n{props.get('title', '')}\n{props.get('subject', '')}\n{texto or ''}"
    combinado_lower = combinado.lower()
    cabecalho_inicial = (texto or "")[:1200].lower()
    ext = os.path.splitext(nome_arquivo)[1].lower().lstrip(".")

    # 1. Detecção de Dados Pessoais e Sensíveis (LAI / LGPD)
    motivos_lgpd: List[str] = []
    cpfs = [m.group(0) for m in re.finditer(r"\b\d{3}\.\d{3}\.\d{3}-\d{2}\b", texto or "")]
    if any(_validar_cpf_mod11(c) for c in cpfs):
        motivos_lgpd.append("CPF válido identificado no conteúdo documental")

    if re.search(r"\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b", texto or ""):
        motivos_lgpd.append("Endereço de e-mail pessoal/institucional detectado")

    termos_sensiveis = [
        (r"\bprontu[áa]rio\s+m[ée]dico\b|\batestado\s+m[ée]dico\b|\blaudo\s+m[ée]dico\b", "Dados de saúde (LGPD Art. 11)"),
        (r"\bficha\s+individual\b|\bdops\b|\bprontu[áa]rio\s+policial\b", "Ficha individual / acervo sensível"),
        (r"\bsigiloso\b|\breservado\b|\bconfidencial\b", "Marcação explícita de sigilo/reserva"),
        (r"\brg\s*[:nº°]?\s*\d{1,2}\.?\d{3}\.?\d{3}", "Documento de identidade (RG) detectado"),
    ]
    for padrao, rotulo in termos_sensiveis:
        if re.search(padrao, combinado_lower):
            motivos_lgpd.append(rotulo)

    indicio_lgpd = len(motivos_lgpd) > 0
    hipotese_sugerida = (
        "Art. 31 da Lei Federal nº 12.527/2011 (LAI) c/c Lei nº 13.709/2018 (LGPD) — Proteção de Dados Pessoais"
        if indicio_lgpd
        else ""
    )

    # 2. Data(s) do Original (Quadro 4) e Ano de Produção
    data_original = ""
    m_extenso = re.search(
        r"\b(\d{1,2})\s+de\s+(janeiro|fevereiro|março|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+(1[789]\d{2}|20[0-2]\d)\b",
        combinado_lower,
    )
    if m_extenso:
        dia, mes_nome, ano_m = m_extenso.groups()
        data_original = f"{int(dia):02d}/{MESES_PT[mes_nome]}/{ano_m}"
    if not data_original:
        m_int = re.search(r"\b(1[89]\d{2}|20[0-2]\d)\s*[-–]\s*(1[89]\d{2}|20[0-2]\d)\b", combinado)
        if m_int:
            data_original = f"{m_int.group(1)}-{m_int.group(2)}"
    if not data_original:
        m_br = re.search(r"\b(\d{2})/(\d{2})/(1[89]\d{2}|20[0-2]\d)\b", combinado)
        if m_br:
            data_original = m_br.group(0)
    if not data_original:
        m_ano = re.search(r"\b(18\d{2}|19\d{2}|20[0-2]\d)\b", combinado)
        if m_ano:
            data_original = m_ano.group(1)

    ano_producao = _extrair_ano_inteiro(data_original, props.get("created", ""))
    previsao_desclassificacao = (
        f"{(ano_producao or datetime.datetime.now().year) + 100} (Art. 31 LAI — 100 anos)"
        if indicio_lgpd
        else ""
    )

    # 3. Tipologia e Gênero Documental
    tipologia_sug = ""
    genero_sug = (
        "Iconográfico"
        if ext in ("tif", "tiff", "png", "jpg", "jpeg", "webp")
        else ("Textual / Tabular" if ext in ("xlsx", "xls", "csv") else "Textual")
    )
    for padrao_tip, tip_nome, gen_nome in MAPA_TIPOLOGIAS_HEURISTICA:
        if re.search(padrao_tip, combinado_lower):
            tipologia_sug = tip_nome
            genero_sug = gen_nome
            break
    if not tipologia_sug and genero_sug == "Iconográfico":
        tipologia_sug = "Fotografia"

    # 4. Status Diplomático do Documento (ORIGINAL | MINUTA | COPIA)
    status_sug = "ORIGINAL"
    if re.search(r"\bminuta\b|\brascunho\b|\bvers[ãa]o\s+preliminar\b|\besbo[çc]o\b|\bdraft\b", combinado_lower):
        status_sug = "MINUTA"
    elif re.search(r"\bc[óo]pia\b|\b2[ªa]\s*via\b|\bsegunda\s+via\b|\breprodu[çc][ãa]o\b", combinado_lower):
        status_sug = "COPIA"

    # 5. Meio Arquivístico, Suporte Físico e Extensão/Quantidade de Itens
    meio_sug = "DIGITAL" if eh_nato_digital else "HIBRIDO"
    if eh_nato_digital:
        suporte_sug = ""
    elif genero_sug == "Cartográfico":
        suporte_sug = "Mapa / Planta Cartográfica Física"
    elif tipologia_sug == "Negativo Fotográfico / Diapositivo":
        suporte_sug = "Negativo Fotográfico / Diapositivo"
    elif genero_sug == "Iconográfico":
        suporte_sug = "Fotografia em Papel / Ampliação"
    elif tipologia_sug in ("Manuscrito", "Correspondência / Carta") and (0 < ano_producao < 1985):
        suporte_sug = "Manuscrito em Papel Histórico"
    else:
        suporte_sug = "Papel Alcalino / Avulso"

    if ext in ("xlsx", "xls"):
        qtd_itens_sug = f"{total_paginas} aba(s) / planilha(s)"
    elif ext in ("tif", "tiff", "png", "jpg", "jpeg", "webp"):
        qtd_itens_sug = f"{total_paginas} imagem(ns) / frame(s)" if total_paginas > 1 else "1 item / imagem"
    else:
        qtd_itens_sug = f"{total_paginas} pág(s)." if total_paginas >= 1 else "1 pág."

    # 6. Originador & Setor de Origem (a partir do cabeçalho/timbre do documento)
    setor_origem_sug = ""
    for pad_s, nome_s in PADROES_SETOR_ORIGEM_FCJA:
        if re.search(pad_s, cabecalho_inicial) or re.search(pad_s, combinado_lower):
            setor_origem_sug = nome_s
            break

    originador_sug = ""
    for pad_o, nome_o in PADROES_ORIGINADOR_EXTERNO:
        if re.search(pad_o, cabecalho_inicial) or re.search(pad_o, combinado_lower):
            originador_sug = nome_o
            break

    # 7. Observação Descritiva Técnica (Quadro 4)
    partes_obs: List[str] = []
    partes_obs.append(
        f"Documento {'nato-digital' if eh_nato_digital else 'digitalizado'} ({qtd_itens_sug})"
        + (f", software gerador: {produtor_software[:45]}" if produtor_software else "")
    )
    if re.search(r"\banexo[s]?\b|\bem\s+anexo\b", combinado_lower):
        partes_obs.append("contém menção textual a anexo(s)")
    if indicio_lgpd:
        partes_obs.append("sinalizado com indício de dados pessoais (LGPD)")
    obs_descritiva_sug = "; ".join(partes_obs) + "."

    # 8. Pontos de Acesso Preliminares (3 a 5 termos)
    pontos: List[str] = []
    if props.get("keywords"):
        for kw in re.split(r"[;,]", props["keywords"]):
            if kw.strip() and len(pontos) < 5:
                pontos.append(kw.strip())

    if len(pontos) < 4 and texto:
        candidatos_prop = re.findall(
            r"\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]{3,}(?:\s+(?:de|da|do|dos|das|e)?\s*[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]{3,}){0,2})\b",
            texto[:3500],
        )
        vistos = {p.lower() for p in pontos}
        for cand in candidatos_prop:
            c_limpo = cand.strip()
            if c_limpo.lower() not in STOPWORDS_PT and c_limpo.lower() not in vistos and len(c_limpo) >= 4:
                vistos.add(c_limpo.lower())
                pontos.append(c_limpo)
                if len(pontos) >= 5:
                    break

    return {
        "tituloNativo": props.get("title", ""),
        "autorNativo": props.get("creator", ""),
        "assuntoNativo": props.get("subject", "") or props.get("description", ""),
        "anoProducaoSugerido": ano_producao,
        "dataDocumentoOriginalSugerida": data_original,
        "tipologiaSugerida": tipologia_sug,
        "generoSugerido": genero_sug,
        "statusDocumentoSugerido": status_sug,
        "meioSugerido": meio_sug,
        "suporteFisicoSugerido": suporte_sug,
        "quantidadeItensSugerida": qtd_itens_sug,
        "originadorSugerido": originador_sug,
        "setorOrigemSugerido": setor_origem_sug,
        "previsaoDesclassificacaoSugerida": previsao_desclassificacao,
        "observacaoDescritivaSugerida": obs_descritiva_sug,
        "pontosAcessoHeuristicos": pontos[:5],
        "indicioDadosPessoaisLgpd": indicio_lgpd,
        "motivosLgpd": motivos_lgpd,
        "hipoteseLegalSugerida": hipotese_sugerida,
    }

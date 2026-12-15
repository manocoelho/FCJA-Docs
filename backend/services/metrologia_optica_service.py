"""
Serviço de Metrologia Óptica Documental (SRP) — SIGAD FCJA.
Calcula automaticamente as dimensões físicas reais (cm e mm) de documentos digitalizados
em escala 1:1 (Zeutschel OmniScan 12, BookTEK 5 Scan2Net e CZUR) a partir da resolução
óptica nativa (DPI / EXIF / TIFF Tags 282, 283, 296) ou das caixas geométricas de PDFs
(CropBox / MediaBox / XObject raster), dispensando o uso obrigatório de régua física em lote.
"""

import os
from typing import Any, Dict, Optional, Tuple

from PIL import Image
import pypdf


FORMATOS_PAPEL_CONHECIDOS = [
    ("A5", 148.0, 210.0),
    ("A4", 210.0, 297.0),
    ("Carta", 215.9, 279.4),
    ("Ofício II", 216.0, 330.0),
    ("Ofício", 215.9, 355.6),
    ("A3", 297.0, 420.0),
    ("A2", 420.0, 594.0),
]


def _formatar_cm_br(valor_cm: float) -> str:
    return f"{valor_cm:.1f}".replace(".", ",")


def _classificar_formato_papel(largura_mm: float, altura_mm: float) -> str:
    if largura_mm <= 0 or altura_mm <= 0:
        return ""
    menor = min(largura_mm, altura_mm)
    maior = max(largura_mm, altura_mm)
    for nome, ref_menor, ref_maior in FORMATOS_PAPEL_CONHECIDOS:
        if abs(menor - ref_menor) <= 6.5 and abs(maior - ref_maior) <= 6.5:
            return nome
    return "Formato Especial"


def _converter_racional_pil(val: Any) -> float:
    if val is None:
        return 0.0
    if isinstance(val, (int, float)):
        return float(val)
    if isinstance(val, tuple) and len(val) == 2 and val[1]:
        return float(val[0]) / float(val[1])
    try:
        return float(val)
    except Exception:
        return 0.0


def _extrair_dpi_imagem(img: Image.Image) -> Tuple[float, float, str]:
    """
    Extrai (dpi_x, dpi_y, fonte) inspecionando info['dpi'], TIFF tags v2 (282, 283, 296)
    e EXIF padrão. Converte automaticamente pixels/cm (ResolutionUnit=3) para DPI.
    """
    # 1. Verifica TIFF Tags diretas (muito comum em matrizes Zeutschel e BookTEK 5)
    tag_v2 = getattr(img, "tag_v2", None)
    if tag_v2:
        x_res = _converter_racional_pil(tag_v2.get(282))
        y_res = _converter_racional_pil(tag_v2.get(283))
        unit = int(tag_v2.get(296, 2) or 2)  # 2 = polegada, 3 = centímetro
        if x_res > 1 and y_res > 1:
            if unit == 3:
                x_res *= 2.54
                y_res *= 2.54
            return (x_res, y_res, "TIFF_TAG_NATIVA")

    # 2. Verifica img.info['dpi'] (preenchido pelo Pillow para TIFF, JPEG JFIF e PNG pHYs)
    dpi_info = img.info.get("dpi")
    if isinstance(dpi_info, (tuple, list)) and len(dpi_info) >= 2:
        dx = _converter_racional_pil(dpi_info[0])
        dy = _converter_racional_pil(dpi_info[1])
        if dx > 1 and dy > 1:
            return (dx, dy, "CABECALHO_IMAGEM_DPI")

    # 3. Verifica EXIF (JPEG de câmeras planetárias como CZUR)
    try:
        exif = img.getexif()
        if exif:
            x_res = _converter_racional_pil(exif.get(282))
            y_res = _converter_racional_pil(exif.get(283))
            unit = int(exif.get(296, 2) or 2)
            if x_res > 1 and y_res > 1:
                if unit == 3:
                    x_res *= 2.54
                    y_res *= 2.54
                return (x_res, y_res, "EXIF_OPTICO")
    except Exception:
        pass

    return (0.0, 0.0, "SEM_DPI_EMBUTIDO")


def _extrair_metadados_tecnicos_quadro3_imagem(img: Image.Image, ext_limpa: str) -> Dict[str, str]:
    """
    Extrai automaticamente os Metadados Técnicos do Quadro 3 (págs. 17-18 das Diretrizes FCJA):
    Profundidade de cor, Modo de Cores (Bitonal / Grayscale / RGB), Compressão, Perfil ICC e Software.
    """
    modo = str(img.mode or "RGB").upper()
    tag_v2 = getattr(img, "tag_v2", None)

    # 1. Modo de Cores & Profundidade de Cor (BitsPerSample = Tag TIFF 258)
    mapa_modo = {
        "1": ("Bitonal", "1 bit"),
        "L": ("Escala de cinza (Grayscale)", "8 bits"),
        "LA": ("Escala de cinza (Grayscale)", "16 bits"),
        "P": ("Paleta Indexada / Tons", "8 bits"),
        "I;16": ("Escala de cinza (Alta Profundidade)", "16 bits"),
        "RGB": ("Colorido (RGB)", "24 bits (8 bits/canal)"),
        "RGBA": ("Colorido (RGBA)", "32 bits (8 bits/canal)"),
        "CMYK": ("Colorido (CMYK)", "32 bits (8 bits/canal)"),
    }
    modo_rotulo, prof_padrao = mapa_modo.get(modo, (f"Colorido ({modo})", "24 bits"))

    if tag_v2 and 258 in tag_v2:
        bps = tag_v2.get(258)
        if isinstance(bps, (tuple, list)) and len(bps) > 0:
            soma_bits = sum(int(x) for x in bps)
            prof_padrao = f"{soma_bits} bits ({int(bps[0])} bits/canal)"
        elif isinstance(bps, int):
            prof_padrao = f"{bps} bit" if bps == 1 else f"{bps} bits"
            if bps == 4 and modo in ("P", "L"):
                modo_rotulo = "Bitonal / 4 bits"

    # 2. Compressão da Matriz (Quadro 2 exige 'sem compressão' para matrizes TIFF)
    comp_raw = str(img.info.get("compression", "") or "").lower()
    if ext_limpa in ("tif", "tiff"):
        if comp_raw in ("raw", "none", "", "1"):
            compressao_rotulo = "Sem compressão (Uncompressed)"
        elif "lzw" in comp_raw:
            compressao_rotulo = "LZW (Sem perda)"
        elif "deflate" in comp_raw or "zip" in comp_raw:
            compressao_rotulo = "Deflate / ZIP (Sem perda)"
        elif "jpeg" in comp_raw:
            compressao_rotulo = "TIFF-JPEG (Com perda)"
        else:
            compressao_rotulo = comp_raw.upper()
    elif ext_limpa in ("jpg", "jpeg"):
        compressao_rotulo = "JPEG DCT (Derivada)"
    elif ext_limpa == "png":
        compressao_rotulo = "PNG Deflate (Sem perda)"
    else:
        compressao_rotulo = comp_raw or "Nativa"

    # 3. Perfil de Cor ICC (usado nas derivadas — Quadro 3, pág. 17)
    icc_bytes = img.info.get("icc_profile")
    perfil_icc = ""
    if icc_bytes:
        try:
            texto_icc = icc_bytes.decode("latin-1", errors="ignore")
            if "sRGB" in texto_icc:
                perfil_icc = "ICC sRGB IEC61966-2.1"
            elif "Adobe RGB" in texto_icc:
                perfil_icc = "ICC Adobe RGB (1998)"
            else:
                perfil_icc = f"Perfil ICC Embutido ({len(icc_bytes)} bytes)"
        except Exception:
            perfil_icc = "Perfil ICC Embutido"

    # 4. Software de Captura (TIFF Tag 305 'Software' ou EXIF 305)
    software = ""
    if tag_v2 and 305 in tag_v2:
        software = str(tag_v2.get(305) or "").strip()
    if not software:
        try:
            exif = img.getexif()
            if exif and 305 in exif:
                software = str(exif.get(305) or "").strip()
        except Exception:
            pass

    return {
        "modoCorRotulo": modo_rotulo,
        "profundidadeCor": prof_padrao,
        "compressaoMatriz": compressao_rotulo,
        "perfilCorIcc": perfil_icc,
        "softwareCapturaEmbutido": software,
    }


def _estimar_area_util_folha_mesa_escura(
    img: Image.Image, largura_cm: float, altura_cm: float
) -> Optional[Dict[str, Any]]:
    """
    Detecta se há sobra expressiva de mesa preta do scanner planetário ao redor do documento
    e calcula a dimensão líquida estimada do papel/suporte físico.
    """
    try:
        mini = img.convert("L")
        mini.thumbnail((320, 320))
        w_m, h_m = mini.size
        if w_m < 40 or h_m < 40:
            return None

        px = mini.load()
        if px is None:
            return None

        # Verifica se as bordas externas são escuras (mesa preta de scanner planetário)
        amostras_borda = []
        for x in range(0, w_m, max(1, w_m // 20)):
            amostras_borda.append(px[x, 0])
            amostras_borda.append(px[x, h_m - 1])
        for y in range(0, h_m, max(1, h_m // 20)):
            amostras_borda.append(px[0, y])
            amostras_borda.append(px[w_m - 1, y])

        media_borda = sum(amostras_borda) / max(1, len(amostras_borda))
        if media_borda > 45:
            return None

        # Encontra caixa delimitadora dos pixels claros (> 75)
        min_x, min_y, max_x, max_y = w_m, h_m, 0, 0
        encontrou = False
        for y in range(h_m):
            for x in range(w_m):
                if px[x, y] > 75:
                    encontrou = True
                    if x < min_x:
                        min_x = x
                    if y < min_y:
                        min_y = y
                    if x > max_x:
                        max_x = x
                    if y > max_y:
                        max_y = y

        if not encontrou:
            return None

        prop_w = (max_x - min_x + 1) / float(w_m)
        prop_h = (max_y - min_y + 1) / float(h_m)

        # Só reporta margem de mesa se houver pelo menos 6% de borda escura sobrando
        if 0.25 < prop_w < 0.94 or 0.25 < prop_h < 0.94:
            util_w_cm = round(largura_cm * prop_w, 1)
            util_h_cm = round(altura_cm * prop_h, 1)
            return {
                "margemMesaDetectada": True,
                "larguraUtilCm": util_w_cm,
                "alturaUtilCm": util_h_cm,
                "textoAreaUtil": f"{_formatar_cm_br(util_w_cm)} × {_formatar_cm_br(util_h_cm)} cm",
            }
    except Exception:
        return None
    return None


def _extrair_metrologia_pdf(caminho_arquivo: str, fator_calibracao: float) -> Dict[str, Any]:
    reader = pypdf.PdfReader(caminho_arquivo)
    total_paginas = len(reader.pages)
    if total_paginas == 0:
        return _resultado_vazio()

    page = reader.pages[0]
    box = page.cropbox if page.cropbox else page.mediabox
    w_pt = abs(float(box.width))
    h_pt = abs(float(box.height))
    rotacao = int(page.get("/Rotate", 0) or 0) % 360
    if rotacao in (90, 270):
        w_pt, h_pt = h_pt, w_pt

    user_unit = float(page.get("/UserUnit", 1.0) or 1.0)
    fator = fator_calibracao if fator_calibracao > 0.05 else 1.0

    largura_pol = (w_pt * user_unit) / (72.0 * fator)
    altura_pol = (h_pt * user_unit) / (72.0 * fator)

    largura_mm = round(largura_pol * 25.4, 1)
    altura_mm = round(altura_pol * 25.4, 1)
    largura_cm = round(largura_mm / 10.0, 1)
    altura_cm = round(altura_mm / 10.0, 1)

    # Inspeciona XObjects de imagem na 1ª página para descobrir o DPI óptico real do scan embutido
    maior_w_px = 0
    maior_h_px = 0
    try:
        resources = page.get("/Resources")
        if resources and "/XObject" in resources:
            xobjects = resources["/XObject"].get_object()
            for obj_ref in xobjects.values():
                obj = obj_ref.get_object()
                if obj.get("/Subtype") == "/Image":
                    iw = int(obj.get("/Width", 0) or 0)
                    ih = int(obj.get("/Height", 0) or 0)
                    if iw * ih > maior_w_px * maior_h_px:
                        maior_w_px, maior_h_px = iw, ih
    except Exception:
        pass

    dpi_estimado = 0
    fonte_dpi = "GEOMETRIA_PDF_ISO32000"
    if maior_w_px > 100 and largura_pol > 0.2:
        if rotacao in (90, 270) and maior_h_px > maior_w_px:
            dpi_estimado = int(round(maior_h_px / largura_pol))
        else:
            dpi_estimado = int(round(maior_w_px / largura_pol))
        fonte_dpi = "IMAGEM_RASTER_PDF"

    formato_papel = _classificar_formato_papel(largura_mm, altura_mm)
    partes_txt = [
        f"{_formatar_cm_br(largura_cm)} × {_formatar_cm_br(altura_cm)} cm "
        f"({int(round(largura_mm))} × {int(round(altura_mm))} mm)"
    ]
    if formato_papel and formato_papel != "Formato Especial":
        partes_txt.append(formato_papel)
    if dpi_estimado > 0:
        partes_txt.append(f"{dpi_estimado} DPI")
    if total_paginas > 1:
        partes_txt.append(f"{total_paginas} págs.")

    meta_pdf = reader.metadata or {}
    produtor_pdf = str(meta_pdf.get("/Producer") or meta_pdf.get("/Creator") or "").strip()

    return {
        "calculado": True,
        "calculadoComSucesso": True,
        "resolucaoDpi": dpi_estimado,
        "fonteDpi": fonte_dpi,
        "fonteEscala": fonte_dpi,
        "larguraPx": maior_w_px,
        "alturaPx": maior_h_px,
        "larguraCm": f"{largura_cm:.1f}",
        "alturaCm": f"{altura_cm:.1f}",
        "larguraMm": largura_mm,
        "alturaMm": altura_mm,
        "formatoPapel": formato_papel,
        "formatoPadraoSugerido": formato_papel,
        "totalPaginas": total_paginas,
        "modoCor": "PDF / PDF-A",
        "profundidadeCor": "24 bits (RGB / Vetorial)" if dpi_estimado > 0 else "Vetorial PDF",
        "compressaoMatriz": "Fluxo PDF",
        "perfilCorIcc": "",
        "softwareCaptura": produtor_pdf,
        "dimensoesFisicasTexto": " · ".join(partes_txt),
        "dctermsExtent": (
            f"{total_paginas} p.; {_formatar_cm_br(largura_cm)} x {_formatar_cm_br(altura_cm)} cm"
            + (f" ({dpi_estimado} DPI)" if dpi_estimado > 0 else "")
        ),
        "areaUtilFolha": None,
    }


def _resultado_vazio() -> Dict[str, Any]:
    return {
        "calculado": False,
        "calculadoComSucesso": False,
        "resolucaoDpi": 0,
        "fonteDpi": "NAO_APLICAVEL",
        "fonteEscala": "NAO_APLICAVEL",
        "larguraPx": 0,
        "alturaPx": 0,
        "larguraCm": "",
        "alturaCm": "",
        "larguraMm": 0.0,
        "alturaMm": 0.0,
        "formatoPapel": "",
        "formatoPadraoSugerido": "",
        "totalPaginas": 1,
        "modoCor": "",
        "profundidadeCor": "",
        "compressaoMatriz": "",
        "perfilCorIcc": "",
        "softwareCaptura": "",
        "dimensoesFisicasTexto": "",
        "dctermsExtent": "",
        "areaUtilFolha": None,
    }


def calcular_dimensoes_fisicas_arquivo(
    caminho_arquivo: str,
    ext: str = "",
    fator_calibracao: float = 1.0,
    dpi_padrao_fallback: int = 0,
) -> Dict[str, Any]:
    """
    Calcula o tamanho físico real do documento digitalizado (em cm e mm) sem necessidade de régua.
    Suporta matrizes TIFF (.tif/.tiff), JPEG (.jpg/.jpeg), PNG (.png), BMP e documentos PDF (.pdf).
    """
    if not caminho_arquivo or not os.path.isfile(caminho_arquivo):
        return _resultado_vazio()

    ext_limpa = (ext or os.path.splitext(caminho_arquivo)[1]).lower().lstrip(".")
    fator = fator_calibracao if fator_calibracao > 0.05 else 1.0

    if ext_limpa == "pdf":
        try:
            return _extrair_metrologia_pdf(caminho_arquivo, fator)
        except Exception:
            return _resultado_vazio()

    if ext_limpa in ("tif", "tiff", "jpg", "jpeg", "png", "bmp", "webp"):
        try:
            with Image.open(caminho_arquivo) as img:
                w_px, h_px = img.size
                total_frames = int(getattr(img, "n_frames", 1) or 1)
                q3 = _extrair_metadados_tecnicos_quadro3_imagem(img, ext_limpa)
                modo_cor = q3["modoCorRotulo"]
                dx, dy, fonte = _extrair_dpi_imagem(img)

                if (dx <= 1 or dy <= 1) and dpi_padrao_fallback > 10:
                    dx = float(dpi_padrao_fallback)
                    dy = float(dpi_padrao_fallback)
                    fonte = "CALIBRACAO_PADRAO_SCANNER"

                if dx <= 1 or dy <= 1:
                    return {
                        **_resultado_vazio(),
                        "larguraPx": w_px,
                        "alturaPx": h_px,
                        "totalPaginas": total_frames,
                        "modoCor": modo_cor,
                        "profundidadeCor": q3["profundidadeCor"],
                        "compressaoMatriz": q3["compressaoMatriz"],
                        "perfilCorIcc": q3["perfilCorIcc"],
                        "softwareCaptura": q3["softwareCapturaEmbutido"],
                        "dimensoesFisicasTexto": f"{w_px} × {h_px} px (DPI não informado no arquivo)",
                    }

                dpi_efetivo_x = dx * fator
                dpi_efetivo_y = dy * fator

                largura_mm = round((w_px / dpi_efetivo_x) * 25.4, 1)
                altura_mm = round((h_px / dpi_efetivo_y) * 25.4, 1)
                largura_cm = round(largura_mm / 10.0, 1)
                altura_cm = round(altura_mm / 10.0, 1)
                dpi_medio = int(round((dx + dy) / 2.0))

                formato_papel = _classificar_formato_papel(largura_mm, altura_mm)
                area_util = _estimar_area_util_folha_mesa_escura(img, largura_cm, altura_cm)

                partes_txt = [
                    f"{_formatar_cm_br(largura_cm)} × {_formatar_cm_br(altura_cm)} cm "
                    f"({int(round(largura_mm))} × {int(round(altura_mm))} mm)"
                ]
                if formato_papel and formato_papel != "Formato Especial":
                    partes_txt.append(formato_papel)
                partes_txt.append(f"{dpi_medio} DPI")
                if total_frames > 1:
                    partes_txt.append(f"{total_frames} frames")

                return {
                    "calculado": True,
                    "calculadoComSucesso": True,
                    "resolucaoDpi": dpi_medio,
                    "fonteDpi": fonte,
                    "fonteEscala": fonte,
                    "larguraPx": w_px,
                    "alturaPx": h_px,
                    "larguraCm": f"{largura_cm:.1f}",
                    "alturaCm": f"{altura_cm:.1f}",
                    "larguraMm": largura_mm,
                    "alturaMm": altura_mm,
                    "formatoPapel": formato_papel,
                    "formatoPadraoSugerido": formato_papel,
                    "totalPaginas": total_frames,
                    "modoCor": modo_cor,
                    "profundidadeCor": q3["profundidadeCor"],
                    "compressaoMatriz": q3["compressaoMatriz"],
                    "perfilCorIcc": q3["perfilCorIcc"],
                    "softwareCaptura": q3["softwareCapturaEmbutido"],
                    "dimensoesFisicasTexto": " · ".join(partes_txt),
                    "dctermsExtent": (
                        f"{total_frames} img.; {_formatar_cm_br(largura_cm)} x {_formatar_cm_br(altura_cm)} cm ({dpi_medio} DPI)"
                    ),
                    "areaUtilFolha": area_util,
                }
        except Exception:
            return _resultado_vazio()

    return _resultado_vazio()

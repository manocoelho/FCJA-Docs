"""
Serviço de Pós-Processamento de Pacotes DIP (Dissemination Information Package) — SIGAD FCJA (SRP).
Responsável por:
  1. Preservar a Matriz Original (SIP / AIP) 100% limpa e íntegra;
  2. Consultar pacotes DIP no Archivematica Storage Service (http://192.168.1.132:8000) ou partir
     dos pacotes SIP/documentos do SIGAD;
  3. Aplicar Marca d'Água institucional translúcida da Fundação Casa de José Américo (FCJA)
     (logotipo PNG customizável ou brasão institucional vetorial + protocolo NUP);
  4. Desenhar uma Faixa Técnica Externa no rodapé com Régua/Escala Gráfica Digital Calibrada (em cm e mm)
     e as Dimensões Físicas Reais do suporte original, sem cobrir nenhum pixel do documento.
"""

import io
import json
import math
import os
import shutil
import urllib.request
import zipfile
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageFont
import pypdf
from pypdf import Transformation
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas as pdf_canvas
from sqlalchemy.orm import Session

import database
from models.documento import DocumentoModel
from models.pacote_sip import ConfigArchivematicaModel, PacoteSipModel
from services.archivematica_service import obter_config_archivematica
from services.auditoria_service import registrar_evento
from services.metrologia_optica_service import calcular_dimensoes_fisicas_arquivo


PT_POR_CM = 72.0 / 2.54  # 28.3464567 pt/cm
PT_POR_MM = 72.0 / 25.4  # 2.8346457 pt/mm


def caminho_logo_marca_dagua_custom() -> str:
    return os.path.join(database.PASTA_DADOS, "logo_marca_dagua_fcja.png")


def possui_logo_customizada() -> bool:
    return os.path.isfile(caminho_logo_marca_dagua_custom())


def salvar_logo_marca_dagua(conteudo_bytes: bytes) -> Dict[str, Any]:
    with Image.open(io.BytesIO(conteudo_bytes)) as img:
        rgba = img.convert("RGBA")
        rgba.thumbnail((600, 600), Image.Resampling.LANCZOS)
        destino = caminho_logo_marca_dagua_custom()
        rgba.save(destino, format="PNG")
        w, h = rgba.size
    return {"sucesso": True, "larguraPx": w, "alturaPx": h, "caminho": destino}


def remover_logo_marca_dagua() -> bool:
    caminho = caminho_logo_marca_dagua_custom()
    if os.path.isfile(caminho):
        os.remove(caminho)
        return True
    return False


def _gerar_emblema_padrao_fcja(tamanho: int = 160, alpha: int = 90) -> Image.Image:
    """Gera um selo institucional RGBA limpo da FCJA caso nenhum PNG customizado tenha sido enviado."""
    im = Image.new("RGBA", (tamanho, tamanho), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cor = (30, 58, 138, alpha)
    borda = max(3, tamanho // 32)
    d.ellipse([6, 6, tamanho - 6, tamanho - 6], outline=cor, width=borda)
    d.ellipse([16, 16, tamanho - 16, tamanho - 16], outline=cor, width=max(1, borda // 2))
    # Colunas estilizadas do símbolo da biblioteca/arquivo FCJA
    base_y = int(tamanho * 0.68)
    topo_y = int(tamanho * 0.30)
    larg_barra = max(6, tamanho // 14)
    for idx, x_frac in enumerate((0.32, 0.44, 0.56)):
        x0 = int(tamanho * x_frac)
        d.rectangle([x0, topo_y + (idx % 2) * 6, x0 + larg_barra, base_y], fill=cor)
    # Livro/coluna inclinada à direita
    d.polygon(
        [
            (int(tamanho * 0.66), topo_y + 4),
            (int(tamanho * 0.66) + larg_barra, topo_y + 2),
            (int(tamanho * 0.73) + larg_barra, base_y),
            (int(tamanho * 0.73), base_y),
        ],
        fill=cor,
    )
    d.text((int(tamanho * 0.33), int(tamanho * 0.73)), "FCJA", fill=cor)
    return im


def _carregar_logo_rgba(tamanho_max: int, alpha_fator: float) -> Image.Image:
    caminho = caminho_logo_marca_dagua_custom()
    alpha_int = max(18, min(230, int(round(255 * alpha_fator))))
    if os.path.isfile(caminho):
        try:
            with Image.open(caminho) as raw:
                logo = raw.convert("RGBA")
                logo.thumbnail((tamanho_max, tamanho_max), Image.Resampling.LANCZOS)
                r, g, b, a = logo.split()
                a = a.point(lambda p: int(p * alpha_fator))
                return Image.merge("RGBA", (r, g, b, a))
        except Exception:
            pass
    return _gerar_emblema_padrao_fcja(tamanho=tamanho_max, alpha=alpha_int)


def _obter_fonte_pil(tamanho_px: int, negrito: bool = False) -> ImageFont.ImageFont:
    candidatos = (
        ["arialbd.ttf", "segoeuib.ttf", "DejaVuSans-Bold.ttf", "LiberationSans-Bold.ttf"]
        if negrito
        else ["arial.ttf", "segoeui.ttf", "DejaVuSans.ttf", "LiberationSans-Regular.ttf"]
    )
    for nome_f in candidatos:
        try:
            return ImageFont.truetype(nome_f, max(10, tamanho_px))
        except Exception:
            continue
    try:
        return ImageFont.load_default(size=max(10, tamanho_px))
    except Exception:
        return ImageFont.load_default()


def _escolher_comprimento_regua_cm(largura_total_cm: float) -> int:
    if largura_total_cm >= 26.0:
        return 10
    if largura_total_cm >= 12.0:
        return 5
    if largura_total_cm >= 5.5:
        return 2
    return 1


def estampar_imagem_dip_bytes(
    caminho_imagem: str,
    cfg: ConfigArchivematicaModel,
    protocolo_nup: str = "",
    aip_uuid: str = "",
    opacidade_override: Optional[int] = None,
    posicao_override: Optional[str] = None,
    texto_override: Optional[str] = None,
    regua_override: Optional[bool] = None,
    marca_ativa_override: Optional[bool] = None,
) -> bytes:
    """
    Gera uma derivada JPEG de difusão (DIP) com Marca d'Água da FCJA e, opcionalmente,
    Faixa Técnica Externa com Régua Gráfica Calibrada (cm/mm) + Dimensões Físicas Reais.
    """
    ext = os.path.splitext(caminho_imagem)[1].lower().lstrip(".")
    metro = calcular_dimensoes_fisicas_arquivo(caminho_imagem, ext=ext)

    marca_ativa = (
        marca_ativa_override
        if marca_ativa_override is not None
        else bool(getattr(cfg, "dip_marca_dagua_ativa", 1))
    )
    regua_ativa = (
        regua_override
        if regua_override is not None
        else bool(getattr(cfg, "dip_regua_escala_ativa", 1))
    )
    opacidade_pct = int(
        opacidade_override
        if opacidade_override is not None
        else (getattr(cfg, "dip_marca_dagua_opacidade", 22) or 22)
    )
    opacidade_pct = max(8, min(65, opacidade_pct))
    alpha_fator = opacidade_pct / 100.0

    posicao = str(
        posicao_override
        or getattr(cfg, "dip_marca_dagua_posicao", "DIAGONAL_CENTRAL")
        or "DIAGONAL_CENTRAL"
    ).upper()
    texto_base = str(
        texto_override
        or getattr(cfg, "dip_marca_dagua_texto", "")
        or "ACERVO FUNDAÇÃO CASA DE JOSÉ AMÉRICO (FCJA)"
    ).strip()

    with Image.open(caminho_imagem) as raw_im:
        try:
            raw_im.seek(0)
        except Exception:
            pass
        base_rgba = raw_im.convert("RGBA")

    w_px, h_px = base_rgba.size
    dpi_val = int(metro.get("resolucaoDpi") or 0)

    # 1. Camada de Marca d'Água Translúcida sobre a área de acesso
    if marca_ativa:
        overlay = Image.new("RGBA", (w_px, h_px), (0, 0, 0, 0))
        alpha_txt = max(22, min(185, int(round(255 * alpha_fator))))
        cor_marca = (30, 58, 138, alpha_txt)
        texto_completo = (
            f"{texto_base} · {protocolo_nup}" if protocolo_nup else texto_base
        )

        if posicao == "RODAPE_DIREITO":
            tam_logo = max(56, min(180, int(min(w_px, h_px) * 0.11)))
            logo = _carregar_logo_rgba(tam_logo, alpha_fator)
            pad = max(18, int(min(w_px, h_px) * 0.025))
            lx = max(8, w_px - logo.width - pad)
            ly = max(8, h_px - logo.height - pad - int(tam_logo * 0.35))
            overlay.alpha_composite(logo, (lx, ly))
            draw_ov = ImageDraw.Draw(overlay)
            fonte_rod = _obter_fonte_pil(max(13, int(min(w_px, h_px) * 0.018)), negrito=True)
            bbox = draw_ov.textbbox((0, 0), texto_completo, font=fonte_rod)
            tw = bbox[2] - bbox[0]
            tx = max(10, w_px - tw - pad)
            ty = min(h_px - 20, ly + logo.height + 4)
            draw_ov.text((tx, ty), texto_completo, fill=cor_marca, font=fonte_rod)

        elif posicao == "MOSAICO":
            passo_x = max(260, w_px // 3)
            passo_y = max(220, h_px // 4)
            fonte_mos = _obter_fonte_pil(max(14, int(min(w_px, h_px) * 0.022)), negrito=True)
            carimbo = Image.new("RGBA", (passo_x, passo_y), (0, 0, 0, 0))
            dc = ImageDraw.Draw(carimbo)
            dc.text((20, passo_y // 2), texto_completo[:48], fill=cor_marca, font=fonte_mos)
            carimbo_rot = carimbo.rotate(28, expand=True, resample=Image.Resampling.BICUBIC)
            for y0 in range(-passo_y // 2, h_px + passo_y, passo_y):
                for x0 in range(-passo_x // 2, w_px + passo_x, passo_x):
                    if 0 <= x0 < w_px and 0 <= y0 < h_px:
                        caixa = carimbo_rot.crop(
                            (0, 0, min(carimbo_rot.width, w_px - x0), min(carimbo_rot.height, h_px - y0))
                        )
                        overlay.alpha_composite(caixa, (x0, y0))

        else:
            # DIAGONAL_CENTRAL (Padrão Institucional FCJA)
            diag = int(math.hypot(w_px, h_px))
            stamp = Image.new("RGBA", (diag, max(240, diag // 3)), (0, 0, 0, 0))
            tam_logo = max(80, min(260, int(min(w_px, h_px) * 0.18)))
            logo = _carregar_logo_rgba(tam_logo, alpha_fator)
            sx = (stamp.width - logo.width) // 2
            sy = max(10, (stamp.height - logo.height) // 2 - int(tam_logo * 0.22))
            stamp.alpha_composite(logo, (sx, sy))

            ds = ImageDraw.Draw(stamp)
            fonte_diag = _obter_fonte_pil(max(18, int(min(w_px, h_px) * 0.032)), negrito=True)
            bbox = ds.textbbox((0, 0), texto_completo, font=fonte_diag)
            tw = bbox[2] - bbox[0]
            ds.text(
                (max(10, (stamp.width - tw) // 2), sy + logo.height + 10),
                texto_completo,
                fill=cor_marca,
                font=fonte_diag,
            )
            rot = stamp.rotate(32, expand=True, resample=Image.Resampling.BICUBIC)
            ox = (w_px - rot.width) // 2
            oy = (h_px - rot.height) // 2
            # Recorta para caber na imagem
            src_x0 = max(0, -ox)
            src_y0 = max(0, -oy)
            dst_x0 = max(0, ox)
            dst_y0 = max(0, oy)
            larg_c = min(rot.width - src_x0, w_px - dst_x0)
            alt_c = min(rot.height - src_y0, h_px - dst_y0)
            if larg_c > 0 and alt_c > 0:
                recorte = rot.crop((src_x0, src_y0, src_x0 + larg_c, src_y0 + alt_c))
                overlay.alpha_composite(recorte, (dst_x0, dst_y0))

        base_rgba = Image.alpha_composite(base_rgba, overlay)

    # 2. Faixa Técnica Externa com Régua Gráfica Digital Calibrada + Dimensões Reais (sem cobrir o documento!)
    if regua_ativa:
        alt_faixa = max(78, int(h_px * 0.065))
        tela_final = Image.new("RGB", (w_px, h_px + alt_faixa), (248, 250, 252))
        tela_final.paste(base_rgba.convert("RGB"), (0, 0))

        df = ImageDraw.Draw(tela_final)
        y_topo_faixa = h_px
        # Linha divisória azul-marinho institucional
        df.rectangle([0, y_topo_faixa, w_px, y_topo_faixa + max(3, alt_faixa // 22)], fill=(30, 58, 138))

        pad_x = max(16, w_px // 45)
        fonte_tit = _obter_fonte_pil(max(11, int(alt_faixa * 0.19)), negrito=True)
        fonte_sub = _obter_fonte_pil(max(10, int(alt_faixa * 0.16)), negrito=False)

        if dpi_val > 20 and metro.get("calculado"):
            larg_cm_float = float(metro.get("larguraCm") or 21.0)
            comp_regua_cm = _escolher_comprimento_regua_cm(larg_cm_float)
            px_por_cm = dpi_val / 2.54
            px_por_mm = px_por_cm / 10.0
            larg_regua_px = int(round(comp_regua_cm * px_por_cm))

            # Garante que a régua não ultrapasse 46% da largura da faixa
            while larg_regua_px > int(w_px * 0.46) and comp_regua_cm > 1:
                comp_regua_cm = max(1, comp_regua_cm // 2)
                larg_regua_px = int(round(comp_regua_cm * px_por_cm))

            rx0 = pad_x
            ry_barra = y_topo_faixa + int(alt_faixa * 0.30)
            alt_blocos = max(8, int(alt_faixa * 0.16))

            # Blocos fotogramétricos alternados preto/branco a cada 1 cm
            for c_i in range(comp_regua_cm):
                bx0 = rx0 + int(round(c_i * px_por_cm))
                bx1 = rx0 + int(round((c_i + 1) * px_por_cm))
                cor_bloco = (15, 23, 42) if c_i % 2 == 0 else (255, 255, 255)
                df.rectangle([bx0, ry_barra, bx1, ry_barra + alt_blocos], fill=cor_bloco, outline=(15, 23, 42))

            # Traços graduados em milímetros (1 mm, 5 mm, 10 mm)
            total_mm = comp_regua_cm * 10
            for m_i in range(total_mm + 1):
                mx = rx0 + int(round(m_i * px_por_mm))
                if m_i % 10 == 0:
                    alt_t = int(alt_faixa * 0.22)
                    df.line([(mx, ry_barra + alt_blocos), (mx, ry_barra + alt_blocos + alt_t)], fill=(15, 23, 42), width=2)
                    rot_cm = f"{m_i // 10} cm" if m_i == total_mm else f"{m_i // 10}"
                    df.text((mx - 3, ry_barra + alt_blocos + alt_t + 2), rot_cm, fill=(15, 23, 42), font=fonte_sub)
                elif m_i % 5 == 0:
                    alt_t = int(alt_faixa * 0.14)
                    df.line([(mx, ry_barra + alt_blocos), (mx, ry_barra + alt_blocos + alt_t)], fill=(71, 85, 105), width=1)
                elif px_por_mm >= 3.2:
                    alt_t = int(alt_faixa * 0.08)
                    df.line([(mx, ry_barra + alt_blocos), (mx, ry_barra + alt_blocos + alt_t)], fill=(148, 163, 184), width=1)

            x_info = max(rx0 + larg_regua_px + pad_x * 2, int(w_px * 0.44))
        else:
            x_info = pad_x

        dim_str = metro.get("dimensoesFisicasTexto") or f"{w_px} × {h_px} px"
        linha1 = f"FUNDAÇÃO CASA DE JOSÉ AMÉRICO (FCJA) — DERIVADA DE DIFUSÃO (DIP)"
        partes_l2 = [f"Dimensões Reais do Original: {dim_str}"]
        if protocolo_nup:
            partes_l2.append(f"NUP: {protocolo_nup}")
        if aip_uuid:
            partes_l2.append(f"AIP: {aip_uuid[:18]}")
        linha2 = "  |  ".join(partes_l2)

        df.text((x_info, y_topo_faixa + int(alt_faixa * 0.20)), linha1, fill=(30, 58, 138), font=fonte_tit)
        df.text((x_info, y_topo_faixa + int(alt_faixa * 0.52)), linha2, fill=(51, 65, 85), font=fonte_sub)
    else:
        tela_final = base_rgba.convert("RGB")

    saida = io.BytesIO()
    dpi_tuple = (dpi_val, dpi_val) if dpi_val > 20 else (300, 300)
    tela_final.save(saida, format="JPEG", quality=90, dpi=dpi_tuple)
    return saida.getvalue()


def estampar_pdf_dip_bytes(
    caminho_pdf: str,
    cfg: ConfigArchivematicaModel,
    protocolo_nup: str = "",
    aip_uuid: str = "",
) -> bytes:
    """
    Aplica Marca d'Água vetorial translúcida e Faixa Técnica Externa com Régua Gráfica Real (1:1 em cm/mm)
    em todas as páginas de um documento PDF, expandindo a página para baixo (46 pt) para nunca cobrir o texto.
    """
    metro = calcular_dimensoes_fisicas_arquivo(caminho_pdf, ext="pdf")
    marca_ativa = bool(getattr(cfg, "dip_marca_dagua_ativa", 1))
    regua_ativa = bool(getattr(cfg, "dip_regua_escala_ativa", 1))
    opacidade_pct = max(8, min(65, int(getattr(cfg, "dip_marca_dagua_opacidade", 22) or 22)))
    alpha_val = opacidade_pct / 100.0
    posicao = str(getattr(cfg, "dip_marca_dagua_posicao", "DIAGONAL_CENTRAL") or "DIAGONAL_CENTRAL").upper()
    texto_base = str(
        getattr(cfg, "dip_marca_dagua_texto", "") or "ACERVO FUNDAÇÃO CASA DE JOSÉ AMÉRICO (FCJA)"
    ).strip()
    texto_completo = f"{texto_base} · {protocolo_nup}" if protocolo_nup else texto_base

    reader = pypdf.PdfReader(caminho_pdf)
    writer = pypdf.PdfWriter()
    alt_faixa_pt = 46.0 if regua_ativa else 0.0

    logo_path = caminho_logo_marca_dagua_custom() if possui_logo_customizada() else ""

    for page in reader.pages:
        box = page.cropbox if page.cropbox else page.mediabox
        w_pt = abs(float(box.width))
        h_pt = abs(float(box.height))
        h_total_pt = h_pt + alt_faixa_pt

        # Cria camada vetorial em ReportLab para esta página
        packet = io.BytesIO()
        c = pdf_canvas.Canvas(packet, pagesize=(w_pt, h_total_pt))

        if marca_ativa:
            c.saveState()
            try:
                c.setFillAlpha(alpha_val)
                c.setStrokeAlpha(alpha_val)
            except Exception:
                pass
            c.setFillColorRGB(0.12, 0.23, 0.54)

            if posicao == "RODAPE_DIREITO":
                c.setFont("Helvetica-Bold", max(9, min(14, w_pt * 0.018)))
                c.drawRightString(w_pt - 20, alt_faixa_pt + 18, texto_completo)
                if logo_path:
                    c.drawImage(ImageReader(logo_path), w_pt - 74, alt_faixa_pt + 34, width=48, height=48, mask="auto")
            elif posicao == "MOSAICO":
                c.setFont("Helvetica-Bold", 11)
                for y_m in range(int(alt_faixa_pt) + 40, int(h_total_pt), 160):
                    for x_m in range(40, int(w_pt), 240):
                        c.saveState()
                        c.translate(x_m, y_m)
                        c.rotate(28)
                        c.drawString(0, 0, texto_completo[:45])
                        c.restoreState()
            else:
                c.translate(w_pt / 2.0, alt_faixa_pt + (h_pt / 2.0))
                c.rotate(34)
                if logo_path:
                    c.drawImage(ImageReader(logo_path), -36, 12, width=72, height=72, mask="auto")
                c.setFont("Helvetica-Bold", max(14, min(26, w_pt * 0.032)))
                c.drawCentredString(0, -10, texto_completo)
            c.restoreState()

        if regua_ativa:
            c.saveState()
            # Fundo claro da faixa técnica externa (y = 0 .. 46 pt)
            c.setFillColorRGB(0.97, 0.98, 0.99)
            c.rect(0, 0, w_pt, alt_faixa_pt, fill=1, stroke=0)
            c.setStrokeColorRGB(0.12, 0.23, 0.54)
            c.setLineWidth(1.5)
            c.line(0, alt_faixa_pt, w_pt, alt_faixa_pt)

            # Régua vetorial 1:1 calibrada em centímetros e milímetros reais (28.3465 pt = 1 cm exato)
            larg_pag_cm = (w_pt / 72.0) * 2.54
            comp_cm = 5 if larg_pag_cm >= 14.0 else (2 if larg_pag_cm >= 6.0 else 1)
            rx0 = 18.0
            ry0 = 24.0
            alt_b = 6.5

            for ci in range(comp_cm):
                bx = rx0 + ci * PT_POR_CM
                if ci % 2 == 0:
                    c.setFillColorRGB(0.06, 0.09, 0.16)
                else:
                    c.setFillColorRGB(1.0, 1.0, 1.0)
                c.setStrokeColorRGB(0.06, 0.09, 0.16)
                c.setLineWidth(0.6)
                c.rect(bx, ry0, PT_POR_CM, alt_b, fill=1, stroke=1)

            c.setFillColorRGB(0.06, 0.09, 0.16)
            c.setFont("Helvetica", 6.5)
            for mi in range(comp_cm * 10 + 1):
                mx = rx0 + mi * PT_POR_MM
                if mi % 10 == 0:
                    c.setLineWidth(0.8)
                    c.line(mx, ry0, mx, ry0 - 6.5)
                    lbl = f"{mi // 10} cm" if mi == comp_cm * 10 else f"{mi // 10}"
                    c.drawString(mx - 2, ry0 - 13.5, lbl)
                elif mi % 5 == 0:
                    c.setLineWidth(0.5)
                    c.line(mx, ry0, mx, ry0 - 4.2)
                else:
                    c.setLineWidth(0.3)
                    c.line(mx, ry0, mx, ry0 - 2.4)

            # Metadados de dimensão real calculada à direita da régua
            x_txt = rx0 + (comp_cm * PT_POR_CM) + 22.0
            dim_str = metro.get("dimensoesFisicasTexto") or f"{larg_pag_cm:.1f} x {(h_pt / 72.0) * 2.54:.1f} cm"
            c.setFillColorRGB(0.12, 0.23, 0.54)
            c.setFont("Helvetica-Bold", 7.8)
            c.drawString(x_txt, 27.5, "FUNDAÇÃO CASA DE JOSÉ AMÉRICO (FCJA) — CÓPIA DE DIFUSÃO (DIP)")
            c.setFillColorRGB(0.20, 0.25, 0.33)
            c.setFont("Helvetica", 7.2)
            info_l2 = f"Dimensões Reais do Original: {dim_str}"
            if protocolo_nup:
                info_l2 += f"  |  NUP: {protocolo_nup}"
            if aip_uuid:
                info_l2 += f"  |  AIP: {aip_uuid[:16]}"
            c.drawString(x_txt, 15.0, info_l2)
            c.restoreState()

        c.save()
        packet.seek(0)
        overlay_pdf = pypdf.PdfReader(packet)
        overlay_page = overlay_pdf.pages[0]

        if regua_ativa:
            nova_pag = pypdf.PageObject.create_blank_page(width=w_pt, height=h_total_pt)
            nova_pag.merge_transformed_page(
                page, Transformation().translate(tx=0, ty=alt_faixa_pt)
            )
            nova_pag.merge_page(overlay_page)
            writer.add_page(nova_pag)
        else:
            page.merge_page(overlay_page)
            writer.add_page(page)

    out_buf = io.BytesIO()
    writer.write(out_buf)
    return out_buf.getvalue()


def gerar_previa_visual_dip(
    cfg: ConfigArchivematicaModel,
    opacidade: Optional[int] = None,
    posicao: Optional[str] = None,
    texto: Optional[str] = None,
    regua_ativa: Optional[bool] = None,
    marca_ativa: Optional[bool] = None,
) -> bytes:
    """
    Gera uma imagem JPEG de demonstração ao vivo simulando um manuscrito histórico A4 (21,0 x 29,7 cm)
    da Fundação Casa de José Américo com as configurações escolhidas de Marca d'Água e Régua Digital.
    """
    # Folha A4 proporcional a 100 DPI (827 x 1169 px) para renderização instantânea (< 30 ms)
    dpi_sim = 100
    w_px, h_px = 827, 1169
    folha = Image.new("RGB", (w_px, h_px), (251, 247, 236))
    d = ImageDraw.Draw(folha)
    d.rectangle([36, 36, w_px - 36, h_px - 36], outline=(203, 188, 158), width=2)
    f_cab = _obter_fonte_pil(20, negrito=True)
    f_corpo = _obter_fonte_pil(15, negrito=False)
    d.text((70, 75), "FUNDAÇÃO CASA DE JOSÉ AMÉRICO — MANUSCRITO HISTÓRICO", fill=(51, 65, 85), font=f_cab)
    d.text((70, 110), "Simulação de Derivada de Acesso (Pacote DIP) · Suporte Original A4 (21,0 × 29,7 cm)", fill=(100, 116, 139), font=f_corpo)
    for linha_y in range(180, h_px - 110, 38):
        d.line([(70, linha_y), (w_px - 70, linha_y)], fill=(226, 216, 195), width=1)

    tmp_path = os.path.join(database.PASTA_DIPS_PROCESSADOS, "_preview_sample_a4.tif")
    folha.save(tmp_path, format="TIFF", dpi=(dpi_sim, dpi_sim))

    return estampar_imagem_dip_bytes(
        caminho_imagem=tmp_path,
        cfg=cfg,
        protocolo_nup="FCJA.NMJAA.2026.00001",
        aip_uuid="a1b2c3d4-fcja-rdcarq",
        opacidade_override=opacidade,
        posicao_override=posicao,
        texto_override=texto,
        regua_override=regua_ativa,
        marca_ativa_override=marca_ativa,
    )


def gerar_copia_dip_documento_individual(
    db: Session,
    doc: DocumentoModel,
    caminho_fisico: str,
    usuario_responsavel: str = "arquivista",
    ip_origem: str = "127.0.0.1",
) -> Tuple[bytes, str, str]:
    """
    Gera sob demanda a Cópia de Difusão (DIP) com Marca d'Água FCJA + Escala Digital
    para um documento individual do acervo, mantendo o arquivo original intacto.
    Retorna (conteudo_bytes, media_type, nome_arquivo_saida).
    """
    if not caminho_fisico or not os.path.isfile(caminho_fisico):
        raise FileNotFoundError("Componente digital físico não localizado no servidor.")

    cfg = obter_config_archivematica(db)
    ext = (doc.ext or os.path.splitext(caminho_fisico)[1]).lower().lstrip(".")
    base_nome = os.path.splitext(doc.nome or f"doc_{doc.id}")[0]

    if ext == "pdf":
        dados = estampar_pdf_dip_bytes(
            caminho_pdf=caminho_fisico,
            cfg=cfg,
            protocolo_nup=doc.numero_protocolo or "",
            aip_uuid=doc.aip_uuid_archivematica or "",
        )
        media = "application/pdf"
        nome_saida = f"{base_nome}_DIP_FCJA.pdf"
    elif ext in ("tif", "tiff", "jpg", "jpeg", "png", "bmp", "webp"):
        dados = estampar_imagem_dip_bytes(
            caminho_imagem=caminho_fisico,
            cfg=cfg,
            protocolo_nup=doc.numero_protocolo or "",
            aip_uuid=doc.aip_uuid_archivematica or "",
        )
        media = "image/jpeg"
        nome_saida = f"{base_nome}_DIP_FCJA.jpg"
    else:
        raise ValueError(
            f"O formato '.{ext}' não suporta carimbo visual DIP (disponível para PDF, TIFF, JPEG e PNG)."
        )

    # Registra os 3 metadados técnicos exclusivos de derivadas (Quadro 3 das Diretrizes FCJA, págs. 17–18)
    doc.data_modificacao_derivada = datetime.now().strftime("%d/%m/%Y %H:%M:%S")
    doc.responsavel_modificacao_derivada = usuario_responsavel
    doc.software_processamento_imagem = "SIGAD FCJA — Módulo DIP (Pillow / ReportLab)"

    registrar_evento(
        db=db,
        categoria_evento="PRESERVACAO",
        tipo_evento="GERACAO_DERIVADA_DIP_MARCA_DAGUA",
        documento_id=str(doc.id),
        numero_protocolo=doc.numero_protocolo or "",
        usuario_responsavel=usuario_responsavel,
        resultado="SUCESSO",
        hash_evidencia=doc.hash_sha256 or "",
        ip_origem=ip_origem,
        detalhes=(
            f"Cópia de Difusão (DIP) gerada com Marca d'Água FCJA e Escala Digital "
            f"para '{doc.nome}' (Matriz original mantida intacta com SHA-256 preservado)."
        ),
    )
    db.commit()
    return (dados, media, nome_saida)


def listar_dips_storage_service_e_locais(db: Session) -> Dict[str, Any]:
    """
    Consulta pacotes DIP disponíveis no Storage Service do Archivematica (:8000, package_type=DIP)
    e lista também todos os pacotes SIP/AIP do SIGAD aptos a gerar DIP com Marca d'Água FCJA.
    """
    cfg = obter_config_archivematica(db)
    url_ss = (getattr(cfg, "url_storage_service", "") or "http://192.168.1.132:8000").rstrip("/")
    dips_remotos: List[Dict[str, Any]] = []
    ss_alcancado = False

    user_ss = getattr(cfg, "usuario_storage_service", "") or cfg.usuario_archivematica
    key_ss = getattr(cfg, "api_key_storage_service", "") or cfg.api_key_archivematica

    if user_ss and key_ss:
        try:
            req = urllib.request.Request(
                f"{url_ss}/api/v2/file/?package_type=DIP",
                headers={
                    "Accept": "application/json",
                    "Authorization": f"ApiKey {user_ss}:{key_ss}",
                },
                method="GET",
            )
            with urllib.request.urlopen(req, timeout=2.5) as resp:
                corpo = json.loads(resp.read().decode("utf-8") or "{}")
                ss_alcancado = True
                for obj in corpo.get("objects", []):
                    if isinstance(obj, dict):
                        dips_remotos.append(
                            {
                                "uuid": str(obj.get("uuid") or ""),
                                "currentPath": str(obj.get("current_path") or ""),
                                "size": int(obj.get("size") or 0),
                                "status": str(obj.get("status") or ""),
                            }
                        )
        except Exception:
            pass

    pacotes = db.query(PacoteSipModel).order_by(PacoteSipModel.id.desc()).all()
    pacotes_aptos = [
        {
            "sipId": p.id,
            "codigoSip": p.codigo_sip,
            "titulo": p.titulo,
            "statusSip": p.status_sip,
            "aipUuid": p.aip_uuid or "",
            "quantidadeDocumentos": p.quantidade_documentos or 0,
            "dipGerado": bool(getattr(p, "dip_gerado", 0)),
            "criadoEm": p.criado_em or "",
        }
        for p in pacotes
    ]

    return {
        "storageServiceConsultado": url_ss,
        "storageServiceOnline": ss_alcancado,
        "dipsRemotosStorageService": dips_remotos,
        "pacotesSigadParaDip": pacotes_aptos,
        "possuiLogoCustomizada": possui_logo_customizada(),
    }


def construir_pacote_dip_carimbado_zip(
    db: Session,
    sip_id: int,
    usuario_responsavel: str = "arquivista",
    ip_origem: str = "127.0.0.1",
) -> str:
    """
    Constrói um pacote completo DIP (.zip) a partir de um Pacote SIP/AIP do SIGAD (ou do
    pacote correspondente no Archivematica), aplicando Marca d'Água institucional da FCJA e
    Faixa Técnica Externa com Régua Gráfica Calibrada em todos os PDFs e Imagens de acesso.
    """
    sip = db.query(PacoteSipModel).filter(PacoteSipModel.id == sip_id).first()
    if not sip:
        raise ValueError("Pacote SIP/AIP não encontrado.")

    cfg = obter_config_archivematica(db)
    codigo_dip = (
        sip.codigo_sip.replace("-SIP-", "-DIP-")
        if "-SIP-" in sip.codigo_sip
        else f"{sip.codigo_sip}_DIP"
    )
    pasta_trabalho = os.path.join(database.PASTA_DIPS_PROCESSADOS, codigo_dip)
    if os.path.exists(pasta_trabalho):
        shutil.rmtree(pasta_trabalho, ignore_errors=True)

    pasta_objs_dip = os.path.join(pasta_trabalho, "objects")
    pasta_meta_dip = os.path.join(pasta_trabalho, "metadata")
    os.makedirs(pasta_objs_dip, exist_ok=True)
    os.makedirs(pasta_meta_dip, exist_ok=True)

    # Localiza os documentos vinculados ao pacote
    docs_pacote = (
        db.query(DocumentoModel)
        .filter(DocumentoModel.pacote_sip_id == sip.codigo_sip)
        .all()
    )
    if not docs_pacote and sip.documentos_json:
        try:
            ids_json = [str(x.get("id")) for x in json.loads(sip.documentos_json) if isinstance(x, dict)]
            if ids_json:
                docs_pacote = db.query(DocumentoModel).filter(DocumentoModel.id.in_(ids_json)).all()
        except Exception:
            pass

    manifesto_itens: List[Dict[str, Any]] = []

    # Extrai temporariamente o .zip original do SIP como fonte confiável dos binários empacotados
    pasta_extracao_sip = os.path.join(pasta_trabalho, "_sip_src")
    mapa_arquivos_sip: Dict[str, str] = {}
    if sip.caminho_zip and os.path.isfile(sip.caminho_zip):
        os.makedirs(pasta_extracao_sip, exist_ok=True)
        with zipfile.ZipFile(sip.caminho_zip, "r") as zf:
            zf.extractall(pasta_extracao_sip)
        for r_dir, _, r_files in os.walk(pasta_extracao_sip):
            for nf in r_files:
                if "/objects/" in os.path.join(r_dir, nf).replace("\\", "/"):
                    mapa_arquivos_sip[nf] = os.path.join(r_dir, nf)

    for idx, (nome_obj, caminho_obj) in enumerate(sorted(mapa_arquivos_sip.items()), start=1):
        ext = os.path.splitext(nome_obj)[1].lower().lstrip(".")
        # Tenta associar ao DocumentoModel correspondente pelo prefixo de ID ou tronco sanitizado
        tronco_obj = os.path.splitext(nome_obj)[0].upper()
        doc_match = next(
            (
                d
                for d in docs_pacote
                if nome_obj.upper().startswith(f"{str(d.id).upper().replace('-', '_')}_")
                or nome_obj.startswith(f"{d.id}_")
                or os.path.splitext(d.nome or "")[0].upper().replace(" ", "_") in tronco_obj
            ),
            None,
        )
        nup = (doc_match.numero_protocolo if doc_match else "") or sip.codigo_sip
        metro = calcular_dimensoes_fisicas_arquivo(caminho_obj, ext=ext)

        base_limpa = os.path.splitext(nome_obj)[0]
        if ext == "pdf":
            dip_bytes = estampar_pdf_dip_bytes(
                caminho_pdf=caminho_obj,
                cfg=cfg,
                protocolo_nup=nup,
                aip_uuid=sip.aip_uuid or "",
            )
            nome_dip_arq = f"{base_limpa}_DIP_FCJA.pdf"
            acao_aplicada = "Marca d'Água Vetorial PDF + Régua Calibrada Externa (1:1)"
        elif ext in ("tif", "tiff", "jpg", "jpeg", "png", "bmp"):
            dip_bytes = estampar_imagem_dip_bytes(
                caminho_imagem=caminho_obj,
                cfg=cfg,
                protocolo_nup=nup,
                aip_uuid=sip.aip_uuid or "",
            )
            nome_dip_arq = f"{base_limpa}_DIP_FCJA.jpg"
            acao_aplicada = "Derivada JPEG + Marca d'Água FCJA + Régua Gráfica Calibrada Externa"
        else:
            with open(caminho_obj, "rb") as f_raw:
                dip_bytes = f_raw.read()
            nome_dip_arq = nome_obj
            acao_aplicada = "Cópia de Difusão Direta (formato tabular/textual)"

        destino_arq = os.path.join(pasta_objs_dip, nome_dip_arq)
        with open(destino_arq, "wb") as f_out:
            f_out.write(dip_bytes)

        manifesto_itens.append(
            {
                "ordem": idx,
                "arquivoDip": f"objects/{nome_dip_arq}",
                "protocoloNup": nup,
                "dimensoesFisicasReais": metro.get("dimensoesFisicasTexto") or "N/A",
                "resolucaoOriginalDpi": metro.get("resolucaoDpi") or 0,
                "tratamentoDifusao": acao_aplicada,
                "tamanhoDipBytes": len(dip_bytes),
            }
        )

    # Remove diretório temporário de extração
    if os.path.exists(pasta_extracao_sip):
        shutil.rmtree(pasta_extracao_sip, ignore_errors=True)

    # Grava manifesto JSON de difusão DIP (pronto para consumo pelo AtoM / Pesquisadores)
    manifesto_dip = {
        "codigoDip": codigo_dip,
        "pacoteSipOrigem": sip.codigo_sip,
        "aipUuidArchivematica": sip.aip_uuid or "",
        "instituicaoCustodiadora": "Fundação Casa de José Américo (FCJA)",
        "marcaDaguaAplicada": bool(getattr(cfg, "dip_marca_dagua_ativa", 1)),
        "textoMarcaDagua": getattr(cfg, "dip_marca_dagua_texto", ""),
        "reguaEscalaDigitalExterna": bool(getattr(cfg, "dip_regua_escala_ativa", 1)),
        "notaPreservacao": (
            "As matrizes originais permanecem intactas e sem marca d'água no pacote AIP de guarda permanente."
        ),
        "geradoEm": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
        "objetosDifusao": manifesto_itens,
    }
    with open(os.path.join(pasta_meta_dip, "dip_manifest_fcja.json"), "w", encoding="utf-8") as fm:
        json.dump(manifesto_dip, fm, ensure_ascii=False, indent=2)

    caminho_zip_dip = os.path.join(database.PASTA_DIPS_PROCESSADOS, f"{codigo_dip}.zip")
    with zipfile.ZipFile(caminho_zip_dip, "w", zipfile.ZIP_DEFLATED) as zf_out:
        for r_dir, _, r_files in os.walk(pasta_trabalho):
            for nf in sorted(r_files):
                abs_f = os.path.join(r_dir, nf)
                rel_f = os.path.join(codigo_dip, os.path.relpath(abs_f, pasta_trabalho)).replace("\\", "/")
                zf_out.write(abs_f, rel_f)

    sip.dip_gerado = 1
    sip.caminho_dip_zip = caminho_zip_dip
    sip.atualizado_em = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    registrar_evento(
        db=db,
        categoria_evento="PRESERVACAO",
        tipo_evento="GERACAO_PACOTE_DIP_FCJA",
        numero_protocolo=codigo_dip,
        usuario_responsavel=usuario_responsavel,
        resultado="SUCESSO",
        ip_origem=ip_origem,
        detalhes=(
            f"Pacote de Difusão '{codigo_dip}.zip' gerado com Marca d'Água FCJA e Escala Gráfica Digital "
            f"({len(manifesto_itens)} objeto(s)) a partir de '{sip.codigo_sip}'."
        ),
    )
    db.commit()
    return caminho_zip_dip

"""
Serviço de Validação de Padrões de Digitalização (Quadro 2) e Controle de Qualidade (Quadro 5 & Apêndice 1)
— Diretrizes para Digitalização de Documentos da Fundação Casa de José Américo (SRP).

Responsabilidades:
  1. Catalogar e validar automaticamente todos os 11 perfis oficiais do Quadro 2 (págs. 15–16):
     - DPI mínimo (300 / 600 / 3000 DPI);
     - Formato da matriz (TIFF ou PDF/A sem compressão; Negativos exclusivamente TIFF);
     - Modo de cor (Bitonal, Tons de cinza, RGB) e profundidade mínima de bits (4 / 8 / 24 bits);
     - Recomendações de margem preta de 0,2 cm, carta de cinza/cor e proibição de interpolação na Matriz;
  2. Gerenciar os 12 critérios oficiais de inspeção do Quadro 5 (pág. 20), registro de resoluções
     de não conformidade, inspeção em lote/amostragem e estatísticas de melhoria contínua;
  3. Exportar a Planilha Oficial de Controle de Qualidade — Apêndice 1 (pág. 39) + Listagem dos
     18 Metadados Técnicos do Quadro 3 (págs. 16–18 e pág. 20) em formato Excel (.xlsx) com 2 abas.
"""

import io
import json
import re
import zipfile
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple
from xml.sax.saxutils import escape
from sqlalchemy.orm import Session

from models.documento import DocumentoModel
from services.auditoria_service import registrar_evento


# Os 11 perfis exatos do QUADRO 2 — REQUISITOS PARA PRODUÇÃO DE MATRIZES DIGITAIS (págs. 15–16)
PERFIS_QUADRO2_FCJA: List[Dict[str, Any]] = [
    {
        "codigo": "TEXTO_IMPRESSO_PB_SEM_ILUSTRACAO",
        "generoDocumento": "Textos impressos, sem ilustração, P&B (sem manchas)",
        "tipoReproducao": "Bitonal",
        "formatosAceitos": ["tif", "tiff", "pdf"],
        "exigeApenasTiff": False,
        "semCompressao": True,
        "dpiMinimo": 300,
        "bitsMinimo": 1,
        "bitsRecomendado": "4 bits (Bitonal)",
        "modoCorEsperado": ["bitonal", "cinza", "grayscale", "rgb"],
        "exigeMargemPreta": True,
        "recomendaCartaCinza": False,
        "especificacaoOficial": "300 dpi, 4 bits, escala 1:1, margem preta 0,2 cm (TIFF ou PDF/A s/ compressão)",
    },
    {
        "codigo": "TEXTO_IMPRESSO_PB_COM_ILUSTRACAO",
        "generoDocumento": "Textos impressos, com ilustrações em P&B (com manchas)",
        "tipoReproducao": "Tons de cinza / escala de cinza",
        "formatosAceitos": ["tif", "tiff", "pdf"],
        "exigeApenasTiff": False,
        "semCompressao": True,
        "dpiMinimo": 300,
        "bitsMinimo": 8,
        "bitsRecomendado": "8 bits",
        "modoCorEsperado": ["cinza", "grayscale", "rgb"],
        "exigeMargemPreta": True,
        "recomendaCartaCinza": False,
        "especificacaoOficial": "300 dpi, 8 bits, escala 1:1, margem preta 0,2 cm (TIFF ou PDF/A s/ compressão)",
    },
    {
        "codigo": "TEXTO_IMPRESSO_COR",
        "generoDocumento": "Textos impressos, com ilustração e cor",
        "tipoReproducao": "Colorido",
        "formatosAceitos": ["tif", "tiff", "pdf"],
        "exigeApenasTiff": False,
        "semCompressao": True,
        "dpiMinimo": 300,
        "bitsMinimo": 24,
        "bitsRecomendado": "24 bits (8 bits/canal) RGB",
        "modoCorEsperado": ["rgb", "colorido"],
        "exigeMargemPreta": True,
        "recomendaCartaCinza": False,
        "especificacaoOficial": "300 dpi, 24 bits RGB, escala 1:1, margem preta 0,2 cm (TIFF ou PDF/A s/ compressão)",
    },
    {
        "codigo": "MANUSCRITO_SEM_COR",
        "generoDocumento": "Manuscritos sem a presença de cor",
        "tipoReproducao": "Tons de cinza / escala de cinza",
        "formatosAceitos": ["tif", "tiff", "pdf"],
        "exigeApenasTiff": False,
        "semCompressao": True,
        "dpiMinimo": 300,
        "bitsMinimo": 8,
        "bitsRecomendado": "8 bits (Tons de cinza)",
        "modoCorEsperado": ["cinza", "grayscale", "rgb"],
        "exigeMargemPreta": True,
        "recomendaCartaCinza": False,
        "especificacaoOficial": "300 dpi, escala 1:1, margem preta 0,2 cm, tons de cinza (TIFF ou PDF/A s/ compressão)",
    },
    {
        "codigo": "MANUSCRITO_COM_COR",
        "generoDocumento": "Manuscritos com a presença de cor",
        "tipoReproducao": "Colorido",
        "formatosAceitos": ["tif", "tiff", "pdf"],
        "exigeApenasTiff": False,
        "semCompressao": True,
        "dpiMinimo": 300,
        "bitsMinimo": 24,
        "bitsRecomendado": "24 bits (8 bits/canal) RGB",
        "modoCorEsperado": ["rgb", "colorido"],
        "exigeMargemPreta": True,
        "recomendaCartaCinza": False,
        "especificacaoOficial": "300 dpi, 24 bits RGB, escala 1:1, margem preta 0,2 cm (TIFF ou PDF/A s/ compressão)",
    },
    {
        "codigo": "FOTOGRAFIA_PB_COR",
        "generoDocumento": "Fotografias (Preto e Branco e Cor)",
        "tipoReproducao": "Colorido",
        "formatosAceitos": ["tif", "tiff", "pdf"],
        "exigeApenasTiff": False,
        "semCompressao": True,
        "dpiMinimo": 300,
        "bitsMinimo": 24,
        "bitsRecomendado": "24 bits (8 bits/canal) RGB",
        "modoCorEsperado": ["rgb", "colorido"],
        "exigeMargemPreta": True,
        "recomendaCartaCinza": True,
        "especificacaoOficial": "300 dpi, 24 bits RGB, escala 1:1, margem preta 0,2 cm + carta de cinza (TIFF ou PDF/A s/ compressão)",
    },
    {
        "codigo": "NEGATIVO_DIAPOSITIVO",
        "generoDocumento": "Negativos fotográficos e diapositivos",
        "tipoReproducao": "Colorido",
        "formatosAceitos": ["tif", "tiff"],
        "exigeApenasTiff": True,
        "semCompressao": True,
        "dpiMinimo": 3000,
        "bitsMinimo": 24,
        "bitsRecomendado": "24 bits (8 bits/canal) RGB",
        "modoCorEsperado": ["rgb", "colorido"],
        "exigeMargemPreta": False,
        "recomendaCartaCinza": False,
        "especificacaoOficial": "Mín. 3000 dpi, 24 bits RGB, exclusivamente TIFF sem compressão",
    },
    {
        "codigo": "CARTOGRAFICO",
        "generoDocumento": "Documentos cartográficos",
        "tipoReproducao": "Colorido",
        "formatosAceitos": ["tif", "tiff", "pdf"],
        "exigeApenasTiff": False,
        "semCompressao": True,
        "dpiMinimo": 300,
        "bitsMinimo": 24,
        "bitsRecomendado": "24 bits (8 bits/canal) RGB",
        "modoCorEsperado": ["rgb", "colorido"],
        "exigeMargemPreta": True,
        "recomendaCartaCinza": True,
        "especificacaoOficial": "300 dpi, 24 bits RGB, escala 1:1, margem preta 0,2 cm + carta de cinza (TIFF ou PDF/A s/ compressão)",
    },
    {
        "codigo": "PLANTAS",
        "generoDocumento": "Plantas",
        "tipoReproducao": "Preto e branco (ou tons de cinza)",
        "formatosAceitos": ["tif", "tiff", "pdf"],
        "exigeApenasTiff": False,
        "semCompressao": False,
        "dpiMinimo": 600,
        "bitsMinimo": 8,
        "bitsRecomendado": "8 bits (P&B / tons de cinza)",
        "modoCorEsperado": ["bitonal", "cinza", "grayscale", "rgb"],
        "exigeMargemPreta": False,
        "recomendaCartaCinza": False,
        "especificacaoOficial": "Mín. 600 dpi, 8 bits, P&B ou tons de cinza (TIFF ou PDF/A)",
    },
    {
        "codigo": "MICROFILME_MICROFICHA",
        "generoDocumento": "Microfilmes e microfichas",
        "tipoReproducao": "Tons de cinza / escala de cinza",
        "formatosAceitos": ["tif", "tiff", "pdf"],
        "exigeApenasTiff": False,
        "semCompressao": True,
        "dpiMinimo": 300,
        "bitsMinimo": 8,
        "bitsRecomendado": "8 bits (Tons de cinza)",
        "modoCorEsperado": ["cinza", "grayscale", "rgb"],
        "exigeMargemPreta": False,
        "recomendaCartaCinza": False,
        "especificacaoOficial": "300 dpi, 8 bits, modo tons de cinza (TIFF ou PDF/A s/ compressão)",
    },
    {
        "codigo": "GRAVURA_CARTAZ_DESENHO",
        "generoDocumento": "Gravuras, cartazes e desenhos (P&B e Cor)",
        "tipoReproducao": "Colorido",
        "formatosAceitos": ["tif", "tiff", "pdf"],
        "exigeApenasTiff": False,
        "semCompressao": True,
        "dpiMinimo": 300,
        "bitsMinimo": 24,
        "bitsRecomendado": "24 bits (8 bits/canal) RGB",
        "modoCorEsperado": ["rgb", "colorido"],
        "exigeMargemPreta": True,
        "recomendaCartaCinza": True,
        "especificacaoOficial": "300 dpi, 24 bits RGB, escala 1:1, margem preta 0,2 cm + carta de cinza/cores (TIFF ou PDF/A s/ compressão)",
    },
]

MAPA_PERFIS_QUADRO2 = {p["codigo"]: p for p in PERFIS_QUADRO2_FCJA}

# Os 11 critérios exatos do Quadro 5 (pág. 20) + 12ª coluna Observações gerais (Apêndice 1, pág. 39)
CRITERIOS_QUADRO5_CQ = [
    ("identificador", "Identificador do documento", "Verificar se o código identificador CODEARQ está correto."),
    ("tamanho_resolucao", "Tamanho / Resolução", "Verificar tamanho (bytes) e resolução (pixels/DPI) conforme Quadro 2."),
    ("formato_digital", "Formato digital", "Tipo de formato: TIFF, PDF/A, JPEG etc."),
    ("cor_variacao", "Cor / variação de cor", "Verificar modo de cor (Bitonal, Cinza, RGB) e fidelidade tonal."),
    ("integridade", "Integridade", "Ausência de recortes indevidos e presença da margem preta (~0,2 cm)."),
    ("rotacao_inversao", "Rotação / Inversão", "Verificar se há inversão ou rotação em relação ao original."),
    ("distorcoes_inclinacao", "Distorções / Inclinação", "Verificar se há imagem distorcida, côncava ou inclinada."),
    ("nitidez", "Perda ou excesso de nitidez", "Ausência de embaçamento ou dificuldade de leitura."),
    ("legibilidade", "Legibilidade", "Resolução óptica em DPI e profundidade de bits satisfatórias."),
    ("interferencias", "Interferências", "Ausência de dobras, sujidades, mãos ou corpos estranhos."),
    ("contraste_luminosidade", "Alto contraste / luminosidade", "Ausência de manchas de luz, reflexos ou sub/superexposição."),
]


def _extrair_bits_profundidade(profundidade_cor: str) -> int:
    m = re.search(r"(\d+)\s*bit", (profundidade_cor or "").lower())
    return int(m.group(1)) if m else 0


def _selecionar_perfil_quadro2(
    perfil_quadro2: str,
    categoria: str,
    suporte_fisico: str,
) -> Dict[str, Any]:
    if perfil_quadro2 and perfil_quadro2.upper() in MAPA_PERFIS_QUADRO2:
        return MAPA_PERFIS_QUADRO2[perfil_quadro2.upper()]

    texto = f"{categoria or ''} {suporte_fisico or ''}".lower()
    if "negativo" in texto or "diapositivo" in texto or "slide" in texto:
        return MAPA_PERFIS_QUADRO2["NEGATIVO_DIAPOSITIVO"]
    if "planta" in texto:
        return MAPA_PERFIS_QUADRO2["PLANTAS"]
    if "microfilm" in texto or "microficha" in texto:
        return MAPA_PERFIS_QUADRO2["MICROFILME_MICROFICHA"]
    if "cartogr" in texto or "mapa" in texto:
        return MAPA_PERFIS_QUADRO2["CARTOGRAFICO"]
    if "gravura" in texto or "cartaz" in texto or "desenho" in texto or "partitura" in texto:
        return MAPA_PERFIS_QUADRO2["GRAVURA_CARTAZ_DESENHO"]
    if "foto" in texto or "retrato" in texto or "iconogr" in texto:
        return MAPA_PERFIS_QUADRO2["FOTOGRAFIA_PB_COR"]
    if "manuscrito" in texto or "carta" in texto or "correspond" in texto:
        return MAPA_PERFIS_QUADRO2["MANUSCRITO_COM_COR"]
    return MAPA_PERFIS_QUADRO2["TEXTO_IMPRESSO_COR"]


def avaliar_conformidade_quadro2(
    ext: str,
    categoria: str,
    suporte_fisico: str,
    resolucao_dpi: int,
    compressao_matriz: str,
    modo_cor: str,
    perfil_quadro2: str = "",
    profundidade_cor: str = "",
) -> Dict[str, Any]:
    """
    Avalia automaticamente se um arquivo digitalizado cumpre todos os requisitos mínimos
    dos 11 perfis do Quadro 2 (págs. 15–16 das Diretrizes de Digitalização da FCJA).
    """
    ext_l = (ext or "").lower().lstrip(".")

    # Formatos nato-digitais de escritório não são matrizes de digitalização do Quadro 2
    if ext_l in ("xlsx", "xls", "csv", "docx", "doc"):
        return {
            "status": "NATO_DIGITAL",
            "codigoPerfilQuadro2": "NATO_DIGITAL",
            "dpiMinimoExigido": 0,
            "perfilQuadro2": "Documento Nato-Digital",
            "alertas": [],
            "recomendacoes": [],
        }

    perfil = _selecionar_perfil_quadro2(perfil_quadro2, categoria, suporte_fisico)
    dpi_min = int(perfil["dpiMinimo"])
    bits_min = int(perfil["bitsMinimo"])

    alertas: List[str] = []
    recomendacoes: List[str] = []
    dpi_atual = int(resolucao_dpi or 0)

    if dpi_atual == 0:
        alertas.append(f"DPI óptico não identificado no cabeçalho (mínimo exigido pelo Quadro 2: {dpi_min} DPI).")
    elif dpi_atual < dpi_min:
        alertas.append(
            f"Resolução {dpi_atual} DPI abaixo do mínimo de {dpi_min} DPI exigido pelo Quadro 2 ({perfil['generoDocumento']})."
        )

    if perfil["exigeApenasTiff"] and ext_l not in ("tif", "tiff"):
        alertas.append("Negativos e diapositivos exigem matriz exclusivamente em formato TIFF sem compressão (Quadro 2, pág. 16).")
    elif ext_l in ("jpg", "jpeg", "png", "webp"):
        alertas.append(
            f"Formato '.{ext_l}' é homologado para derivada de acesso, mas a Matriz de Preservação deve ser TIFF ou PDF/A sem compressão (Quadro 2)."
        )

    if perfil["semCompressao"] and "com perda" in (compressao_matriz or "").lower():
        alertas.append("Matriz TIFF com compressão com perda detectada (Quadro 2 exige matriz sem compressão).")

    # Verificação de Modo de Cor e Profundidade de Bits (quando detectados em imagem raster)
    modo_l = (modo_cor or "").lower()
    if modo_l and "pdf" not in modo_l:
        if not any(esp in modo_l for esp in perfil["modoCorEsperado"]):
            alertas.append(
                f"Modo de cor detectado ('{modo_cor}') diverge do padrão '{perfil['tipoReproducao']}' exigido pelo Quadro 2."
            )

    bits_atual = _extrair_bits_profundidade(profundidade_cor)
    if bits_atual > 0 and bits_atual < bits_min:
        alertas.append(
            f"Profundidade de cor ({bits_atual} bits) inferior ao mínimo de {bits_min} bits exigido pelo Quadro 2."
        )

    if perfil["exigeMargemPreta"]:
        recomendacoes.append("Conferir margem preta de 0,2 cm ao redor do documento e escala 1:1.")
    if perfil["recomendaCartaCinza"]:
        recomendacoes.append("Recomenda-se inclusão de carta de cinza/cores para ajuste de níveis (Quadro 2).")
    recomendacoes.append("Obs. 2 (Quadro 2): a Matriz Digital não deve receber tratamento de imagem nem interpolação.")

    status = "CONFORME" if len(alertas) == 0 else "ALERTA_TECNICO"
    return {
        "status": status,
        "codigoPerfilQuadro2": perfil["codigo"],
        "dpiMinimoExigido": dpi_min,
        "perfilQuadro2": f"{perfil['generoDocumento']} ({perfil['especificacaoOficial']})",
        "modoCorDetectado": modo_cor or "",
        "alertas": alertas,
        "recomendacoes": recomendacoes,
    }


def obter_checklist_padrao_documento(doc: DocumentoModel) -> Dict[str, str]:
    try:
        atual = json.loads(doc.checklist_cq_json or "{}")
        if not isinstance(atual, dict):
            atual = {}
    except Exception:
        atual = {}

    conf_q2 = (doc.conformidade_quadro2 or "") == "CONFORME"
    padrao: Dict[str, str] = {}
    for chave, _, _ in CRITERIOS_QUADRO5_CQ:
        if chave in atual:
            padrao[chave] = str(atual[chave])
        elif chave == "identificador":
            padrao[chave] = "CONFORME" if (doc.codearq_referencia or "").startswith("BR_PB_FCJA") else "PENDENTE"
        elif chave in ("tamanho_resolucao", "formato_digital", "legibilidade"):
            padrao[chave] = "CONFORME" if conf_q2 else "PENDENTE"
        else:
            padrao[chave] = "CONFORME"
    return padrao


def registrar_controle_qualidade_documento(
    db: Session,
    doc: DocumentoModel,
    status_cq: str,
    checklist: Dict[str, str],
    observacoes_cq: str,
    usuario_responsavel: str,
    ip_origem: str = "127.0.0.1",
    resolucao_cq: str = "",
) -> Dict[str, Any]:
    """
    Salva a inspeção do Quadro 5 (Controle de Qualidade da Imagem) de um representante digital,
    incluindo a documentação formal da resolução de problemas (Seção 6, pág. 20),
    e registra o evento normativo na Trilha de Auditoria.
    """
    st = (status_cq or "APROVADO_CQ").strip().upper()
    if st not in ("PENDENTE_CQ", "APROVADO_CQ", "REPROVADO_RECAPTURA"):
        st = "APROVADO_CQ"

    checklist_limpo: Dict[str, str] = {}
    for chave, _, _ in CRITERIOS_QUADRO5_CQ:
        val = str(checklist.get(chave) or "CONFORME").upper()
        checklist_limpo[chave] = val if val in ("CONFORME", "NAO_CONFORME", "PENDENTE") else "CONFORME"

    agora = datetime.now().strftime("%d/%m/%Y %H:%M:%S")
    doc.status_cq = st
    doc.responsavel_cq = usuario_responsavel
    doc.data_cq = agora
    doc.checklist_cq_json = json.dumps(checklist_limpo, ensure_ascii=False)
    doc.observacoes_cq = (observacoes_cq or "").strip()[:1000]
    if resolucao_cq is not None:
        doc.resolucao_cq = (resolucao_cq or "").strip()[:1000]

    registrar_evento(
        db=db,
        categoria_evento="PRESERVACAO",
        tipo_evento="CONTROLE_QUALIDADE_DIGITALIH",
        documento_id=str(doc.id),
        numero_protocolo=doc.numero_protocolo or "",
        usuario_responsavel=usuario_responsavel,
        ip_origem=ip_origem,
        hash_evidencia=doc.hash_sha256 or "",
        detalhes=(
            f"Controle de Qualidade (Quadro 5 FCJA) registrado para '{doc.nome}' "
            f"com parecer '{st}'. Observações: {doc.observacoes_cq or 'Sem ressalvas'}."
            + (f" Resolução registrada: {doc.resolucao_cq}" if doc.resolucao_cq else "")
        ),
    )
    db.commit()
    return {
        "documentoId": doc.id,
        "statusCq": doc.status_cq,
        "responsavelCq": doc.responsavel_cq,
        "dataCq": doc.data_cq,
        "checklistCq": checklist_limpo,
        "observacoesCq": doc.observacoes_cq,
        "resolucaoCq": doc.resolucao_cq or "",
    }


def registrar_controle_qualidade_lote(
    db: Session,
    documento_ids: List[str],
    status_cq: str,
    observacoes_cq: str,
    resolucao_cq: str,
    usuario_responsavel: str,
    ip_origem: str = "127.0.0.1",
) -> Dict[str, Any]:
    """
    Executa Controle de Qualidade em lote ou sobre amostra selecionada (Seção 6, pág. 20).
    """
    if not documento_ids:
        raise ValueError("Selecione ao menos um documento para o Controle de Qualidade em lote.")

    st = (status_cq or "APROVADO_CQ").strip().upper()
    if st not in ("PENDENTE_CQ", "APROVADO_CQ", "REPROVADO_RECAPTURA"):
        st = "APROVADO_CQ"

    agora = datetime.now().strftime("%d/%m/%Y %H:%M:%S")
    docs = (
        db.query(DocumentoModel)
        .filter(DocumentoModel.id.in_([str(i) for i in documento_ids]))
        .all()
    )
    atualizados = 0
    for doc in docs:
        ck = obter_checklist_padrao_documento(doc)
        if st == "APROVADO_CQ":
            for k in ck:
                if ck[k] == "PENDENTE":
                    ck[k] = "CONFORME"
        doc.status_cq = st
        doc.responsavel_cq = usuario_responsavel
        doc.data_cq = agora
        doc.checklist_cq_json = json.dumps(ck, ensure_ascii=False)
        if observacoes_cq:
            doc.observacoes_cq = observacoes_cq.strip()[:1000]
        if resolucao_cq:
            doc.resolucao_cq = resolucao_cq.strip()[:1000]
        atualizados += 1

    registrar_evento(
        db=db,
        categoria_evento="PRESERVACAO",
        tipo_evento="CONTROLE_QUALIDADE_LOTE",
        usuario_responsavel=usuario_responsavel,
        ip_origem=ip_origem,
        detalhes=(
            f"Controle de Qualidade em lote/amostra (Quadro 5 FCJA) aplicado a {atualizados} documento(s) "
            f"com parecer '{st}'. Observações: {observacoes_cq or 'Aprovação em lote'}."
        ),
    )
    db.commit()
    return {
        "sucesso": True,
        "totalAtualizados": atualizados,
        "statusCq": st,
        "responsavelCq": usuario_responsavel,
        "dataCq": agora,
    }


def obter_estatisticas_controle_qualidade(db: Session) -> Dict[str, Any]:
    """
    Consolida métricas de Controle de Qualidade e ranking de não conformidades nos 11 critérios
    do Quadro 5 para subsidiar a melhoria contínua do processo (Seção 6, pág. 20).
    """
    docs = db.query(DocumentoModel).all()
    totais = {
        "totalAcervo": len(docs),
        "pendentes": 0,
        "aprovados": 0,
        "reprovadosRecaptura": 0,
        "conformesQuadro2": 0,
        "alertaQuadro2": 0,
        "natoDigitais": 0,
    }
    falhas_por_criterio = {ch: 0 for ch, _, _ in CRITERIOS_QUADRO5_CQ}
    rotulo_criterio = {ch: tit for ch, tit, _ in CRITERIOS_QUADRO5_CQ}

    for d in docs:
        st = (d.status_cq or "PENDENTE_CQ").upper()
        if st == "APROVADO_CQ":
            totais["aprovados"] += 1
        elif st == "REPROVADO_RECAPTURA":
            totais["reprovadosRecaptura"] += 1
        else:
            totais["pendentes"] += 1

        q2 = (d.conformidade_quadro2 or "").upper()
        if q2 == "CONFORME":
            totais["conformesQuadro2"] += 1
        elif q2 == "ALERTA_TECNICO":
            totais["alertaQuadro2"] += 1
        elif q2 == "NATO_DIGITAL":
            totais["natoDigitais"] += 1

        try:
            ck = json.loads(d.checklist_cq_json or "{}")
            if isinstance(ck, dict):
                for ch, val in ck.items():
                    if str(val).upper() == "NAO_CONFORME" and ch in falhas_por_criterio:
                        falhas_por_criterio[ch] += 1
        except Exception:
            pass

    ranking_erros = sorted(
        [
            {"chave": ch, "titulo": rotulo_criterio[ch], "ocorrencias": qtd}
            for ch, qtd in falhas_por_criterio.items()
        ],
        key=lambda x: x["ocorrencias"],
        reverse=True,
    )

    taxa_aprovacao = (
        round((totais["aprovados"] / max(1, totais["aprovados"] + totais["reprovadosRecaptura"])) * 100, 1)
        if (totais["aprovados"] + totais["reprovadosRecaptura"]) > 0
        else 0.0
    )

    return {
        "totais": totais,
        "taxaAprovacaoPercentual": taxa_aprovacao,
        "rankingFalhasQuadro5": ranking_erros,
    }


def _gerar_xlsx_ooxml_multiabas(
    abas: List[Tuple[str, List[str], List[List[str]]]]
) -> bytes:
    """
    Gerador OOXML (.xlsx) nativo multiabas sem dependências externas,
    produzindo planilha Excel 100% compatível com Microsoft Excel e LibreOffice Calc.
    """
    def col_letra(idx: int) -> str:
        res = ""
        n = idx + 1
        while n > 0:
            n, rem = divmod(n - 1, 26)
            res = chr(65 + rem) + res
        return res

    sheets_xml_map: Dict[str, str] = {}
    sheets_entries: List[str] = []
    rels_entries: List[str] = []
    overrides_entries: List[str] = []

    for idx_aba, (nome_aba, cabecalhos, linhas) in enumerate(abas, start=1):
        nome_limpo = re.sub(r"[:\\/?*\[\]]", "-", nome_aba)[:31]
        todas = [cabecalhos] + linhas
        rows_xml: List[str] = []
        for r_idx, row in enumerate(todas, start=1):
            cells_xml: List[str] = []
            estilo = ' s="1"' if r_idx == 1 else ""
            for c_idx, val in enumerate(row):
                ref = f"{col_letra(c_idx)}{r_idx}"
                txt = escape(str(val or ""))
                cells_xml.append(
                    f'<c r="{ref}" t="inlineStr"{estilo}><is><t xml:space="preserve">{txt}</t></is></c>'
                )
            rows_xml.append(f'<row r="{r_idx}">{"".join(cells_xml)}</row>')

        sheet_xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            f'<sheetData>{"".join(rows_xml)}</sheetData>'
            "</worksheet>"
        )
        sheet_path = f"xl/worksheets/sheet{idx_aba}.xml"
        sheets_xml_map[sheet_path] = sheet_xml
        sheets_entries.append(
            f'<sheet name="{escape(nome_limpo)}" sheetId="{idx_aba}" r:id="rId{idx_aba}"/>'
        )
        rels_entries.append(
            f'<Relationship Id="rId{idx_aba}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{idx_aba}.xml"/>'
        )
        overrides_entries.append(
            f'<Override PartName="/{sheet_path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        )

    styles_rid = len(abas) + 1
    rels_entries.append(
        f'<Relationship Id="rId{styles_rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    )

    styles_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<fonts count="2"><font><sz val="10"/><name val="Calibri"/></font>'
        '<font><b/><sz val="10"/><name val="Calibri"/></font></fonts>'
        '<fills count="3"><fill><patternFill patternType="none"/></fill>'
        '<fill><patternFill patternType="gray125"/></fill>'
        '<fill><patternFill patternType="solid"><fgColor rgb="FFD9E1F2"/></patternFill></fill></fills>'
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        '<cellXfs count="2">'
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
        "</cellXfs></styleSheet>"
    )
    wb_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f'<sheets>{"".join(sheets_entries)}</sheets>'
        "</workbook>"
    )
    rels_root = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )
    rels_wb = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        f'{"".join(rels_entries)}'
        "</Relationships>"
    )
    ctypes = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        f'{"".join(overrides_entries)}'
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        "</Types>"
    )

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", ctypes)
        zf.writestr("_rels/.rels", rels_root)
        zf.writestr("xl/workbook.xml", wb_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", rels_wb)
        zf.writestr("xl/styles.xml", styles_xml)
        for path_sheet, content_sheet in sheets_xml_map.items():
            zf.writestr(path_sheet, content_sheet)
    return buf.getvalue()


def exportar_planilha_apendice1_cq_xlsx(
    documentos: List[DocumentoModel],
) -> bytes:
    """
    Gera a Planilha Oficial de Controle de Qualidade — APÊNDICE 1 (pág. 39 das Diretrizes FCJA)
    com 2 abas normativas:
      - Aba 1: Apêndice 1 — Check List de Controle de Qualidade (12 colunas exatas da pág. 39);
      - Aba 2: Quadro 3 — Listagem de Metadados Técnicos do Processo de Digitalização (18 colunas, págs. 16–18 e 20).
    """
    cabecalhos_ap1 = [
        "Identificador do documento",
        "Tamanho/Resolução",
        "Formato digital",
        "Cor/variação de cor",
        "Integridade",
        "Rotação/Inversão",
        "Distorções / inclinação",
        "Perda ou excesso de nitidez",
        "Legibilidade",
        "Interferências",
        "Alto contraste/luminosidade",
        "Observações gerais",
    ]

    cabecalhos_q3 = [
        "Identificador do documento (CODEARQ)",
        "Dimensão física do original",
        "Data da captura",
        "Responsável pela captura",
        "Data de modificação (derivada)",
        "Responsável pela modificação (derivada)",
        "Sistema de iluminação",
        "Formato do arquivo",
        "Dimensão em pixel (L x A)",
        "Profundidade de cor",
        "Modo de Cores",
        "Resolução linear (DPI)",
        "Tamanho do arquivo (bytes / bits)",
        "Perfil de Cor (ICC)",
        "Software de captura",
        "Software de processamento de imagem (derivada)",
        "Sistema operacional",
        "Hash (checksum SHA-256)",
    ]

    mapa_simbolo = {
        "CONFORME": "OK (Conforme)",
        "NAO_CONFORME": "Não Conforme",
        "PENDENTE": "Pendente",
    }

    linhas_ap1: List[List[str]] = []
    linhas_q3: List[List[str]] = []

    for d in documentos:
        ck = obter_checklist_padrao_documento(d)
        ident = d.codearq_referencia or d.numero_protocolo or d.nome or d.id
        tam_bytes = int(d.tamanho or 0)
        tam_kb = f"{round(tam_bytes / 1024.0, 1)} KB"
        dpi_txt = f"{d.resolucao_dpi} DPI" if (d.resolucao_dpi or 0) > 0 else "S/DPI"
        dim_txt = d.dimensoes_fisicas or f"{tam_kb} / {dpi_txt}"
        cor_txt = f"{d.modo_cor or 'N/A'} ({mapa_simbolo.get(ck['cor_variacao'], 'OK')})"
        obs_parts = []
        if d.status_cq:
            obs_parts.append(f"Status: {d.status_cq}")
        if d.responsavel_cq:
            obs_parts.append(f"Resp. CQ: {d.responsavel_cq}")
        if d.observacoes_cq:
            obs_parts.append(d.observacoes_cq)
        if getattr(d, "resolucao_cq", ""):
            obs_parts.append(f"Resolução: {d.resolucao_cq}")

        linhas_ap1.append(
            [
                f"{ident} ({d.nome})",
                f"{tam_kb} | {dim_txt}",
                (d.ext or "").upper(),
                cor_txt,
                mapa_simbolo.get(ck["integridade"], "OK"),
                mapa_simbolo.get(ck["rotacao_inversao"], "OK"),
                mapa_simbolo.get(ck["distorcoes_inclinacao"], "OK"),
                mapa_simbolo.get(ck["nitidez"], "OK"),
                f"{dpi_txt} {d.profundidade_cor or ''} ({mapa_simbolo.get(ck['legibilidade'], 'OK')})".strip(),
                mapa_simbolo.get(ck["interferencias"], "OK"),
                mapa_simbolo.get(ck["contraste_luminosidade"], "OK"),
                " | ".join(obs_parts) or "Sem ressalvas",
            ]
        )

        dim_px = f"{d.largura_px} x {d.altura_px} px" if (d.largura_px or 0) > 0 else "—"
        linhas_q3.append(
            [
                f"{ident} ({d.nome})",
                d.dimensoes_fisicas or "Não informado",
                f"{d.upload or ''} {d.hora or ''}".strip(),
                d.usuario_captura or "sistema",
                getattr(d, "data_modificacao_derivada", "") or "N/A (Matriz intacta)",
                getattr(d, "responsavel_modificacao_derivada", "") or "N/A",
                d.sistema_iluminacao or "Iluminação Planetária LED Controlada (Digitalih)",
                f"{(d.ext or '').upper()} ({d.formato_mime or ''})".strip(),
                dim_px,
                d.profundidade_cor or "—",
                d.modo_cor or "—",
                dpi_txt,
                f"{tam_bytes} bytes ({tam_bytes * 8} bits)",
                d.perfil_cor_icc or "N/A (Apenas derivadas)",
                d.software_captura or "Estação Web SIGAD FCJA",
                getattr(d, "software_processamento_imagem", "") or "N/A (Matriz sem tratamento)",
                d.sistema_operacional_captura or "—",
                d.hash_sha256 or "",
            ]
        )

    return _gerar_xlsx_ooxml_multiabas(
        [
            ("Apendice 1 - Controle Qualidade", cabecalhos_ap1, linhas_ap1),
            ("Quadro 3 - Metadados Tecnicos", cabecalhos_q3, linhas_q3),
        ]
    )

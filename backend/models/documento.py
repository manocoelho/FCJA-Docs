from sqlalchemy import Column, Integer, String
from database import Base


class DocumentoModel(Base):
    """
    Entidade Documento Arquivístico (e-ARQ Brasil v2 - Parte II).
    Preserva total retrocompatibilidade com a tabela 'documentos' original
    e adiciona os metadados obrigatórios de captura, contexto, acesso, fixidade,
    temporalidade (TTD) e vínculo orgânico com Dossiê/Processo.
    """

    __tablename__ = "documentos"

    id = Column(String(50), primary_key=True, index=True)
    numero_protocolo = Column(String(80), index=True, default="")

    # Relação Orgânica — Vínculo com Unidade de Arquivamento (Dossiê / Processo) e Volume (Cap. 5.4)
    dossie_id = Column(String(50), index=True, default="")
    codigo_dossie = Column(String(80), default="")
    numero_volume = Column(Integer, default=1)

    # Classificação e Contexto Organizacional
    tipo_atividade = Column(String(50), default="Atividade-Meio")
    codigo_classificacao = Column(String(50), default="")
    descricao_codigo = Column(String(255), default="")
    categoria = Column(String(100))
    ano = Column(Integer)
    nucleo = Column(String(255))
    sigla = Column(String(100), default="")

    # Metadados Intelectuais e de Contexto (e-ARQ Brasil v2 - Seção 1 / NOBRADE 3.3.1)
    nome = Column(String(255))
    descricao = Column(String(2000), default="")
    autor = Column(String(255), default="Fundação Casa de José Américo (FCJA)")
    redator = Column(String(255), default="")
    originador = Column(String(255), default="")
    destinatario = Column(String(255), default="")
    genero = Column(String(100), default="Textual")
    status_documento = Column(String(50), default="ORIGINAL")  # MINUTA | ORIGINAL | COPIA
    meio = Column(String(50), default="DIGITAL")  # DIGITAL | NAO_DIGITAL | HIBRIDO
    fase_arquivistica = Column(String(50), default="CORRENTE")  # CORRENTE | INTERMEDIARIA | PERMANENTE

    # Temporalidade e Destinação (TTD - Fase 3)
    prazo_corrente_anos = Column(Integer, default=2)
    prazo_intermediaria_anos = Column(Integer, default=3)
    ano_destinacao_final = Column(Integer, default=2031)
    destinacao_prevista = Column(String(40), default="GUARDA_PERMANENTE")  # GUARDA_PERMANENTE | ELIMINACAO

    # Controle de Acesso e Sigilo (e-ARQ Brasil v2 - Cap. 7 / LAI & LGPD)
    nivel_acesso = Column(String(50), default="OSTENSIVO")  # OSTENSIVO | RESTRITO_LGPD | SIGILOSO_LAI
    hipotese_legal = Column(String(255), default="")
    previsao_desclassificacao = Column(String(40), default="")  # Metadado 1.31 e-ARQ Brasil v2 (Data/Evento de desclassificação)

    # Metadados de Captura e Componente Digital Principal (PREMIS / e-ARQ Seção 3)
    ext = Column(String(20))
    formato_mime = Column(String(120), default="")
    upload = Column(String(20))
    hora = Column(String(20))
    url = Column(String(500))
    tamanho = Column(Integer, default=0)
    hash_sha256 = Column(String(64), index=True, default="")
    fixidade_verificada = Column(Integer, default=1)  # 1 = Íntegro, 0 = Divergente/Ausente
    ultima_verificacao_fixidade = Column(String(30), default="")
    usuario_captura = Column(String(100), default="sistema")

    # Documentos Não Digitais / Híbridos e Relações Cruzadas (e-ARQ Brasil v2 - Seções 1.29, 2.4 e 5.5)
    localizacao_fisica = Column(String(500), default="")  # earq.documento.localizacao (Estante, Prateleira, Caixa)
    suporte_fisico = Column(String(120), default="")  # Papel, Fotografia Física, Partitura, Microfilme...
    quantidade_itens_fisicos = Column(String(80), default="")  # Ex.: 42 fls., 1 caderno
    status_guarda_fisica = Column(String(60), default="DISPONIVEL_ACERVO")  # DISPONIVEL_ACERVO | EMPRESTADO_CONSULTA | EM_RESTAURACAO
    detalhe_movimentacao_fisica = Column(String(500), default="")
    relacoes_json = Column(String(4000), default="[]")  # Metadado 1.29 (dc.relation — referências cruzadas)

    # Prioridade 3 (e-ARQ Brasil v2): Controle de Versões (2.1.16/6.2), Assinatura Eletrônica (7.8) e Cópia Truncada LGPD (7.12.5)
    versao_atual = Column(String(20), default="1.0")
    historico_versoes_json = Column(String(4000), default="[]")
    assinaturas_json = Column(String(4000), default="[]")
    eh_copia_truncada = Column(Integer, default=0)  # 1 = Cópia Truncada / Tarjada (LGPD)
    documento_original_id = Column(String(50), default="")
    motivo_tarjamento = Column(String(500), default="")

    # Interoperabilidade OAIS / RDC-Arq — Pacote SIP e AIP no Archivematica (Fase 4)
    pacote_sip_id = Column(String(80), index=True, default="")
    aip_uuid_archivematica = Column(String(100), default="")

    # Metrologia Óptica e Origem de Digitalização (OmniScan 12, BookTEK 5, CZUR)
    origem_captura = Column(String(60), default="UPLOAD_WEB")
    resolucao_dpi = Column(Integer, default=0)
    largura_px = Column(Integer, default=0)
    altura_px = Column(Integer, default=0)
    largura_cm = Column(String(20), default="")
    altura_cm = Column(String(20), default="")
    dimensoes_fisicas = Column(String(160), default="")

    # Quadro de Arranjo Multinível NOBRADE & Unidades de Informação FCJA (Arquivo, Biblioteca, Museu)
    unidade_informacao = Column(String(40), default="ARQUIVO")
    arranjo_no_id = Column(String(50), index=True, default="")
    codearq_referencia = Column(String(255), default="")
    caminho_arranjo = Column(String(800), default="")
    nivel_descricao = Column(String(40), default="Item")

    # Metadados Descritivos NOBRADE (Quadro 4) e Preparo Digitalih (Quadro 1)
    data_documento_original = Column(String(80), default="")  # Ex.: 1930, [1900?], ca. 1934, 1921-1926
    local_digitalizacao = Column(String(255), default="Laboratório Digitalih / GONGD / GEDA — FCJA")
    pontos_acesso = Column(String(500), default="")  # 3 a 5 palavras-chave (Quadro 4)
    estado_conservacao = Column(String(160), default="Bom")
    direitos_autorais = Column(String(255), default="Custódia FCJA — Lei nº 9.610/1998")
    setor_origem = Column(String(160), default="")
    higienizado_desmetalizado = Column(Integer, default=1)

    # Metadados Técnicos Completos da Matriz/Derivada (Quadro 3 das Diretrizes FCJA)
    perfil_quadro2 = Column(String(80), default="")
    profundidade_cor = Column(String(60), default="")
    modo_cor = Column(String(60), default="")
    compressao_matriz = Column(String(80), default="")
    perfil_cor_icc = Column(String(120), default="")
    software_captura = Column(String(160), default="")
    sistema_operacional_captura = Column(String(100), default="")
    sistema_iluminacao = Column(String(160), default="Iluminação Planetária LED Controlada (Digitalih)")
    data_modificacao_derivada = Column(String(35), default="")
    responsavel_modificacao_derivada = Column(String(120), default="")
    software_processamento_imagem = Column(String(160), default="")

    # Complementos Descritivos NOBRADE (Quadro 4 — Observação e Acesso Físico)
    acesso_fisico_permitido = Column(String(80), default="LIVRE_COM_SUPERVISAO")
    observacao_descritiva = Column(String(1000), default="")

    # Controle de Qualidade da Imagem (Quadro 2, Quadro 5 e Planilha Apêndice 1)
    status_cq = Column(String(40), default="PENDENTE_CQ")  # PENDENTE_CQ | APROVADO_CQ | REPROVADO_RECAPTURA
    responsavel_cq = Column(String(100), default="")
    data_cq = Column(String(35), default="")
    conformidade_quadro2 = Column(String(40), default="")
    checklist_cq_json = Column(String(4000), default="{}")
    observacoes_cq = Column(String(1000), default="")
    resolucao_cq = Column(String(1000), default="")

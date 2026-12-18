from sqlalchemy import Column, Integer, String
from database import Base


class OrdemDigitalizacaoModel(Base):
    """
    Ordem / Formulário de Solicitação de Digitalização no Laboratório Digitalih (SRP).
    Implementa integralmente o Quadro 1 (Atividades Previstas no Processo de Digitalização)
    e a Figura 1 (Fluxograma das Atividades de Digitalização) das Diretrizes FCJA (págs. 11–14):
      - Recebimento, acomodação e critérios de priorização;
      - Triagem obrigatória (Organização prévia + Higienização/Desmetalização) com devolução ao setor se NÃO;
      - Preparo físico, escolha do escâner, checklist de EPIs e verificação do maquinário;
      - Digitalização, Controle de Qualidade, Captura no SIGAD e Devolução conferida dos originais.
    """

    __tablename__ = "ordens_digitalizacao_digitalih"

    id = Column(String(50), primary_key=True, index=True)
    codigo_ordem = Column(String(40), index=True, unique=True)
    titulo_conjunto = Column(String(255), nullable=False)
    setor_origem = Column(String(160), default="")
    solicitante = Column(String(120), default="")
    unidade_informacao = Column(String(40), default="ARQUIVO")
    arranjo_no_id = Column(String(50), default="")
    codearq_referencia = Column(String(255), default="")
    quantidade_itens = Column(String(80), default="")
    suporte_predominante = Column(String(120), default="Papel / Documentos Avulsos")

    # Critérios de Priorização (Seção 2.2, pág. 11)
    prioridade = Column(String(30), default="NORMAL")  # URGENTE | ALTA | NORMAL | PROGRAMADA
    criterio_priorizacao = Column(String(255), default="Demanda de acesso e valor informacional")

    # Recebimento e Acomodação no Digitalih (Quadro 1)
    local_acomodacao = Column(String(200), default="Estante de Entrada — Digitalih (Ordem de chegada)")
    recebido_por = Column(String(120), default="")
    data_recebimento = Column(String(35), default="")

    # Triagem Obrigatória (Losango de Decisão da Figura 1)
    possui_organizacao_previa = Column(Integer, default=1)
    higienizado_desmetalizado = Column(Integer, default=1)
    motivo_devolucao_triagem = Column(String(500), default="")

    # Preparo, Escolha do Escâner, EPIs e Maquinário (Quadro 1)
    integridade_original_verificada = Column(Integer, default=0)
    scanner_selecionado = Column(String(120), default="Zeutschel OmniScan 12 (Planetário)")
    perfil_quadro2_planejado = Column(String(80), default="TEXTO_IMPRESSO_COR")
    epis_verificados = Column(Integer, default=0)
    maquinario_verificado = Column(Integer, default=0)
    aplicar_ocr_derivadas = Column(Integer, default=1)

    # Etapa do Fluxograma (Figura 1)
    # RECEBIDO_DIGITALIH | DEVOLVIDO_SETOR_ORIGEM | EM_PREPARACAO | EM_DIGITALIZACAO
    # EM_CONTROLE_QUALIDADE | CAPTURADO_SIGAD | DEVOLVIDO_ORIGINAIS
    status_etapa = Column(String(50), index=True, default="RECEBIDO_DIGITALIH")

    # Devolução dos Documentos Originais (Quadro 1 — última etapa)
    integridade_devolucao_conferida = Column(Integer, default=0)
    devolvido_por = Column(String(120), default="")
    recebido_devolucao_por = Column(String(120), default="")
    data_devolucao = Column(String(35), default="")

    observacoes = Column(String(1000), default="")
    historico_etapas_json = Column(String(4000), default="[]")
    criado_em = Column(String(35), default="")
    atualizado_em = Column(String(35), default="")

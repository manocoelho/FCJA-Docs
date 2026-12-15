from sqlalchemy import Column, Integer, String, Text
from database import Base


class NoQuadroArranjoModel(Base):
    """
    Nó hierárquico do Plano de Classificação Documental / Quadro de Arranjo Multinível (NOBRADE)
    da Fundação Casa de José Américo (FCJA).
    Representa as 3 Unidades de Informação da FCJA (Arquivo, Biblioteca e Museu) e os níveis:
      Fundo -> Grupo -> Subgrupo -> Série -> Subsérie
    com composição automática do CODEARQ (ex.: BR_PB_FCJA_AG_AJAA_GPVP_SBGP_SRCORR),
    atendendo às páginas 17-28 e Apêndice 1 (pág. 36) dos documentos normativos da FCJA.
    """

    __tablename__ = "quadro_arranjo_fcja"

    id = Column(String(50), primary_key=True, index=True)
    parent_id = Column(String(50), index=True, default="")  # Vazio ("") quando for nível raiz (Fundo)

    # Unidade de Informação da FCJA: ARQUIVO | BIBLIOTECA | MUSEU
    unidade_informacao = Column(String(40), index=True, default="ARQUIVO")
    # Sigla da Unidade/Setor custodiador no CODEARQ (ex.: AG = Arquivo dos Governadores, MDPB, BIB, MUS)
    sigla_setor = Column(String(30), default="AG")

    # Nível de descrição NOBRADE: Fundo | Grupo | Subgrupo | Série | Subsérie
    nivel_descricao = Column(String(40), index=True, nullable=False, default="Fundo")
    # Sigla controlada do nível (Apêndice 1: alfanumérica sem espaços/acentos, ex.: AJAA, GPVP, SBGP, SRCORR)
    sigla_nivel = Column(String(40), nullable=False)
    titulo = Column(String(255), nullable=False)

    # Código CODEARQ acumulado até este nível (ex.: BR_PB_FCJA_AG_AJAA_GPVP_SRCORR)
    codearq_completo = Column(String(255), unique=True, index=True, nullable=False)
    # Trilha legível (ex.: Arquivo José Américo de Almeida > Vida Privada > Correspondências)
    caminho_hierarquico = Column(String(800), default="")

    # Metadados descritivos herdados do nível (NOBRADE / Quadro 4)
    datas_extremas = Column(String(80), default="")
    ambito_conteudo = Column(Text, default="")
    historia_arquivistica = Column(Text, default="")
    sistema_arranjo = Column(String(255), default="Cronológico / Temático")
    condicoes_acesso = Column(String(80), default="OSTENSIVO")

    # Contador sequencial sugerido para nomeação de itens com zeros à esquerda (0001, 0002...)
    proximo_sequencial_item = Column(Integer, default=1)
    ordem = Column(Integer, default=1)
    ativo = Column(Integer, default=1)
    criado_em = Column(String(30), default="")
    criado_por = Column(String(100), default="sistema")

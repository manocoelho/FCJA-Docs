from sqlalchemy import Column, Integer, String, Text
from database import Base


class PacoteSipModel(Base):
    """
    Pacote de Submissão de Informação (SIP - ISO 14721 OAIS / Resolução CONARQ nº 51/2023).
    Registra cada pacote Standard Transfer + BagIt (RFC 8493) gerado pelo SIGAD FCJA com
    objects/, metadata/metadata.csv (Dublin Core + qualificadores + campos FCJA),
    metadata/rights.csv (PREMIS Rights 18 colunas), metadata/premis.xml (PREMIS v3 XML)
    e metadata/mets_earq_manifest.xml para recolhimento ao Archivematica 1.18.0 (RDC-Arq).
    """

    __tablename__ = "pacotes_sip_archivematica"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    codigo_sip = Column(String(80), unique=True, index=True, nullable=False)
    titulo = Column(String(255), nullable=False)

    # Vínculo opcional com Dossiê / Processo (Unidade de Arquivamento)
    dossie_id = Column(String(50), default="")
    codigo_dossie = Column(String(80), default="")
    nucleo = Column(String(255), default="")

    # Alinhamento às Págs. 20-23 dos Requisitos do Archivematica da FCJA (Figuras 7, 8 e 10)
    arranjo_no_id = Column(String(50), default="")
    codearq_nivel = Column(String(255), default="")
    nome_transferencia = Column(String(255), default="")  # 2º campo Fig. 8: Nome do nível do Plano de Classificação
    registro_entrada_accession = Column(String(120), default="")  # 3º campo Fig. 8: Registro de entrada número
    modo_normalizacao = Column(String(60), default="PRESERVACAO_E_ACESSO")  # Fig. 10: PRESERVACAO_E_ACESSO | SOMENTE_PRESERVACAO | SOMENTE_ACESSO

    # Status no Pipeline OAIS (SIGAD -> Archivematica -> Storage Service AIP)
    # EMPACOTADO_LOCAL | ENVIADO_ARCHIVEMATICA | EM_PROCESSAMENTO_AIP | ARMAZENADO_AIP | ERRO_TRANSMISSAO
    status_sip = Column(String(50), index=True, default="EMPACOTADO_LOCAL")
    transfer_uuid = Column(String(100), index=True, default="")
    sip_uuid = Column(String(100), index=True, default="")
    aip_uuid = Column(String(100), index=True, default="")

    # Rastreamento detalhado das Etapas 3, 5, 6 e 7 (Transfer -> Ingest -> Storage Service)
    rights_validado = Column(Integer, default=1)
    status_transfer = Column(String(50), default="PENDENTE")
    status_ingest = Column(String(50), default="AGUARDANDO")
    status_storage = Column(String(50), default="AGUARDANDO")
    microservice_atual = Column(String(255), default="")
    caminho_aip_storage = Column(String(500), default="")

    # Métricas e Integridade do Pacote (.zip e pasta Standard Transfer)
    quantidade_documentos = Column(Integer, default=0)
    tamanho_total_bytes = Column(Integer, default=0)
    hash_manifesto_sha256 = Column(String(64), default="")
    caminho_zip = Column(String(500), default="")
    documentos_json = Column(Text, default="[]")
    dip_gerado = Column(Integer, default=0)
    caminho_dip_zip = Column(String(500), default="")

    # Metadados de Transmissão e Integração REST API
    modo_transmissao = Column(String(50), default="API_REST_V2")
    url_archivematica = Column(String(255), default="")
    mensagem_status = Column(Text, default="")
    usuario_responsavel = Column(String(100), default="arquivista")
    criado_em = Column(String(35), default="")
    atualizado_em = Column(String(35), default="")


class ConfigArchivematicaModel(Base):
    """
    Configuração do Conector de Interoperabilidade SIGAD FCJA -> Archivematica 1.18.0,
    Storage Service (:8000) & AtoM.
    Mantém os parâmetros de conexão REST API v2beta ({AM}), Storage Service API v2 ({SS}),
    Location UUID de Transfer Source (purpose=TS) e diretório compartilhado.
    """

    __tablename__ = "config_archivematica"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    # 1. Archivematica Dashboard ({AM} — porta 80)
    url_archivematica = Column(String(255), default="http://192.168.1.132")
    usuario_archivematica = Column(String(100), default="fcja_sigad")
    api_key_archivematica = Column(String(255), default="")

    # 2. Archivematica Storage Service ({SS} — porta 8000)
    url_storage_service = Column(String(255), default="http://192.168.1.132:8000")
    usuario_storage_service = Column(String(100), default="fcja_sigad")
    api_key_storage_service = Column(String(255), default="")

    # 3. Localização de Transfer Source (Etapa 1: GET {SS}/api/v2/location/?purpose=TS)
    location_uuid_transfer = Column(String(100), default="")
    caminho_relativo_transfer = Column(String(255), default="/")
    diretorio_compartilhado = Column(
        String(500),
        default="/var/archivematica/sharedDirectory/watchedDirectories/activeTransfers/standardTransfer",
    )

    # 4. Parâmetros de Processamento e Difusão (AtoM)
    processing_config = Column(String(100), default="automated")
    auto_approve = Column(Integer, default=1)
    url_atom = Column(String(255), default="http://192.168.1.110")

    # 5. Pós-Processamento de Pacotes DIP (Marca d'Água FCJA & Escala Digital) e Calibração das Digitalizadoras
    dip_marca_dagua_ativa = Column(Integer, default=1)
    dip_marca_dagua_texto = Column(
        String(255), default="ACERVO FUNDAÇÃO CASA DE JOSÉ AMÉRICO (FCJA)"
    )
    dip_marca_dagua_posicao = Column(String(40), default="DIAGONAL_CENTRAL")
    dip_marca_dagua_opacidade = Column(Integer, default=22)
    dip_regua_escala_ativa = Column(Integer, default=1)
    url_scanner_booktek5 = Column(String(255), default="http://192.168.1.50")
    fator_calibracao_omniscan = Column(String(20), default="1.000")
    fator_calibracao_booktek5 = Column(String(20), default="1.000")
    fator_calibracao_czur = Column(String(20), default="1.000")

    atualizado_por = Column(String(100), default="sistema")
    atualizado_em = Column(String(35), default="")

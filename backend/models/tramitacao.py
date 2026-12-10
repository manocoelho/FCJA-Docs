from sqlalchemy import Column, String, Text
from database import Base


class TramitacaoModel(Base):
    """
    Entidade Tramitação / Fluxo de Trabalho Interno (e-ARQ Brasil v2 - Capítulo 6,
    Requisitos 6.1.1 a 6.1.22 e Eventos EPROC9 — Envio / EPROC10 — Recebimento).
    """

    __tablename__ = "tramitacoes"

    id = Column(String(50), primary_key=True, index=True)
    entidade_tipo = Column(String(20), default="DOCUMENTO", index=True)  # DOCUMENTO | DOSSIE
    entidade_id = Column(String(50), index=True, nullable=False)
    numero_protocolo = Column(String(80), index=True, default="")
    titulo_entidade = Column(String(255), default="")

    remetente_login = Column(String(100), index=True, default="")
    remetente_nome = Column(String(150), default="")
    destinatario_login = Column(String(100), index=True, default="")
    destinatario_nome = Column(String(150), default="")
    nucleo_destino = Column(String(255), default="")

    despacho = Column(Text, default="")
    prioridade = Column(String(20), default="NORMAL")  # NORMAL | URGENTE
    status_tramitacao = Column(String(30), default="EM_TRANSITO", index=True)  # EM_TRANSITO | RECEBIDO | CONCLUIDO

    data_envio = Column(String(20), default="")
    hora_envio = Column(String(20), default="")
    timestamp_envio_iso = Column(String(40), index=True, default="")

    data_recebimento = Column(String(20), default="")
    hora_recebimento = Column(String(20), default="")
    despacho_recebimento = Column(Text, default="")

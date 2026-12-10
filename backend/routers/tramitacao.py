from typing import Optional
from fastapi import APIRouter, Header, Query, Request
from pydantic import BaseModel

import database
from core.dependencies import exigir_papeis, extrair_agente_requisicao
from services.tramitacao_service import (
    enviar_tramitacao_interna,
    listar_agentes_disponiveis,
    listar_tramitacoes,
    receber_ou_concluir_tramitacao,
)

router = APIRouter()


class EnviarTramitacaoSchema(BaseModel):
    entidade_tipo: str = "DOCUMENTO"  # DOCUMENTO | DOSSIE
    entidade_id: str
    destinatario_login: str
    nucleo_destino: str = ""
    despacho: str
    prioridade: str = "NORMAL"  # NORMAL | URGENTE


class ReceberTramitacaoSchema(BaseModel):
    status_tramitacao: str = "RECEBIDO"  # RECEBIDO | CONCLUIDO
    despacho_recebimento: str = ""


@router.get("/api/tramitacoes/agentes")
def get_agentes_tramitacao(authorization: Optional[str] = Header(None)):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="auxiliar")
    exigir_papeis(agente, {"auxiliar", "arquivista", "admin"}, "Consulta de Agentes para Tramitação")
    with database.SessionLocal() as db:
        return listar_agentes_disponiveis(db)


@router.get("/api/tramitacoes")
def get_tramitacoes(
    entidade_id: Optional[str] = Query(None),
    status_tramitacao: Optional[str] = Query(None),
    limite: int = Query(120),
):
    with database.SessionLocal() as db:
        return listar_tramitacoes(
            db=db,
            entidade_id=entidade_id,
            status_tramitacao=status_tramitacao,
            limite=limite,
        )


@router.post("/api/tramitacoes")
def post_enviar_tramitacao(
    dados: EnviarTramitacaoSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="auxiliar")
    exigir_papeis(
        agente,
        {"auxiliar", "arquivista", "admin"},
        "Envio de Tramitação Interna (e-ARQ Cap. 6 / EPROC9)",
    )
    ip = request.client.host if (request and request.client) else ""

    with database.SessionLocal() as db:
        return enviar_tramitacao_interna(
            db=db,
            entidade_tipo=dados.entidade_tipo,
            entidade_id=dados.entidade_id,
            destinatario_login=dados.destinatario_login,
            nucleo_destino=dados.nucleo_destino,
            despacho=dados.despacho,
            prioridade=dados.prioridade,
            remetente_login=agente.get("login") or "",
            remetente_nome=agente["nome"],
            remetente_papel=agente["papel"],
            ip_origem=ip,
        )


@router.put("/api/tramitacoes/{tramitacao_id}/receber")
def put_receber_tramitacao(
    tramitacao_id: str,
    dados: ReceberTramitacaoSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="auxiliar")
    exigir_papeis(
        agente,
        {"auxiliar", "arquivista", "admin"},
        "Recebimento / Ciência de Tramitação (e-ARQ Cap. 6 / EPROC10)",
    )
    ip = request.client.host if (request and request.client) else ""

    with database.SessionLocal() as db:
        return receber_ou_concluir_tramitacao(
            db=db,
            tramitacao_id=tramitacao_id,
            novo_status=dados.status_tramitacao,
            despacho_recebimento=dados.despacho_recebimento,
            agente_nome=agente["nome"],
            agente_papel=agente["papel"],
            ip_origem=ip,
        )

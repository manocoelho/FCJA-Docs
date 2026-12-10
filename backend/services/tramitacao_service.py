import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional
from fastapi import HTTPException
from sqlalchemy import desc
from sqlalchemy.orm import Session

from models.tramitacao import TramitacaoModel
from models.documento import DocumentoModel
from models.dossie import UnidadeArquivamentoModel
from models.usuario import UsuarioModel
from services.auditoria_service import registrar_evento


def listar_agentes_disponiveis(db: Session) -> List[Dict[str, str]]:
    usuarios = db.query(UsuarioModel).order_by(UsuarioModel.nome.asc()).all()
    return [
        {"login": u.login, "nome": u.nome, "papel": u.papel}
        for u in usuarios
    ]


def _serializar_tramitacao(t: TramitacaoModel) -> Dict[str, Any]:
    return {
        "id": t.id,
        "entidadeTipo": t.entidade_tipo,
        "entidadeId": t.entidade_id,
        "numeroProtocolo": t.numero_protocolo,
        "tituloEntidade": t.titulo_entidade,
        "remetenteLogin": t.remetente_login,
        "remetenteNome": t.remetente_nome,
        "destinatarioLogin": t.destinatario_login,
        "destinatarioNome": t.destinatario_nome,
        "nucleoDestino": t.nucleo_destino,
        "despacho": t.despacho,
        "prioridade": t.prioridade,
        "statusTramitacao": t.status_tramitacao,
        "dataEnvio": t.data_envio,
        "horaEnvio": t.hora_envio,
        "timestampEnvioIso": t.timestamp_envio_iso,
        "dataRecebimento": t.data_recebimento,
        "horaRecebimento": t.hora_recebimento,
        "despachoRecebimento": t.despacho_recebimento,
    }


def listar_tramitacoes(
    db: Session,
    entidade_id: Optional[str] = None,
    status_tramitacao: Optional[str] = None,
    limite: int = 120,
) -> List[Dict[str, Any]]:
    query = db.query(TramitacaoModel)
    if entidade_id:
        query = query.filter(TramitacaoModel.entidade_id == entidade_id)
    if status_tramitacao and status_tramitacao != "TODOS":
        query = query.filter(TramitacaoModel.status_tramitacao == status_tramitacao)

    itens = (
        query.order_by(desc(TramitacaoModel.timestamp_envio_iso))
        .limit(max(1, min(limite, 300)))
        .all()
    )
    return [_serializar_tramitacao(t) for t in itens]


def enviar_tramitacao_interna(
    db: Session,
    entidade_tipo: str,
    entidade_id: str,
    destinatario_login: str,
    nucleo_destino: str,
    despacho: str,
    prioridade: str,
    remetente_login: str,
    remetente_nome: str,
    remetente_papel: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisitos e-ARQ Brasil v2 (Capítulo 6 — 6.1.1 a 6.1.22 e Evento EPROC9 — Tramitação Envio):
    Encaminha um documento ou dossiê/processo a outro agente/núcleo com despacho e prioridade.
    """
    despacho_limpo = (despacho or "").strip()
    if len(despacho_limpo) < 5:
        raise HTTPException(
            status_code=400,
            detail="Informe o despacho / orientação da tramitação (mínimo 5 caracteres).",
        )

    dest = db.query(UsuarioModel).filter(UsuarioModel.login == destinatario_login).first()
    if not dest:
        raise HTTPException(status_code=404, detail="Agente destinatário não encontrado no SIGAD.")

    tipo_ent = (entidade_tipo or "DOCUMENTO").upper().strip()
    if tipo_ent == "DOSSIE":
        ent = db.query(UnidadeArquivamentoModel).filter(UnidadeArquivamentoModel.id == entidade_id).first()
        if not ent:
            raise HTTPException(status_code=404, detail="Dossiê/Processo não localizado.")
        protocolo = ent.codigo_dossie
        titulo = ent.titulo
        doc_id_ev = ""
    else:
        tipo_ent = "DOCUMENTO"
        ent = db.query(DocumentoModel).filter(DocumentoModel.id == entidade_id).first()
        if not ent:
            raise HTTPException(status_code=404, detail="Documento não localizado.")
        protocolo = ent.numero_protocolo or ent.id[:8]
        titulo = ent.nome
        doc_id_ev = ent.id

    agora = datetime.now()
    nova = TramitacaoModel(
        id=str(uuid.uuid4()),
        entidade_tipo=tipo_ent,
        entidade_id=entidade_id,
        numero_protocolo=protocolo,
        titulo_entidade=titulo,
        remetente_login=remetente_login or remetente_nome,
        remetente_nome=remetente_nome,
        destinatario_login=dest.login,
        destinatario_nome=dest.nome,
        nucleo_destino=(nucleo_destino or "").strip(),
        despacho=despacho_limpo,
        prioridade="URGENTE" if (prioridade or "").upper() == "URGENTE" else "NORMAL",
        status_tramitacao="EM_TRANSITO",
        data_envio=agora.strftime("%d/%m/%Y"),
        hora_envio=agora.strftime("%H:%M:%S"),
        timestamp_envio_iso=agora.isoformat(),
    )
    db.add(nova)

    registrar_evento(
        db=db,
        categoria_evento="PROCEDIMENTAL",
        tipo_evento="TRAMITACAO_ENVIO_EPROC9",
        documento_id=doc_id_ev,
        numero_protocolo=protocolo,
        usuario_responsavel=remetente_nome,
        papel_usuario=remetente_papel,
        resultado="SUCESSO",
        ip_origem=ip_origem,
        detalhes=(
            f"[EPROC9 — Tramitação Envio | Req. 6.1.12] {tipo_ent} '{titulo}' ({protocolo}) "
            f"tramitado por {remetente_nome} para {dest.nome} (@{dest.login}) "
            f"[Prioridade: {nova.prioridade}]. Despacho: {despacho_limpo}"
        ),
    )
    db.commit()

    return {
        "sucesso": True,
        "tramitacao": _serializar_tramitacao(nova),
        "mensagem": f"[EPROC9] {tipo_ent} tramitado para {dest.nome} (@{dest.login})!",
    }


def receber_ou_concluir_tramitacao(
    db: Session,
    tramitacao_id: str,
    novo_status: str,
    despacho_recebimento: str,
    agente_nome: str,
    agente_papel: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisitos e-ARQ Brasil v2 (6.1.12 e Evento EPROC10 — Tramitação Recebimento):
    Registra ciência/recebimento ou conclusão do trâmite interno com data/hora imutáveis.
    """
    tram = db.query(TramitacaoModel).filter(TramitacaoModel.id == tramitacao_id).first()
    if not tram:
        raise HTTPException(status_code=404, detail="Registro de tramitação não encontrado.")

    status_final = "CONCLUIDO" if (novo_status or "").upper() == "CONCLUIDO" else "RECEBIDO"
    agora = datetime.now()
    tram.status_tramitacao = status_final
    if not tram.data_recebimento:
        tram.data_recebimento = agora.strftime("%d/%m/%Y")
        tram.hora_recebimento = agora.strftime("%H:%M:%S")
    if despacho_recebimento and despacho_recebimento.strip():
        tram.despacho_recebimento = despacho_recebimento.strip()

    registrar_evento(
        db=db,
        categoria_evento="PROCEDIMENTAL",
        tipo_evento="TRAMITACAO_RECEBIMENTO_EPROC10",
        documento_id=tram.entidade_id if tram.entidade_tipo == "DOCUMENTO" else "",
        numero_protocolo=tram.numero_protocolo or "",
        usuario_responsavel=agente_nome,
        papel_usuario=agente_papel,
        resultado="SUCESSO",
        ip_origem=ip_origem,
        detalhes=(
            f"[EPROC10 — Tramitação Recebimento] {tram.entidade_tipo} '{tram.titulo_entidade}' "
            f"({tram.numero_protocolo}) marcado como '{status_final}' por {agente_nome}. "
            f"Despacho: {tram.despacho_recebimento or 'Ciência registrada.'}"
        ),
    )
    db.commit()

    return {
        "sucesso": True,
        "tramitacao": _serializar_tramitacao(tram),
        "mensagem": f"[EPROC10] Tramitação marcada como {status_final}!",
    }

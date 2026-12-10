from typing import Optional
from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel

import database
from core.dependencies import exigir_papeis, extrair_agente_requisicao
from services.dossie_service import (
    alterar_status_dossie,
    criar_dossie,
    excluir_dossie,
    juntar_documentos_ao_dossie,
    listar_dossies,
    reclassificar_dossie,
)
from services.processos_volumes_service import (
    abrir_novo_volume_processo,
    anexar_ou_apensar_processo,
    desapensar_processo_provisorio,
    desentranhar_pecas_formal,
    desmembrar_pecas_em_novo_processo,
)

router = APIRouter()


class NovoDossieSchema(BaseModel):
    titulo: str
    tipo_unidade: str = "DOSSIE"
    nucleo: str
    sigla_nucleo: str = ""
    codigo_classificacao: str = "FIM.100.01.001"
    descricao_codigo: str = ""
    destinacao_prevista: str = "GUARDA_PERMANENTE"
    ano: int = 2026
    descricao: str = ""


class StatusDossieSchema(BaseModel):
    status_dossie: str  # ABERTO | ENCERRADO | RECOLHIDO_ARCHIVEMATICA


class JuntadaDossieSchema(BaseModel):
    ids_documentos: list[str]


class ReclassificarDossieSchema(BaseModel):
    codigo_classificacao: str
    descricao_codigo: str = ""
    destinacao_prevista: str = "GUARDA_PERMANENTE"
    justificativa: str
    propagar_documentos: bool = True


class AbrirVolumeDossieSchema(BaseModel):
    termo_encerramento_anterior: str = ""


class AnexarApensarProcessoSchema(BaseModel):
    dossie_alvo_id: str
    tipo_operacao: str = "APENSACAO"  # ANEXACAO (EPROC4) | APENSACAO (EPROC5)
    justificativa: str


class DesapensarProcessoSchema(BaseModel):
    justificativa: str


class DesentranharPecasSchema(BaseModel):
    ids_documentos: list[str]
    justificativa: str


class DesmembrarPecasSchema(BaseModel):
    ids_documentos: list[str]
    titulo_novo_processo: str
    justificativa: str


@router.get("/api/dossies")
def get_dossies():
    with database.SessionLocal() as db:
        return listar_dossies(db=db)


@router.post("/api/dossies")
def post_dossie(
    dados: NovoDossieSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization)
    ip = request.client.host if (request and request.client) else ""

    with database.SessionLocal() as db:
        novo = criar_dossie(
            db=db,
            dados=dados.model_dump(),
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip,
        )
        return {"sucesso": True, "dossie": novo}


@router.put("/api/dossies/{dossie_id}/status")
def put_status_dossie(
    dossie_id: str,
    dados: StatusDossieSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization)
    ip = request.client.host if (request and request.client) else ""

    with database.SessionLocal() as db:
        atualizado = alterar_status_dossie(
            db=db,
            dossie_id=dossie_id,
            novo_status=dados.status_dossie,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip,
        )
        if not atualizado:
            raise HTTPException(status_code=404, detail="Dossiê/Processo não encontrado")
        return {"sucesso": True, "dossie": atualizado}


@router.post("/api/dossies/{dossie_id}/juntar")
def post_juntar_documentos(
    dossie_id: str,
    dados: JuntadaDossieSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization)
    ip = request.client.host if (request and request.client) else ""

    with database.SessionLocal() as db:
        resultado = juntar_documentos_ao_dossie(
            db=db,
            dossie_id=dossie_id,
            ids_documentos=dados.ids_documentos,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip,
        )
        if not resultado:
            raise HTTPException(status_code=404, detail="Dossiê/Processo não encontrado")
        return {"sucesso": True, "juntada": resultado}


@router.delete("/api/dossies/{dossie_id}")
def delete_dossie(
    dossie_id: str,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(agente, {"auxiliar", "arquivista", "admin"}, "Exclusão de Dossiê / Unidade de Arquivamento")
    ip = request.client.host if (request and request.client) else ""

    with database.SessionLocal() as db:
        excluido = excluir_dossie(
            db=db,
            dossie_id=dossie_id,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip,
        )
        if not excluido:
            raise HTTPException(status_code=404, detail="Dossiê/Processo não encontrado")
        return {
            "sucesso": True,
            "mensagem": f"Dossiê {excluido['codigoDossie']} excluído com sucesso.",
            "dossie": excluido,
        }


@router.put("/api/dossies/{dossie_id}/reclassificar")
def put_reclassificar_dossie(
    dossie_id: str,
    dados: ReclassificarDossieSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(agente, {"arquivista", "admin"}, "Reclassificação de Dossiê no PCD/TTD (e-ARQ 1.3.9)")
    ip = request.client.host if (request and request.client) else ""

    justificativa = (dados.justificativa or "").strip()
    if len(justificativa) < 8:
        raise HTTPException(
            status_code=400,
            detail="É obrigatório informar uma justificativa técnica (mínimo de 8 caracteres) para reclassificar o dossiê.",
        )

    with database.SessionLocal() as db:
        atualizado = reclassificar_dossie(
            db=db,
            dossie_id=dossie_id,
            codigo_classificacao=dados.codigo_classificacao,
            descricao_codigo=dados.descricao_codigo,
            destinacao_prevista=dados.destinacao_prevista,
            justificativa=justificativa,
            propagar_documentos=dados.propagar_documentos,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip,
        )
        if not atualizado:
            raise HTTPException(status_code=404, detail="Dossiê/Processo não encontrado")
        return {
            "sucesso": True,
            "mensagem": f"Dossiê {atualizado['codigoDossie']} reclassificado para '{atualizado['codigoClassificacao']}'.",
            "dossie": atualizado,
        }


@router.post("/api/dossies/{dossie_id}/volumes")
def post_abrir_volume_dossie(
    dossie_id: str,
    dados: AbrirVolumeDossieSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(
        agente,
        {"auxiliar", "arquivista", "admin"},
        "Encerramento de Volume Atual e Abertura de Novo Volume (e-ARQ 5.4.4 a 5.4.9)",
    )
    ip = request.client.host if (request and request.client) else ""

    with database.SessionLocal() as db:
        return abrir_novo_volume_processo(
            db=db,
            dossie_id=dossie_id,
            observacao_termo=dados.termo_encerramento_anterior,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip,
        )


@router.post("/api/dossies/{dossie_id}/anexar-apensar")
def post_anexar_apensar_dossie(
    dossie_id: str,
    dados: AnexarApensarProcessoSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(
        agente,
        {"auxiliar", "arquivista", "admin"},
        "Juntada por Anexação (EPROC4) ou Apensação (EPROC5)",
    )
    ip = request.client.host if (request and request.client) else ""

    with database.SessionLocal() as db:
        return anexar_ou_apensar_processo(
            db=db,
            dossie_principal_id=dossie_id,
            dossie_alvo_id=dados.dossie_alvo_id,
            tipo_operacao=dados.tipo_operacao,
            justificativa=dados.justificativa,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip,
        )


@router.post("/api/dossies/{dossie_id}/desapensar")
def post_desapensar_dossie(
    dossie_id: str,
    dados: DesapensarProcessoSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(
        agente,
        {"auxiliar", "arquivista", "admin"},
        "Desapensação de Processo (EPROC6)",
    )
    ip = request.client.host if (request and request.client) else ""

    with database.SessionLocal() as db:
        return desapensar_processo_provisorio(
            db=db,
            dossie_apensado_id=dossie_id,
            justificativa=dados.justificativa,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip,
        )


@router.post("/api/dossies/{dossie_id}/desentranhar")
def post_desentranhar_pecas(
    dossie_id: str,
    dados: DesentranharPecasSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(
        agente,
        {"auxiliar", "arquivista", "admin"},
        "Desentranhamento Formal de Peças (EPROC7)",
    )
    ip = request.client.host if (request and request.client) else ""

    with database.SessionLocal() as db:
        return desentranhar_pecas_formal(
            db=db,
            dossie_id=dossie_id,
            ids_documentos=dados.ids_documentos,
            justificativa=dados.justificativa,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip,
        )


@router.post("/api/dossies/{dossie_id}/desmembrar")
def post_desmembrar_pecas(
    dossie_id: str,
    dados: DesmembrarPecasSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(
        agente,
        {"auxiliar", "arquivista", "admin"},
        "Desmembramento Formal de Peças em Novo Processo (EPROC8)",
    )
    ip = request.client.host if (request and request.client) else ""

    with database.SessionLocal() as db:
        return desmembrar_pecas_em_novo_processo(
            db=db,
            dossie_origem_id=dossie_id,
            ids_documentos=dados.ids_documentos,
            titulo_novo_processo=dados.titulo_novo_processo,
            justificativa=dados.justificativa,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip,
        )

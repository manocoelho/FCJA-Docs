"""
Router do Plano de Classificação Documental / Quadro de Arranjo Multinível (NOBRADE) — SIGAD FCJA (SRP).
Expõe os endpoints da árvore das 3 Unidades de Informação (Arquivo, Biblioteca e Museu),
níveis Fundo -> Grupo -> Subgrupo -> Série -> Subsérie e motor de nomenclatura CODEARQ (Apêndice 1).
"""

from typing import List, Optional
from fastapi import APIRouter, Header, HTTPException, Query, Request
from pydantic import BaseModel

import database
from core.dependencies import exigir_papeis, extrair_agente_requisicao
from services.nomenclatura_codearq_service import diagnosticar_conformidade_nome_arquivo
from services.quadro_arranjo_service import (
    criar_no_quadro_arranjo,
    editar_no_quadro_arranjo,
    excluir_no_quadro_arranjo,
    listar_quadro_arranjo,
    sugerir_nomes_lote_codearq,
    sugerir_nomes_lote_sigla_nucleo,
)

router = APIRouter()


class NoQuadroArranjoSchema(BaseModel):
    parentId: Optional[str] = ""
    unidadeInformacao: Optional[str] = "ARQUIVO"
    siglaSetor: Optional[str] = "AG"
    nivelDescricao: str = "Fundo"
    siglaNivel: str
    titulo: str
    datasExtremas: Optional[str] = ""
    ambitoConteudo: Optional[str] = ""
    historiaArquivistica: Optional[str] = ""
    sistemaArranjo: Optional[str] = "Funcional / Cronológico"
    condicoesAcesso: Optional[str] = "OSTENSIVO"
    ordem: Optional[int] = 1
    ativo: Optional[bool] = True


class SugerirNomesCodearqSchema(BaseModel):
    noId: str
    arquivos: List[str]


class SugerirNomesSiglaNucleoSchema(BaseModel):
    siglaNucleo: str
    nucleo: Optional[str] = ""
    arquivos: List[str]


class DiagnosticarNomeCodearqSchema(BaseModel):
    nomeArquivo: str
    codearqEsperado: Optional[str] = ""
    sequencial: Optional[int] = 1


@router.get("/api/arranjo/nos")
def get_quadro_arranjo(
    unidade: Optional[str] = Query(None),
    apenas_ativos: bool = Query(False),
):
    """Lista a árvore multinível (Fundo, Grupo, Subgrupo, Série, Subsérie) das Unidades da FCJA."""
    with database.SessionLocal() as db:
        return listar_quadro_arranjo(
            db=db,
            unidade_informacao=unidade,
            apenas_ativos=apenas_ativos,
        )


@router.post("/api/arranjo/nos")
def post_no_quadro_arranjo(
    dados: NoQuadroArranjoSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(agente, {"arquivista", "admin"}, "Cadastro de Nível no Quadro de Arranjo FCJA")
    ip = request.client.host if (request and request.client) else "127.0.0.1"

    with database.SessionLocal() as db:
        try:
            novo = criar_no_quadro_arranjo(
                db=db,
                dados=dados.model_dump(),
                usuario_responsavel=agente["nome"],
                ip_origem=ip,
            )
            return {"sucesso": True, "no": novo}
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))


@router.put("/api/arranjo/nos/{no_id}")
def put_no_quadro_arranjo(
    no_id: str,
    dados: NoQuadroArranjoSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(agente, {"arquivista", "admin"}, "Edição de Nível no Quadro de Arranjo FCJA")
    ip = request.client.host if (request and request.client) else "127.0.0.1"

    with database.SessionLocal() as db:
        try:
            atualizado = editar_no_quadro_arranjo(
                db=db,
                no_id=no_id,
                dados=dados.model_dump(exclude_unset=True),
                usuario_responsavel=agente["nome"],
                ip_origem=ip,
            )
            return {"sucesso": True, "no": atualizado}
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))


@router.delete("/api/arranjo/nos/{no_id}")
def delete_no_quadro_arranjo(
    no_id: str,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(agente, {"arquivista", "admin"}, "Exclusão de Nível no Quadro de Arranjo FCJA")
    ip = request.client.host if (request and request.client) else "127.0.0.1"

    with database.SessionLocal() as db:
        try:
            excluido = excluir_no_quadro_arranjo(
                db=db,
                no_id=no_id,
                usuario_responsavel=agente["nome"],
                ip_origem=ip,
            )
            return {"sucesso": True, "no": excluido}
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))


@router.post("/api/arranjo/sugerir-nomes-codearq")
def post_sugerir_nomes_codearq(dados: SugerirNomesCodearqSchema):
    """Gera automaticamente os nomes CODEARQ (Apêndice 1: sem espaços/acentos, '_' e zeros à esquerda)."""
    with database.SessionLocal() as db:
        try:
            return sugerir_nomes_lote_codearq(db=db, no_id=dados.noId, arquivos=dados.arquivos)
        except ValueError as e:
            raise HTTPException(status_code=404, detail=str(e))


@router.post("/api/arranjo/sugerir-nomes-sigla-nucleo")
def post_sugerir_nomes_sigla_nucleo(dados: SugerirNomesSiglaNucleoSchema):
    """Gera automaticamente os nomes padronizados pela Sigla do Núcleo Produtor (ex.: BR_PB_FCJA_..._NAFCJA_0001.ext)."""
    with database.SessionLocal() as db:
        try:
            return sugerir_nomes_lote_sigla_nucleo(
                db=db,
                sigla_nucleo=dados.siglaNucleo,
                arquivos=dados.arquivos,
                nucleo=dados.nucleo or "",
            )
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))


@router.post("/api/arranjo/diagnosticar-nome")
def post_diagnosticar_nome_codearq(dados: DiagnosticarNomeCodearqSchema):
    """Valida um nome de arquivo ou pacote frente às regras do Apêndice 1 (pág. 36)."""
    return diagnosticar_conformidade_nome_arquivo(
        nome_arquivo=dados.nomeArquivo,
        codearq_esperado=dados.codearqEsperado or "",
        sequencial_sugerido=dados.sequencial or 1,
    )

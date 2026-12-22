"""
Router REST de Automação Híbrida de Metadados (Herança NOBRADE/Digitalih + OCR/LGPD + IA Local Ollama)
— SIGAD FCJA (SRP).
"""

import os
import re
import tempfile
from typing import Optional
from fastapi import APIRouter, File, Form, Header, HTTPException, Query, UploadFile

import database
from core.dependencies import extrair_agente_requisicao
from models.componente_digital import ComponenteDigitalModel
from models.documento import DocumentoModel
from services.automacao_metadados_service import resolver_heranca_arquivistica
from services.ia_ollama_metadados_service import (
    diagnosticar_ollama_local,
    gerar_sugestao_metadados_assistida,
)
from services.scanner_inbox_service import _decodificar_item_id

router = APIRouter()


def _limpar_pasta(texto: str) -> str:
    return re.sub(r'[<>:"/\\|?*]', "_", str(texto or ""))


def _resolver_caminho_documento(db, doc: DocumentoModel) -> str:
    caminho_padrao = os.path.join(
        database.PASTA_ARQUIVOS,
        _limpar_pasta(doc.nucleo),
        str(doc.ano),
        _limpar_pasta(doc.categoria),
        _limpar_pasta(doc.nome),
    )
    if os.path.isfile(caminho_padrao):
        return caminho_padrao

    comp = (
        db.query(ComponenteDigitalModel)
        .filter(ComponenteDigitalModel.documento_id == str(doc.id))
        .order_by(ComponenteDigitalModel.ordem.asc())
        .first()
    )
    if comp and comp.caminho_relativo:
        p_comp = os.path.join(
            database.PASTA_ARQUIVOS, comp.caminho_relativo.replace("/", os.sep)
        )
        if os.path.isfile(p_comp):
            return p_comp
    return caminho_padrao


@router.get("/api/automacao-metadados/status")
def obter_status_automacao_ia(url_ollama: Optional[str] = Query("")):
    """Diagnóstico instantâneo do Ollama local (modelos de visão/texto) e Tesseract OCR."""
    return diagnosticar_ollama_local(url_override=url_ollama or "")


@router.get("/api/automacao-metadados/heranca")
def consultar_heranca_arquivistica_rapida(
    nome_arquivo: Optional[str] = Query(""),
    arranjo_no_id: Optional[str] = Query(""),
    ordem_id: Optional[str] = Query(""),
):
    """
    Retorna instantaneamente os metadados determinísticos herdados do nome CODEARQ,
    do Quadro de Arranjo e/ou de uma Ordem Digitalih ativa (sem acionar IA).
    """
    with database.SessionLocal() as db:
        return resolver_heranca_arquivistica(
            db=db,
            nome_arquivo=nome_arquivo or "",
            arranjo_no_id=arranjo_no_id or "",
            ordem_id=ordem_id or "",
        )


@router.post("/api/automacao-metadados/analisar-upload")
async def analisar_arquivo_fila_pc(
    file: UploadFile = File(...),
    arranjo_no_id: str = Form(""),
    ordem_id: str = Form(""),
    modelo_ollama: str = Form(""),
    url_ollama: str = Form(""),
    authorization: Optional[str] = Header(None),
):
    """
    Recebe um arquivo em preparação na fila do PC, executa Herança + Pré-leitura/OCR/LGPD + Ollama Local
    e devolve as sugestões para revisão humana nas 4 abas.
    """
    extrair_agente_requisicao(authorization=authorization, papel_fallback="auxiliar")
    conteudo = await file.read()
    if not conteudo:
        raise HTTPException(status_code=400, detail="O arquivo enviado para análise está vazio.")

    nome_orig = file.filename or "documento.pdf"
    sufixo = os.path.splitext(nome_orig)[1] or ".bin"
    tmp_path = ""
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=sufixo) as tmp:
            tmp.write(conteudo)
            tmp_path = tmp.name

        with database.SessionLocal() as db:
            return gerar_sugestao_metadados_assistida(
                db=db,
                caminho_arquivo=tmp_path,
                nome_arquivo=nome_orig,
                arranjo_no_id=arranjo_no_id,
                ordem_id=ordem_id,
                modelo_preferido=modelo_ollama,
                url_ollama_override=url_ollama,
            )
    finally:
        if tmp_path and os.path.isfile(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


@router.post("/api/automacao-metadados/analisar-bandeja/{item_id}")
def analisar_item_bandeja_scanner(
    item_id: str,
    arranjo_no_id: Optional[str] = Query(""),
    ordem_id: Optional[str] = Query(""),
    modelo_ollama: Optional[str] = Query(""),
    url_ollama: Optional[str] = Query(""),
    authorization: Optional[str] = Header(None),
):
    """
    Analisa diretamente uma matriz digitalizada já presente na Bandeja das Digitalizadoras
    (OmniScan 12, BookTEK 5 ou CZUR) sem tráfego de upload pelo navegador.
    """
    extrair_agente_requisicao(authorization=authorization, papel_fallback="auxiliar")
    try:
        caminho_abs = _decodificar_item_id(item_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    if not os.path.isfile(caminho_abs):
        raise HTTPException(status_code=404, detail="Arquivo não encontrado na bandeja de digitalização.")

    with database.SessionLocal() as db:
        return gerar_sugestao_metadados_assistida(
            db=db,
            caminho_arquivo=caminho_abs,
            nome_arquivo=os.path.basename(caminho_abs),
            arranjo_no_id=arranjo_no_id or "",
            ordem_id=ordem_id or "",
            modelo_preferido=modelo_ollama or "",
            url_ollama_override=url_ollama or "",
        )


@router.post("/api/automacao-metadados/analisar-documento/{doc_id}")
def analisar_documento_ja_capturado(
    doc_id: str,
    arranjo_no_id: Optional[str] = Query(""),
    ordem_id: Optional[str] = Query(""),
    modelo_ollama: Optional[str] = Query(""),
    url_ollama: Optional[str] = Query(""),
    authorization: Optional[str] = Header(None),
):
    """
    Analisa um documento já capturado no acervo (apoio à Retificação de Metadados nas 4 abas).
    """
    extrair_agente_requisicao(authorization=authorization, papel_fallback="auxiliar")
    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == str(doc_id)).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado no acervo.")
        caminho = _resolver_caminho_documento(db, doc)
        if not os.path.isfile(caminho):
            raise HTTPException(
                status_code=404,
                detail="Componente digital físico não localizado em disco para análise.",
            )
        return gerar_sugestao_metadados_assistida(
            db=db,
            caminho_arquivo=caminho,
            nome_arquivo=doc.nome or os.path.basename(caminho),
            arranjo_no_id=arranjo_no_id or doc.arranjo_no_id or "",
            ordem_id=ordem_id or "",
            modelo_preferido=modelo_ollama or "",
            url_ollama_override=url_ollama or "",
        )

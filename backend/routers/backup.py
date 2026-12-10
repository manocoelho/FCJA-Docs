import os
import shutil
import tempfile
from typing import Optional
from fastapi import APIRouter, File, Header, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse

import database
from core.dependencies import exigir_papeis, extrair_agente_requisicao
from services.backup_service import (
    _pasta_backups,
    gerar_backup_completo_sigad,
    listar_backups_sigad,
    restaurar_backup_sigad,
)

router = APIRouter()


@router.get("/api/backup/listar")
def get_listar_backups(authorization: Optional[str] = Header(None)):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="admin")
    exigir_papeis(agente, {"admin"}, "Listagem de Cópias de Segurança (e-ARQ 7.1)")
    return listar_backups_sigad(database.PASTA_DADOS)


@router.post("/api/backup/gerar")
def post_gerar_backup(
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="admin")
    exigir_papeis(agente, {"admin"}, "Geração de Cópia de Segurança Completa (e-ARQ 7.1)")
    ip = request.client.host if (request and request.client) else ""

    with database.SessionLocal() as db:
        return gerar_backup_completo_sigad(
            db=db,
            pasta_dados=database.PASTA_DADOS,
            pasta_arquivos=database.PASTA_ARQUIVOS,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip,
        )


@router.get("/api/backup/download/{nome_arquivo}")
def get_download_backup(
    nome_arquivo: str,
    authorization: Optional[str] = Header(None),
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="admin")
    exigir_papeis(agente, {"admin"}, "Download de Cópia de Segurança (e-ARQ 7.1)")

    nome_seguro = os.path.basename(nome_arquivo)
    caminho = os.path.join(_pasta_backups(database.PASTA_DADOS), nome_seguro)
    if not os.path.isfile(caminho):
        raise HTTPException(status_code=404, detail="Arquivo de backup não encontrado.")

    return FileResponse(
        path=caminho,
        media_type="application/zip",
        filename=nome_seguro,
    )


@router.post("/api/backup/restaurar/{nome_arquivo}")
def post_restaurar_backup_local(
    nome_arquivo: str,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="admin")
    exigir_papeis(agente, {"admin"}, "Restauração de Cópia de Segurança (e-ARQ 7.1)")
    ip = request.client.host if (request and request.client) else ""

    nome_seguro = os.path.basename(nome_arquivo)
    caminho = os.path.join(_pasta_backups(database.PASTA_DADOS), nome_seguro)

    with database.SessionLocal() as db:
        return restaurar_backup_sigad(
            db=db,
            caminho_zip=caminho,
            pasta_arquivos=database.PASTA_ARQUIVOS,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip,
        )


@router.post("/api/backup/restaurar-upload")
def post_restaurar_backup_upload(
    file: UploadFile = File(...),
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="admin")
    exigir_papeis(agente, {"admin"}, "Restauração via Upload de Backup (e-ARQ 7.1)")
    ip = request.client.host if (request and request.client) else ""

    fd, caminho_tmp = tempfile.mkstemp(suffix=".zip")
    os.close(fd)
    try:
        with open(caminho_tmp, "wb") as buf:
            shutil.copyfileobj(file.file, buf)
        with database.SessionLocal() as db:
            return restaurar_backup_sigad(
                db=db,
                caminho_zip=caminho_tmp,
                pasta_arquivos=database.PASTA_ARQUIVOS,
                usuario_responsavel=agente["nome"],
                papel_usuario=agente["papel"],
                ip_origem=ip,
            )
    finally:
        if os.path.exists(caminho_tmp):
            try:
                os.remove(caminho_tmp)
            except OSError:
                pass

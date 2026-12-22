import logging
import os
import re
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import database
from routers import auth, documentos, sistema, auditoria, pcd_ttd, dossies, archivematica, backup, tramitacao, digitalizacao, quadro_arranjo, automacao_metadados

logger = logging.getLogger("sigad_fcja")

# 1. INICIALIZAÇÃO DO BANCO DE DADOS E MIGRAÇÃO AUTOMÁTICA e-ARQ v2
database.iniciar_banco()

# 2. CONFIGURAÇÃO DO SERVIDOR WEB (SIGAD FCJA)
app = FastAPI(
    title="SIGAD FCJA — API Arquivística (e-ARQ Brasil v2 + Conector RDC-Arq Archivematica)",
    version="4.0.0",
)

# 3. LIBERAÇÃO DO CORS (Rede Local da FCJA, Containers Docker e Localhost)
ORIGENS_PERMITIDAS = [
    "http://localhost",
    "http://localhost:8080",
    "http://localhost:8085",
    "http://localhost:5173",
    "http://127.0.0.1",
    "http://127.0.0.1:8080",
    "http://127.0.0.1:8085",
    "http://127.0.0.1:5173",
]

origens_extras = os.getenv("CORS_ALLOWED_ORIGINS", "")
if origens_extras:
    for orig in origens_extras.split(","):
        if orig.strip():
            ORIGENS_PERMITIDAS.append(orig.strip())

CORS_ORIGIN_REGEX = r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}|[a-zA-Z0-9_-]+\.local)(:\d+)?$"

app.add_middleware(
    CORSMiddleware,
    allow_origins=ORIGENS_PERMITIDAS,
    allow_origin_regex=CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def manipulador_excecao_global(request: Request, exc: Exception):
    """
    Garante resposta JSON estruturada (e cabeçalhos CORS preservados) mesmo em
    falhas inesperadas, evitando que o navegador mascare erros 500 como 'Failed to fetch'.
    """
    logger.exception("Erro interno não tratado em %s %s", request.method, request.url.path)
    headers = {}
    origin = request.headers.get("origin")
    if origin and (origin in ORIGENS_PERMITIDAS or re.match(CORS_ORIGIN_REGEX, origin)):
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Credentials"] = "true"
        headers["Vary"] = "Origin"
    return JSONResponse(
        status_code=500,
        content={"detail": f"Erro interno no servidor ao processar a solicitação ({type(exc).__name__})."},
        headers=headers,
    )

# 4. REGISTRO DAS ROTAS (MODULARIZAÇÃO SRP)
app.include_router(auth.router)
app.include_router(documentos.router)
app.include_router(pcd_ttd.router)
app.include_router(quadro_arranjo.router)
app.include_router(dossies.router)
app.include_router(archivematica.router)
app.include_router(digitalizacao.router)
app.include_router(automacao_metadados.router)
app.include_router(auditoria.router)
app.include_router(backup.router)
app.include_router(tramitacao.router)
app.include_router(sistema.router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)

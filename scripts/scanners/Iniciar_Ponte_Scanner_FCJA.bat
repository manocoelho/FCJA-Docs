@echo off
chcp 65001 >nul
title SIGAD FCJA - Ponte Automatica de Digitalizadora (OmniScan / CZUR / BookTEK)

echo ============================================================================
echo   PONTE AUTOMATICA DE DIGITALIZACAO - FUNDACAO CASA DE JOSE AMERICO (FCJA)
echo ============================================================================
echo.

set "PASTA_SCANNER=C:\FCJA_Scanner_Saida"
set "TIPO_SCANNER=omniscan"
set "URL_SIGAD=http://localhost:8000"

if not "%~1"=="" set "TIPO_SCANNER=%~1"
if not "%~2"=="" set "PASTA_SCANNER=%~2"
if not "%~3"=="" set "URL_SIGAD=%~3"

if not exist "%PASTA_SCANNER%" mkdir "%PASTA_SCANNER%"

echo Configure o aplicativo do scanner (OmniScan 12 'Mover Job completo para' ou CZUR)
echo para salvar os arquivos na pasta: %PASTA_SCANNER%
echo.

python "%~dp0agente_ponte_fcja.py" --scanner "%TIPO_SCANNER%" --pasta "%PASTA_SCANNER%" --url "%URL_SIGAD%"
pause

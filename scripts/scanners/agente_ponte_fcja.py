"""
Agente Ponte Leve das Digitalizadoras FCJA (SIGAD Scanner Bridge).
Pode ser executado nos computadores Windows conectados via USB aos scanners:
  - Zeutschel OmniScan 12
  - CZUR Planetary Scanner
  - BookTEK 5 (caso exporte localmente)

Uso:
  python agente_ponte_fcja.py --pasta "C:\\Saida_Scanner" --scanner omniscan --url "http://192.168.1.115:8000"

Dependências: 100% Biblioteca Padrão do Python 3 (zero instalações extras necessárias na máquina do scanner!).
"""

import argparse
import json
import mimetypes
import os
import shutil
import time
import urllib.error
import urllib.request
import uuid

EXTENSOES_VALIDAS = {".tif", ".tiff", ".pdf", ".jpg", ".jpeg", ".png"}


def enviar_arquivo_sigad(url_base: str, caminho_arquivo: str, scanner: str, chave_ponte: str) -> dict:
    boundary = f"----SIGADScannerBridge{uuid.uuid4().hex}"
    nome_arq = os.path.basename(caminho_arquivo)
    mime_type = mimetypes.guess_type(nome_arq)[0] or "application/octet-stream"

    with open(caminho_arquivo, "rb") as f:
        arquivo_bytes = f.read()

    corpo = bytearray()
    # Campo 'scanner'
    corpo.extend(f"--{boundary}\r\n".encode("utf-8"))
    corpo.extend(b'Content-Disposition: form-data; name="scanner"\r\n\r\n')
    corpo.extend(f"{scanner}\r\n".encode("utf-8"))

    # Campo 'file'
    corpo.extend(f"--{boundary}\r\n".encode("utf-8"))
    corpo.extend(
        f'Content-Disposition: form-data; name="file"; filename="{nome_arq}"\r\n'.encode("utf-8")
    )
    corpo.extend(f"Content-Type: {mime_type}\r\n\r\n".encode("utf-8"))
    corpo.extend(arquivo_bytes)
    corpo.extend(f"\r\n--{boundary}--\r\n".encode("utf-8"))

    endpoint = f"{url_base.rstrip('/')}/api/digitalizacao/ponte-upload"
    req = urllib.request.Request(
        endpoint,
        data=bytes(corpo),
        headers={
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            "X-Scanner-Bridge-Key": chave_ponte,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))


def monitorar_pasta_scanner(pasta_origem: str, scanner: str, url_sigad: str, chave_ponte: str) -> None:
    os.makedirs(pasta_origem, exist_ok=True)
    pasta_enviados = os.path.join(pasta_origem, "_enviados_sigad")
    os.makedirs(pasta_enviados, exist_ok=True)

    print("===================================================================")
    print("  PONTE AUTOMATICA DE DIGITALIZACAO -> SIGAD FCJA")
    print(f"  Maquina Configurada : {scanner.upper()}")
    print(f"  Pasta Vigiada       : {pasta_origem}")
    print(f"  Servidor SIGAD      : {url_sigad}")
    print("===================================================================")

    tamanhos_observados: dict[str, int] = {}

    while True:
        try:
            for nome in sorted(os.listdir(pasta_origem)):
                if nome.startswith("_") or nome.startswith(".") or nome.startswith("~$"):
                    continue
                ext = os.path.splitext(nome)[1].lower()
                if ext not in EXTENSOES_VALIDAS:
                    continue

                caminho = os.path.join(pasta_origem, nome)
                if not os.path.isfile(caminho):
                    continue

                tamanho_atual = os.path.getsize(caminho)
                if tamanho_atual == 0:
                    continue

                # Aguarda o scanner terminar de gravar o arquivo em disco (estabilidade entre 2 ciclos)
                if tamanhos_observados.get(caminho) != tamanho_atual:
                    tamanhos_observados[caminho] = tamanho_atual
                    continue

                print(f"[ENVIANDO] {nome} ({tamanho_atual / 1024:.1f} KB) -> SIGAD...")
                resp = enviar_arquivo_sigad(url_sigad, caminho, scanner, chave_ponte)
                dim = resp.get("metrologia", {}).get("dimensoesFisicasTexto") or "OK"
                print(f"[CONCLUIDO] {nome} entregue na Bandeja do SIGAD! Dimensoes: {dim}")

                destino_hist = os.path.join(pasta_enviados, nome)
                if os.path.exists(destino_hist):
                    base_n, ext_n = os.path.splitext(nome)
                    destino_hist = os.path.join(pasta_enviados, f"{base_n}_{int(time.time())}{ext_n}")
                shutil.move(caminho, destino_hist)
                tamanhos_observados.pop(caminho, None)
        except urllib.error.URLError as e_rede:
            print(f"[AGUARDANDO REDE] Servidor SIGAD inacessivel no momento ({e_rede}). Retentando...")
        except Exception as exc:
            print(f"[AVISO] Erro ao processar ciclo: {exc}")

        time.sleep(2.0)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Agente Ponte das Digitalizadoras para o SIGAD FCJA")
    parser.add_argument(
        "--pasta",
        default=os.getenv("FCJA_PASTA_SAIDA_SCANNER", "C:/FCJA_Scanner_Saida"),
        help="Pasta local onde o OmniScan 12 ou CZUR salva as imagens digitalizadas",
    )
    parser.add_argument(
        "--scanner",
        default=os.getenv("FCJA_NOME_SCANNER", "omniscan"),
        choices=["omniscan", "booktek5", "czur", "geral"],
        help="Identificador da maquina digitalizadora",
    )
    parser.add_argument(
        "--url",
        default=os.getenv("FCJA_SIGAD_URL", "http://localhost:8000"),
        help="URL da API do servidor SIGAD FCJA (ex: http://192.168.1.115:8085)",
    )
    parser.add_argument(
        "--chave",
        default=os.getenv("FCJA_SCANNER_BRIDGE_KEY", "fcja_scanner_bridge_2026"),
        help="Chave de autenticacao da ponte de digitalizacao",
    )
    args = parser.parse_args()
    monitorar_pasta_scanner(args.pasta, args.scanner, args.url, args.chave)

import hashlib
import json
import os
import zipfile
from datetime import datetime
from typing import Any, Dict, List
from fastapi import HTTPException
from sqlalchemy import inspect
from sqlalchemy.orm import Session

from models.usuario import UsuarioModel
from models.pcd_ttd import ClassePcdModel
from models.dossie import UnidadeArquivamentoModel
from models.documento import DocumentoModel
from models.componente_digital import ComponenteDigitalModel
from models.evento import EventoArquivisticoModel
from models.termo_eliminacao import TermoEliminacaoModel
from models.pacote_sip import ConfigArchivematicaModel, PacoteSipModel
from models.tramitacao import TramitacaoModel
from services.auditoria_service import registrar_evento


TABELAS_BACKUP = [
    ("usuarios", UsuarioModel),
    ("classes_pcd", ClassePcdModel),
    ("unidades_arquivamento", UnidadeArquivamentoModel),
    ("documentos", DocumentoModel),
    ("componentes_digitais", ComponenteDigitalModel),
    ("eventos_arquivisticos", EventoArquivisticoModel),
    ("termos_eliminacao", TermoEliminacaoModel),
    ("tramitacoes", TramitacaoModel),
    ("config_archivematica", ConfigArchivematicaModel),
    ("pacotes_sip_archivematica", PacoteSipModel),
]


def _sha256_bytes(conteudo: bytes) -> str:
    return hashlib.sha256(conteudo).hexdigest()


def _sha256_arquivo(caminho: str) -> str:
    h = hashlib.sha256()
    with open(caminho, "rb") as f:
        while True:
            bloco = f.read(65536)
            if not bloco:
                break
            h.update(bloco)
    return h.hexdigest()


def _pasta_backups(pasta_dados: str) -> str:
    pasta = os.path.join(pasta_dados, "backups_sigad")
    os.makedirs(pasta, exist_ok=True)
    return pasta


def _serializar_linha(obj: Any) -> Dict[str, Any]:
    mapper = inspect(obj.__class__)
    return {col.key: getattr(obj, col.key) for col in mapper.columns}


def gerar_backup_completo_sigad(
    db: Session,
    pasta_dados: str,
    pasta_arquivos: str,
    usuario_responsavel: str,
    papel_usuario: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisitos Obrigatórios e-ARQ Brasil v2 (7.1.1 a 7.1.9, 8.2.1 e 9.3.2):
    Gera um Backup Completo Consistente (.zip) contendo:
      - database_snapshot.json (todas as entidades, metadados, PCD/TTD e Trilha de Auditoria)
      - arquivos/ (todos os componentes digitais físicos do repositório)
      - manifesto_sha256.json (digests SHA-256 de verificação de integridade para restauração segura)
    """
    agora = datetime.now()
    carimbo = agora.strftime("%Y%m%d_%H%M%S")
    nome_zip = f"SIGAD_FCJA_BACKUP_{carimbo}.zip"
    pasta_bkp = _pasta_backups(pasta_dados)
    caminho_zip = os.path.join(pasta_bkp, nome_zip)

    snapshot_tabelas: Dict[str, List[Dict[str, Any]]] = {}
    totais_tabelas: Dict[str, int] = {}

    for nome_tabela, modelo in TABELAS_BACKUP:
        linhas = db.query(modelo).all()
        serializadas = [_serializar_linha(x) for x in linhas]
        snapshot_tabelas[nome_tabela] = serializadas
        totais_tabelas[nome_tabela] = len(serializadas)

    payload_db = {
        "sistema": "SIGAD FCJA — Backup Completo Consistente (e-ARQ Brasil v2 — Seção 7.1)",
        "geradoEm": agora.isoformat(),
        "geradoPor": usuario_responsavel,
        "totais": totais_tabelas,
        "tabelas": snapshot_tabelas,
    }
    bytes_db = json.dumps(payload_db, ensure_ascii=False, indent=2).encode("utf-8")

    manifesto_arquivos: Dict[str, str] = {
        "database_snapshot.json": _sha256_bytes(bytes_db),
    }
    total_arquivos_fisicos = 0

    with zipfile.ZipFile(caminho_zip, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("database_snapshot.json", bytes_db)

        if os.path.isdir(pasta_arquivos):
            for root, _, files in os.walk(pasta_arquivos):
                for fname in sorted(files):
                    abs_path = os.path.join(root, fname)
                    rel_path = os.path.relpath(abs_path, pasta_arquivos).replace("\\", "/")
                    arcname = f"arquivos/{rel_path}"
                    zf.write(abs_path, arcname)
                    manifesto_arquivos[arcname] = _sha256_arquivo(abs_path)
                    total_arquivos_fisicos += 1

        manifesto_payload = {
            "algoritmo": "SHA-256",
            "geradoEm": agora.isoformat(),
            "geradoPor": usuario_responsavel,
            "totalArquivosFisicos": total_arquivos_fisicos,
            "totaisTabelas": totais_tabelas,
            "arquivos": manifesto_arquivos,
        }
        zf.writestr(
            "manifesto_sha256.json",
            json.dumps(manifesto_payload, ensure_ascii=False, indent=2).encode("utf-8"),
        )

    tamanho_zip = os.path.getsize(caminho_zip)
    hash_zip = _sha256_arquivo(caminho_zip)

    registrar_evento(
        db=db,
        categoria_evento="PRESERVACAO",
        tipo_evento="BACKUP_COMPLETO_SIGAD_7_1",
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="SUCESSO",
        hash_evidencia=hash_zip,
        ip_origem=ip_origem,
        detalhes=(
            f"[Requisitos 7.1.1 a 7.1.9 / 8.2.1] Backup completo consistente '{nome_zip}' gerado "
            f"({tamanho_zip} bytes | {total_arquivos_fisicos} arquivos físicos | "
            f"{totais_tabelas.get('documentos', 0)} documentos | {totais_tabelas.get('eventos_arquivisticos', 0)} eventos | "
            f"SHA-256: {hash_zip[:16]}...)."
        ),
    )
    db.commit()

    return {
        "sucesso": True,
        "nomeArquivo": nome_zip,
        "tamanhoBytes": tamanho_zip,
        "hashSha256": hash_zip,
        "totalArquivosFisicos": total_arquivos_fisicos,
        "totaisTabelas": totais_tabelas,
        "criadoEm": agora.strftime("%d/%m/%Y %H:%M:%S"),
    }


def listar_backups_sigad(pasta_dados: str) -> List[Dict[str, Any]]:
    pasta_bkp = _pasta_backups(pasta_dados)
    itens: List[Dict[str, Any]] = []
    for nome in sorted(os.listdir(pasta_bkp), reverse=True):
        if not nome.lower().endswith(".zip"):
            continue
        caminho = os.path.join(pasta_bkp, nome)
        if not os.path.isfile(caminho):
            continue
        stat = os.stat(caminho)
        criado_dt = datetime.fromtimestamp(stat.st_mtime)
        itens.append(
            {
                "nomeArquivo": nome,
                "tamanhoBytes": stat.st_size,
                "criadoEm": criado_dt.strftime("%d/%m/%Y %H:%M:%S"),
                "hashSha256": _sha256_arquivo(caminho),
            }
        )
    return itens


def restaurar_backup_sigad(
    db: Session,
    caminho_zip: str,
    pasta_arquivos: str,
    usuario_responsavel: str,
    papel_usuario: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisitos Obrigatórios e-ARQ Brasil v2 (7.1.4 a 7.1.9):
    Valida a integridade criptográfica (manifesto_sha256.json) do pacote de backup e restaura
    de forma consistente os registros do banco de dados e os arquivos físicos do repositório.
    """
    if not os.path.isfile(caminho_zip):
        raise HTTPException(status_code=404, detail="Arquivo de backup não encontrado.")

    hash_zip = _sha256_arquivo(caminho_zip)
    registros_restaurados = 0
    arquivos_restaurados = 0

    try:
        with zipfile.ZipFile(caminho_zip, "r") as zf:
            nomes_zip = set(zf.namelist())
            if "database_snapshot.json" not in nomes_zip or "manifesto_sha256.json" not in nomes_zip:
                raise HTTPException(
                    status_code=400,
                    detail="Pacote de backup inválido: faltam database_snapshot.json ou manifesto_sha256.json.",
                )

            manifesto = json.loads(zf.read("manifesto_sha256.json").decode("utf-8"))
            esperados: Dict[str, str] = manifesto.get("arquivos", {})

            # 1. Verificação de integridade SHA-256 antes da restauração (Req. 7.1.6)
            for nome_interno, hash_esperado in esperados.items():
                if nome_interno not in nomes_zip:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Backup corrompido: item '{nome_interno}' ausente no arquivo compactado.",
                    )
                hash_atual = _sha256_bytes(zf.read(nome_interno))
                if hash_atual != hash_esperado:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Violação de integridade SHA-256 no backup: '{nome_interno}' não confere com o manifesto.",
                    )

            # 2. Restauração de banco de dados (merge idempotente por chave primária)
            snapshot = json.loads(zf.read("database_snapshot.json").decode("utf-8"))
            tabelas_dados = snapshot.get("tabelas", {})

            for nome_tabela, modelo in TABELAS_BACKUP:
                linhas = tabelas_dados.get(nome_tabela, [])
                if not isinstance(linhas, list):
                    continue
                colunas_validas = {col.key for col in inspect(modelo).columns}
                for item in linhas:
                    if not isinstance(item, dict):
                        continue
                    filtrado = {k: v for k, v in item.items() if k in colunas_validas}
                    db.merge(modelo(**filtrado))
                    registros_restaurados += 1

            # 3. Restauração dos arquivos físicos do acervo
            for nome_interno in nomes_zip:
                if not nome_interno.startswith("arquivos/") or nome_interno.endswith("/"):
                    continue
                rel = nome_interno[len("arquivos/") :]
                partes = [p for p in rel.split("/") if p and p not in (".", "..")]
                if not partes:
                    continue
                destino = os.path.join(pasta_arquivos, *partes)
                os.makedirs(os.path.dirname(destino), exist_ok=True)
                with open(destino, "wb") as f_out:
                    f_out.write(zf.read(nome_interno))
                arquivos_restaurados += 1
    except HTTPException:
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=f"Falha ao restaurar pacote de backup: {exc}")

    registrar_evento(
        db=db,
        categoria_evento="PRESERVACAO",
        tipo_evento="RESTAURACAO_BACKUP_SIGAD_7_1",
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="ALERTA",
        hash_evidencia=hash_zip,
        ip_origem=ip_origem,
        detalhes=(
            f"[Requisitos 7.1.4 a 7.1.9] Restauração consistente concluída a partir de "
            f"'{os.path.basename(caminho_zip)}' (Integridade SHA-256 validada: {hash_zip[:16]}... | "
            f"{registros_restaurados} registros de banco e {arquivos_restaurados} arquivos físicos restaurados)."
        ),
    )
    db.commit()

    return {
        "sucesso": True,
        "arquivoRestaurado": os.path.basename(caminho_zip),
        "registrosRestaurados": registros_restaurados,
        "arquivosFisicosRestaurados": arquivos_restaurados,
        "hashSha256Validado": hash_zip,
        "mensagem": (
            f"Backup '{os.path.basename(caminho_zip)}' validado e restaurado com sucesso "
            f"({registros_restaurados} registros e {arquivos_restaurados} arquivos físicos)."
        ),
    }

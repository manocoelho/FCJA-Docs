import os
import re
import uuid
from datetime import datetime
from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from models.documento import DocumentoModel
from models.componente_digital import ComponenteDigitalModel
from models.usuario import UsuarioModel
from core.security import eh_hash_seguro, gerar_hash_senha
from services.fixidade_service import calcular_hash_sha256, identificar_formato_e_genero
from services.protocolo_service import gerar_numero_protocolo
from services.auditoria_service import registrar_evento


COLUNAS_NOVAS_DOCUMENTOS = [
    ("numero_protocolo", "VARCHAR(80) DEFAULT ''"),
    ("dossie_id", "VARCHAR(50) DEFAULT ''"),
    ("codigo_dossie", "VARCHAR(80) DEFAULT ''"),
    ("numero_volume", "INTEGER DEFAULT 1"),
    ("descricao", "VARCHAR(2000) DEFAULT ''"),
    ("autor", "VARCHAR(255) DEFAULT 'Fundação Casa de José Américo (FCJA)'"),
    ("redator", "VARCHAR(255) DEFAULT ''"),
    ("originador", "VARCHAR(255) DEFAULT ''"),
    ("destinatario", "VARCHAR(255) DEFAULT ''"),
    ("genero", "VARCHAR(100) DEFAULT 'Textual'"),
    ("status_documento", "VARCHAR(50) DEFAULT 'ORIGINAL'"),
    ("meio", "VARCHAR(50) DEFAULT 'DIGITAL'"),
    ("fase_arquivistica", "VARCHAR(50) DEFAULT 'CORRENTE'"),
    ("prazo_corrente_anos", "INTEGER DEFAULT 2"),
    ("prazo_intermediaria_anos", "INTEGER DEFAULT 3"),
    ("ano_destinacao_final", "INTEGER DEFAULT 2031"),
    ("destinacao_prevista", "VARCHAR(40) DEFAULT 'GUARDA_PERMANENTE'"),
    ("nivel_acesso", "VARCHAR(50) DEFAULT 'OSTENSIVO'"),
    ("hipotese_legal", "VARCHAR(255) DEFAULT ''"),
    ("previsao_desclassificacao", "VARCHAR(40) DEFAULT ''"),
    ("formato_mime", "VARCHAR(120) DEFAULT ''"),
    ("hash_sha256", "VARCHAR(64) DEFAULT ''"),
    ("fixidade_verificada", "INTEGER DEFAULT 1"),
    ("ultima_verificacao_fixidade", "VARCHAR(30) DEFAULT ''"),
    ("usuario_captura", "VARCHAR(100) DEFAULT 'sistema'"),
    ("pacote_sip_id", "VARCHAR(80) DEFAULT ''"),
    ("aip_uuid_archivematica", "VARCHAR(100) DEFAULT ''"),
    ("localizacao_fisica", "VARCHAR(500) DEFAULT ''"),
    ("suporte_fisico", "VARCHAR(120) DEFAULT ''"),
    ("quantidade_itens_fisicos", "VARCHAR(80) DEFAULT ''"),
    ("status_guarda_fisica", "VARCHAR(60) DEFAULT 'DISPONIVEL_ACERVO'"),
    ("detalhe_movimentacao_fisica", "VARCHAR(500) DEFAULT ''"),
    ("relacoes_json", "VARCHAR(4000) DEFAULT '[]'"),
    ("versao_atual", "VARCHAR(20) DEFAULT '1.0'"),
    ("historico_versoes_json", "VARCHAR(4000) DEFAULT '[]'"),
    ("assinaturas_json", "VARCHAR(4000) DEFAULT '[]'"),
    ("eh_copia_truncada", "INTEGER DEFAULT 0"),
    ("documento_original_id", "VARCHAR(50) DEFAULT ''"),
    ("motivo_tarjamento", "VARCHAR(500) DEFAULT ''"),
    ("origem_captura", "VARCHAR(60) DEFAULT 'UPLOAD_WEB'"),
    ("resolucao_dpi", "INTEGER DEFAULT 0"),
    ("largura_px", "INTEGER DEFAULT 0"),
    ("altura_px", "INTEGER DEFAULT 0"),
    ("largura_cm", "VARCHAR(20) DEFAULT ''"),
    ("altura_cm", "VARCHAR(20) DEFAULT ''"),
    ("dimensoes_fisicas", "VARCHAR(160) DEFAULT ''"),
    ("unidade_informacao", "VARCHAR(40) DEFAULT 'ARQUIVO'"),
    ("arranjo_no_id", "VARCHAR(50) DEFAULT ''"),
    ("codearq_referencia", "VARCHAR(255) DEFAULT ''"),
    ("caminho_arranjo", "VARCHAR(800) DEFAULT ''"),
    ("nivel_descricao", "VARCHAR(40) DEFAULT 'Item'"),
    ("data_documento_original", "VARCHAR(80) DEFAULT ''"),
    ("local_digitalizacao", "VARCHAR(255) DEFAULT 'Laboratório Digitalih / GONGD / GEDA — FCJA'"),
    ("pontos_acesso", "VARCHAR(500) DEFAULT ''"),
    ("estado_conservacao", "VARCHAR(160) DEFAULT 'Bom'"),
    ("direitos_autorais", "VARCHAR(255) DEFAULT 'Custódia FCJA — Lei nº 9.610/1998'"),
    ("setor_origem", "VARCHAR(160) DEFAULT ''"),
    ("higienizado_desmetalizado", "INTEGER DEFAULT 1"),
    ("profundidade_cor", "VARCHAR(60) DEFAULT ''"),
    ("modo_cor", "VARCHAR(60) DEFAULT ''"),
    ("compressao_matriz", "VARCHAR(80) DEFAULT ''"),
    ("perfil_cor_icc", "VARCHAR(120) DEFAULT ''"),
    ("software_captura", "VARCHAR(160) DEFAULT ''"),
    ("sistema_operacional_captura", "VARCHAR(100) DEFAULT ''"),
    ("sistema_iluminacao", "VARCHAR(160) DEFAULT 'Iluminação Planetária LED Controlada (Digitalih)'"),
    ("perfil_quadro2", "VARCHAR(80) DEFAULT ''"),
    ("data_modificacao_derivada", "VARCHAR(35) DEFAULT ''"),
    ("responsavel_modificacao_derivada", "VARCHAR(120) DEFAULT ''"),
    ("software_processamento_imagem", "VARCHAR(160) DEFAULT ''"),
    ("acesso_fisico_permitido", "VARCHAR(80) DEFAULT 'LIVRE_COM_SUPERVISAO'"),
    ("observacao_descritiva", "VARCHAR(1000) DEFAULT ''"),
    ("status_cq", "VARCHAR(40) DEFAULT 'PENDENTE_CQ'"),
    ("responsavel_cq", "VARCHAR(100) DEFAULT ''"),
    ("data_cq", "VARCHAR(35) DEFAULT ''"),
    ("conformidade_quadro2", "VARCHAR(40) DEFAULT ''"),
    ("checklist_cq_json", "VARCHAR(4000) DEFAULT '{}'"),
    ("observacoes_cq", "VARCHAR(1000) DEFAULT ''"),
    ("resolucao_cq", "VARCHAR(1000) DEFAULT ''"),
]

COLUNAS_NOVAS_COMPONENTES_DIGITAIS = [
    ("papel_componente", "VARCHAR(50) DEFAULT 'PRINCIPAL'"),
    ("descricao_componente", "VARCHAR(500) DEFAULT ''"),
]

COLUNAS_NOVAS_UNIDADES_ARQUIVAMENTO = [
    ("volumes_json", "TEXT"),
    ("processo_principal_id", "VARCHAR(50) DEFAULT ''"),
    ("codigo_processo_principal", "VARCHAR(80) DEFAULT ''"),
    ("tipo_vinculo_processo", "VARCHAR(30) DEFAULT ''"),
    ("historico_operacoes_json", "TEXT"),
]

COLUNAS_NOVAS_CONFIG_ARCHIVEMATICA = [
    ("url_storage_service", "VARCHAR(255) DEFAULT 'http://192.168.1.132:8000'"),
    ("usuario_storage_service", "VARCHAR(100) DEFAULT 'fcja_sigad'"),
    ("api_key_storage_service", "VARCHAR(255) DEFAULT ''"),
    ("caminho_relativo_transfer", "VARCHAR(255) DEFAULT '/'"),
    ("dip_marca_dagua_ativa", "INTEGER DEFAULT 1"),
    ("dip_marca_dagua_texto", "VARCHAR(255) DEFAULT 'ACERVO FUNDAÇÃO CASA DE JOSÉ AMÉRICO (FCJA)'"),
    ("dip_marca_dagua_posicao", "VARCHAR(40) DEFAULT 'DIAGONAL_CENTRAL'"),
    ("dip_marca_dagua_opacidade", "INTEGER DEFAULT 22"),
    ("dip_regua_escala_ativa", "INTEGER DEFAULT 1"),
    ("url_scanner_booktek5", "VARCHAR(255) DEFAULT 'http://192.168.1.50'"),
    ("fator_calibracao_omniscan", "VARCHAR(20) DEFAULT '1.000'"),
    ("fator_calibracao_booktek5", "VARCHAR(20) DEFAULT '1.000'"),
    ("fator_calibracao_czur", "VARCHAR(20) DEFAULT '1.000'"),
]

COLUNAS_NOVAS_PACOTES_SIP = [
    ("sip_uuid", "VARCHAR(100) DEFAULT ''"),
    ("rights_validado", "INTEGER DEFAULT 1"),
    ("status_transfer", "VARCHAR(50) DEFAULT 'PENDENTE'"),
    ("status_ingest", "VARCHAR(50) DEFAULT 'AGUARDANDO'"),
    ("status_storage", "VARCHAR(50) DEFAULT 'AGUARDANDO'"),
    ("microservice_atual", "VARCHAR(255) DEFAULT ''"),
    ("caminho_aip_storage", "VARCHAR(500) DEFAULT ''"),
    ("dip_gerado", "INTEGER DEFAULT 0"),
    ("caminho_dip_zip", "VARCHAR(500) DEFAULT ''"),
    ("arranjo_no_id", "VARCHAR(50) DEFAULT ''"),
    ("codearq_nivel", "VARCHAR(255) DEFAULT ''"),
    ("nome_transferencia", "VARCHAR(255) DEFAULT ''"),
    ("registro_entrada_accession", "VARCHAR(120) DEFAULT ''"),
    ("modo_normalizacao", "VARCHAR(60) DEFAULT 'PRESERVACAO_E_ACESSO'"),
]


def _limpar_nome_pasta(texto: str) -> str:
    return re.sub(r'[<>:"/\\|?*]', "_", texto or "")


def migrar_esquema_banco(engine: Engine) -> None:
    """
    Responsabilidade única: Garantir migração transparente e não-destrutiva das tabelas
    'documentos', 'usuarios', 'config_archivematica' e 'pacotes_sip_archivematica'
    tanto em MySQL quanto em SQLite.
    """
    inspetor = inspect(engine)

    if inspetor.has_table("documentos"):
        colunas_existentes = {col["name"] for col in inspetor.get_columns("documentos")}
        with engine.begin() as conn:
            for nome_coluna, definicao_sql in COLUNAS_NOVAS_DOCUMENTOS:
                if nome_coluna not in colunas_existentes:
                    try:
                        conn.execute(
                            text(f"ALTER TABLE documentos ADD COLUMN {nome_coluna} {definicao_sql}")
                        )
                        print(f"[MIGRACAO e-ARQ v2] Coluna adicionada em documentos: {nome_coluna}")
                    except Exception as exc:
                        print(f"[AVISO MIGRACAO] Nao foi possivel adicionar coluna {nome_coluna}: {exc}")

    if inspetor.has_table("config_archivematica"):
        colunas_cfg = {col["name"] for col in inspetor.get_columns("config_archivematica")}
        with engine.begin() as conn:
            for nome_coluna, definicao_sql in COLUNAS_NOVAS_CONFIG_ARCHIVEMATICA:
                if nome_coluna not in colunas_cfg:
                    try:
                        conn.execute(
                            text(f"ALTER TABLE config_archivematica ADD COLUMN {nome_coluna} {definicao_sql}")
                        )
                        print(f"[MIGRACAO ARCHIVEMATICA 1.18] Coluna adicionada em config_archivematica: {nome_coluna}")
                    except Exception as exc:
                        print(f"[AVISO MIGRACAO] Nao foi possivel adicionar coluna {nome_coluna}: {exc}")
            # Atualiza IP padrão antigo (192.168.1.20:62080) para o IP oficial da FCJA (192.168.1.132)
            try:
                conn.execute(
                    text(
                        "UPDATE config_archivematica "
                        "SET url_archivematica = 'http://192.168.1.132' "
                        "WHERE url_archivematica = 'http://192.168.1.20:62080' OR url_archivematica = ''"
                    )
                )
                conn.execute(
                    text(
                        "UPDATE config_archivematica "
                        "SET url_storage_service = 'http://192.168.1.132:8000' "
                        "WHERE url_storage_service IS NULL OR url_storage_service = ''"
                    )
                )
            except Exception:
                pass

    if inspetor.has_table("pacotes_sip_archivematica"):
        colunas_sip = {col["name"] for col in inspetor.get_columns("pacotes_sip_archivematica")}
        with engine.begin() as conn:
            for nome_coluna, definicao_sql in COLUNAS_NOVAS_PACOTES_SIP:
                if nome_coluna not in colunas_sip:
                    try:
                        conn.execute(
                            text(f"ALTER TABLE pacotes_sip_archivematica ADD COLUMN {nome_coluna} {definicao_sql}")
                        )
                        print(f"[MIGRACAO ARCHIVEMATICA 1.18] Coluna adicionada em pacotes_sip_archivematica: {nome_coluna}")
                    except Exception as exc:
                        print(f"[AVISO MIGRACAO] Nao foi possivel adicionar coluna {nome_coluna}: {exc}")

    if inspetor.has_table("componentes_digitais"):
        colunas_comp = {col["name"] for col in inspetor.get_columns("componentes_digitais")}
        with engine.begin() as conn:
            for nome_coluna, definicao_sql in COLUNAS_NOVAS_COMPONENTES_DIGITAIS:
                if nome_coluna not in colunas_comp:
                    try:
                        conn.execute(
                            text(f"ALTER TABLE componentes_digitais ADD COLUMN {nome_coluna} {definicao_sql}")
                        )
                        print(f"[MIGRACAO e-ARQ v2] Coluna adicionada em componentes_digitais: {nome_coluna}")
                    except Exception as exc:
                        print(f"[AVISO MIGRACAO] Nao foi possivel adicionar coluna {nome_coluna}: {exc}")

    if inspetor.has_table("unidades_arquivamento"):
        colunas_ua = {col["name"] for col in inspetor.get_columns("unidades_arquivamento")}
        with engine.begin() as conn:
            for nome_coluna, definicao_sql in COLUNAS_NOVAS_UNIDADES_ARQUIVAMENTO:
                if nome_coluna not in colunas_ua:
                    try:
                        conn.execute(
                            text(f"ALTER TABLE unidades_arquivamento ADD COLUMN {nome_coluna} {definicao_sql}")
                        )
                        print(f"[MIGRACAO e-ARQ v2] Coluna adicionada em unidades_arquivamento: {nome_coluna}")
                    except Exception as exc:
                        print(f"[AVISO MIGRACAO] Nao foi possivel adicionar coluna {nome_coluna}: {exc}")

    # Expande a coluna senha em MySQL caso tenha sido criada originalmente como VARCHAR(100)
    if inspetor.has_table("usuarios") and engine.dialect.name == "mysql":
        with engine.begin() as conn:
            try:
                conn.execute(text("ALTER TABLE usuarios MODIFY COLUMN senha VARCHAR(255)"))
            except Exception:
                pass


def migrar_senhas_e_papeis_usuarios(db: Session) -> None:
    """
    Responsabilidade única: Converter automaticamente senhas legadas em texto puro
    para hashes criptográficos PBKDF2-HMAC-SHA256 e garantir a presença dos perfis
    'arquivista' e 'auxiliar' no banco de dados.
    """
    arquivista = db.query(UsuarioModel).filter(UsuarioModel.login == "arquivista").first()
    auxiliar = db.query(UsuarioModel).filter(UsuarioModel.login == "auxiliar").first()
    alterou = False

    if not arquivista:
        db.add(
            UsuarioModel(
                login="arquivista",
                senha=gerar_hash_senha("1980"),
                nome="Arquivista SIGAD FCJA",
                papel="arquivista",
            )
        )
        alterou = True

    if not auxiliar:
        db.add(
            UsuarioModel(
                login="auxiliar",
                senha=gerar_hash_senha("1980"),
                nome="Auxiliar de Arquivo FCJA",
                papel="auxiliar",
            )
        )
        alterou = True

    usuarios = db.query(UsuarioModel).all()
    for user in usuarios:
        if user.senha and not eh_hash_seguro(user.senha):
            user.senha = gerar_hash_senha(user.senha)
            alterou = True

    if alterou:
        db.commit()


def sincronizar_legado_earq(db: Session, pasta_arquivos: str) -> None:
    """
    Responsabilidade única: Preencher retroativamente número de protocolo, hash SHA-256,
    formato MIME, temporalidade e ComponenteDigitalModel para documentos preexistentes.
    """
    from services.temporalidade_service import calcular_temporalidade_documento

    documentos = db.query(DocumentoModel).all()
    alterados = False
    agora_str = datetime.now().strftime("%d/%m/%Y %H:%M:%S")

    for doc in documentos:
        mudou_doc = False

        if not doc.numero_protocolo:
            doc.numero_protocolo = gerar_numero_protocolo(
                db=db,
                sigla=doc.sigla or "",
                nucleo=doc.nucleo or "",
                ano=doc.ano or 2026,
            )
            mudou_doc = True

        if not doc.autor:
            doc.autor = "Fundação Casa de José Américo (FCJA)"
            mudou_doc = True

        if not doc.status_documento:
            doc.status_documento = "ORIGINAL"
            mudou_doc = True

        if not doc.meio:
            doc.meio = "DIGITAL"
            mudou_doc = True

        if not doc.destinacao_prevista or not doc.ano_destinacao_final:
            calc = calcular_temporalidade_documento(
                db=db,
                ano_producao=doc.ano or 2026,
                codigo_classificacao=doc.codigo_classificacao or "",
                tipo_atividade=doc.tipo_atividade or "Atividade-Meio",
                categoria=doc.categoria or "",
            )
            doc.prazo_corrente_anos = calc["prazo_corrente_anos"]
            doc.prazo_intermediaria_anos = calc["prazo_intermediaria_anos"]
            doc.ano_destinacao_final = calc["ano_destinacao_final"]
            doc.destinacao_prevista = calc["destinacao_prevista"]
            doc.fase_arquivistica = calc["fase_arquivistica"]
            mudou_doc = True

        if not doc.nivel_acesso:
            doc.nivel_acesso = "OSTENSIVO"
            mudou_doc = True

        caminho_relativo = os.path.join(
            _limpar_nome_pasta(doc.nucleo),
            str(doc.ano),
            _limpar_nome_pasta(doc.categoria),
            _limpar_nome_pasta(doc.nome),
        )
        caminho_fisico = os.path.join(pasta_arquivos, caminho_relativo)

        if not doc.formato_mime or not doc.genero:
            mime, genero = identificar_formato_e_genero(caminho_fisico, doc.ext or "pdf")
            doc.formato_mime = mime
            doc.genero = genero
            mudou_doc = True

        if not doc.hash_sha256 and os.path.exists(caminho_fisico):
            doc.hash_sha256 = calcular_hash_sha256(caminho_fisico)
            doc.fixidade_verificada = 1
            doc.ultima_verificacao_fixidade = agora_str
            mudou_doc = True

        comp_existente = (
            db.query(ComponenteDigitalModel)
            .filter(ComponenteDigitalModel.documento_id == doc.id)
            .first()
        )
        if not comp_existente and doc.hash_sha256:
            novo_comp = ComponenteDigitalModel(
                id=str(uuid.uuid4()),
                documento_id=doc.id,
                ordem=1,
                nome_arquivo=doc.nome or "",
                ext=doc.ext or "",
                formato_mime=doc.formato_mime or "application/octet-stream",
                tamanho_bytes=doc.tamanho or 0,
                hash_sha256=doc.hash_sha256,
                algoritmo_hash="SHA-256",
                caminho_relativo=caminho_relativo.replace("\\", "/"),
                criado_em=agora_str,
                ultima_verificacao=agora_str,
                status_fixidade="INTEGRO",
            )
            db.add(novo_comp)
            mudou_doc = True

        if mudou_doc:
            alterados = True
            registrar_evento(
                db=db,
                categoria_evento="PRESERVACAO",
                tipo_evento="SANEAMENTO_METADADOS_EARQ",
                documento_id=doc.id,
                numero_protocolo=doc.numero_protocolo,
                usuario_responsavel="sistema (migração e-ARQ v2)",
                papel_usuario="sistema",
                resultado="SUCESSO",
                hash_evidencia=doc.hash_sha256 or "",
                detalhes=(
                    f"Documento '{doc.nome}' sincronizado com o modelo e-ARQ Brasil v2. "
                    f"Protocolo atribuído: {doc.numero_protocolo}. "
                    f"Fixidade SHA-256: {doc.hash_sha256 or 'arquivo físico não localizado'}."
                ),
            )

    if alterados:
        db.commit()

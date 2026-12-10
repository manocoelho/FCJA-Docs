import hashlib
import json
import os
import re
import shutil
import urllib.parse
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional
from fastapi import HTTPException, UploadFile
from sqlalchemy.orm import Session

from core.security import verificar_senha
from models.usuario import UsuarioModel
from models.documento import DocumentoModel
from models.componente_digital import ComponenteDigitalModel
from services.auditoria_service import registrar_evento
from services.componentes_fisico_service import (
    parse_relacoes_documento,
    vincular_relacao_entre_documentos,
)
from services.fixidade_service import calcular_hash_sha256, identificar_formato_e_genero
from services.protocolo_service import gerar_numero_protocolo


def _limpar_nome(texto: str) -> str:
    return re.sub(r'[<>:"/\\|?*]', "_", texto or "")


def parse_json_lista(raw: Optional[str]) -> List[Dict[str, Any]]:
    if not raw:
        return []
    try:
        val = json.loads(raw)
        return val if isinstance(val, list) else []
    except Exception:
        return []


def assinar_documento_eletronicamente(
    db: Session,
    doc: DocumentoModel,
    login_agente: str,
    nome_agente: str,
    papel_agente: str,
    senha_confirmacao: str,
    motivo_assinatura: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisitos e-ARQ Brasil v2 (7.8.1 a 7.8.3):
    Assinatura Eletrônica Cadastrada mediante Identificação e Senha.
    Revalida a senha do agente no banco (PBKDF2-HMAC-SHA256) e grava o selo criptográfico
    vinculado ao SHA-256 do documento naquele instante.
    """
    if not senha_confirmacao:
        raise HTTPException(
            status_code=400,
            detail="Informe sua senha de acesso para confirmar a Assinatura Eletrônica (e-ARQ 7.8.1).",
        )

    usuario = None
    if login_agente:
        usuario = db.query(UsuarioModel).filter(UsuarioModel.login == login_agente).first()
    if not usuario and nome_agente:
        usuario = db.query(UsuarioModel).filter(UsuarioModel.nome == nome_agente).first()

    if not usuario or not verificar_senha(senha_confirmacao, usuario.senha):
        registrar_evento(
            db=db,
            categoria_evento="PROCEDIMENTAL",
            tipo_evento="FALHA_ASSINATURA_ELETRONICA",
            documento_id=doc.id,
            numero_protocolo=doc.numero_protocolo or "",
            usuario_responsavel=nome_agente or login_agente or "sistema",
            papel_usuario=papel_agente,
            resultado="FALHA",
            ip_origem=ip_origem,
            detalhes=(
                f"[Requisito 7.8.1] Tentativa de assinatura eletrônica recusada por senha inválida "
                f"no documento '{doc.nome}' ({doc.numero_protocolo})."
            ),
        )
        db.commit()
        raise HTTPException(
            status_code=401,
            detail="Senha incorreta. A Assinatura Eletrônica exige revalidação da credencial pessoal do signatário.",
        )

    agora = datetime.now()
    ts_iso = agora.isoformat()
    data_hora_br = agora.strftime("%d/%m/%Y %H:%M:%S")
    hash_doc = doc.hash_sha256 or "SEM_BITSTREAM_FISICO"
    motivo_final = (motivo_assinatura or "Aprovação / Autenticação Arquivística").strip()

    selo_bruto = f"{doc.id}|{doc.numero_protocolo}|{hash_doc}|{usuario.login}|{ts_iso}|{motivo_final}"
    codigo_verificador = hashlib.sha256(selo_bruto.encode("utf-8")).hexdigest()[:16].upper()

    assinatura = {
        "id": str(uuid.uuid4()),
        "signatarioNome": usuario.nome,
        "signatarioLogin": usuario.login,
        "signatarioPapel": usuario.papel,
        "motivo": motivo_final,
        "dataHora": data_hora_br,
        "timestampIso": ts_iso,
        "versaoAssinada": getattr(doc, "versao_atual", "1.0") or "1.0",
        "hashDocumentoSha256": hash_doc,
        "codigoVerificador": codigo_verificador,
    }

    assinaturas = parse_json_lista(getattr(doc, "assinaturas_json", "[]"))
    assinaturas.append(assinatura)
    doc.assinaturas_json = json.dumps(assinaturas, ensure_ascii=False)

    registrar_evento(
        db=db,
        categoria_evento="PROCEDIMENTAL",
        tipo_evento="ASSINATURA_ELETRONICA_CADASTRADA",
        documento_id=doc.id,
        numero_protocolo=doc.numero_protocolo or "",
        usuario_responsavel=usuario.nome,
        papel_usuario=usuario.papel,
        resultado="SUCESSO",
        hash_evidencia=hash_doc,
        ip_origem=ip_origem,
        detalhes=(
            f"[Requisitos 7.8.1 a 7.8.3] Documento '{doc.nome}' (v{assinatura['versaoAssinada']}) "
            f"assinado eletronicamente por {usuario.nome} (@{usuario.login} — {usuario.papel}). "
            f"Código Verificador: {codigo_verificador} | Motivo: {motivo_final}."
        ),
    )
    db.commit()

    return {
        "sucesso": True,
        "assinatura": assinatura,
        "assinaturas": assinaturas,
        "mensagem": f"Documento assinado eletronicamente! Código verificador: {codigo_verificador}.",
    }


def _incrementar_versao(versao_atual: str) -> str:
    try:
        major = int(str(versao_atual or "1.0").split(".")[0])
        return f"{major + 1}.0"
    except Exception:
        return "2.0"


def criar_nova_versao_documento(
    db: Session,
    doc: DocumentoModel,
    upload_file: UploadFile,
    nota_versao: str,
    promover_para_original: bool,
    pasta_arquivos: str,
    base_url: str,
    usuario_responsavel: str,
    papel_usuario: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisitos e-ARQ Brasil v2 (2.1.16, 6.2.1 e 6.2.2 — Controle de Versões):
    Preserva a versão anterior de forma imutável (em pasta versoes_<id>/) com seu SHA-256
    e substitui o componente ativo pela nova versão (v2.0, v3.0...), permitindo evoluir
    MINUTA para ORIGINAL mantendo histórico integral.
    """
    nota_limpa = (nota_versao or "").strip()
    if len(nota_limpa) < 5:
        raise HTTPException(
            status_code=400,
            detail="Informe uma nota/justificativa da nova versão (mínimo 5 caracteres).",
        )

    versao_antiga = getattr(doc, "versao_atual", "1.0") or "1.0"
    nova_versao = _incrementar_versao(versao_antiga)
    agora = datetime.now()
    data_hora_str = agora.strftime("%d/%m/%Y %H:%M:%S")

    nucleo_limpo = _limpar_nome(doc.nucleo or "FCJA")
    categoria_limpa = _limpar_nome(doc.categoria or "Geral")
    ano_doc = doc.ano or agora.year

    # 1. Arquiva o binário da versão anterior na subpasta de histórico de versões
    caminho_atual = os.path.join(
        pasta_arquivos, nucleo_limpo, str(ano_doc), categoria_limpa, _limpar_nome(doc.nome)
    )
    pasta_versoes = os.path.join(
        pasta_arquivos, nucleo_limpo, str(ano_doc), categoria_limpa, f"versoes_{doc.id[:8]}"
    )
    os.makedirs(pasta_versoes, exist_ok=True)

    nome_arq_antigo = f"v{versao_antiga}_{_limpar_nome(doc.nome)}"
    caminho_versao_antiga = os.path.join(pasta_versoes, nome_arq_antigo)
    rel_versao_antiga = (
        f"{nucleo_limpo}/{ano_doc}/{categoria_limpa}/versoes_{doc.id[:8]}/{nome_arq_antigo}"
    )
    url_versao_antiga = ""
    if os.path.isfile(caminho_atual):
        shutil.copy2(caminho_atual, caminho_versao_antiga)
        url_versao_antiga = f"{base_url.rstrip('/')}/arquivos/{urllib.parse.quote(rel_versao_antiga)}"

    historico = parse_json_lista(getattr(doc, "historico_versoes_json", "[]"))
    historico.insert(
        0,
        {
            "versao": versao_antiga,
            "nomeArquivo": doc.nome,
            "statusDocumento": doc.status_documento or "ORIGINAL",
            "hashSha256": doc.hash_sha256 or "",
            "tamanhoBytes": doc.tamanho or 0,
            "url": url_versao_antiga,
            "arquivadaEm": data_hora_str,
            "arquivadaPor": usuario_responsavel,
            "notaSubstituicao": nota_limpa,
        },
    )

    # 2. Grava o novo binário como versão vigente
    nome_novo_upload = upload_file.filename or doc.nome
    ext_nova = nome_novo_upload.rsplit(".", 1)[-1].lower() if "." in nome_novo_upload else (doc.ext or "pdf")
    ext_compativel = ext_nova if ext_nova in ("pdf", "xlsx", "docx", "tiff") else (doc.ext or "pdf")

    subpasta_atual = os.path.join(pasta_arquivos, nucleo_limpo, str(ano_doc), categoria_limpa)
    os.makedirs(subpasta_atual, exist_ok=True)
    with open(caminho_atual, "wb") as buf:
        shutil.copyfileobj(upload_file.file, buf)

    tamanho_novo = os.path.getsize(caminho_atual)
    hash_novo = calcular_hash_sha256(caminho_atual)
    mime_novo, genero_novo = identificar_formato_e_genero(caminho_atual, ext_nova)

    status_anterior = doc.status_documento or "ORIGINAL"
    doc.versao_atual = nova_versao
    doc.historico_versoes_json = json.dumps(historico, ensure_ascii=False)
    doc.ext = ext_compativel
    doc.formato_mime = mime_novo
    doc.genero = genero_novo
    doc.tamanho = tamanho_novo
    doc.hash_sha256 = hash_novo
    doc.fixidade_verificada = 1
    doc.ultima_verificacao_fixidade = data_hora_str
    if promover_para_original and status_anterior == "MINUTA":
        doc.status_documento = "ORIGINAL"

    comp = (
        db.query(ComponenteDigitalModel)
        .filter(
            ComponenteDigitalModel.documento_id == doc.id,
            ComponenteDigitalModel.ordem == 1,
        )
        .first()
    )
    if comp:
        comp.ext = ext_compativel
        comp.formato_mime = mime_novo
        comp.tamanho_bytes = tamanho_novo
        comp.hash_sha256 = hash_novo
        comp.ultima_verificacao = data_hora_str
        comp.status_fixidade = "INTEGRO"

    registrar_evento(
        db=db,
        categoria_evento="CICLO_VIDA",
        tipo_evento="EMISSAO_NOVA_VERSAO_DOCUMENTO",
        documento_id=doc.id,
        numero_protocolo=doc.numero_protocolo or "",
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="SUCESSO",
        hash_evidencia=hash_novo,
        ip_origem=ip_origem,
        detalhes=(
            f"[Requisitos 2.1.16 / 6.2.2] Nova versão v{nova_versao} emitida para '{doc.nome}' "
            f"(substituindo v{versao_antiga} preservada no histórico | Status: {status_anterior} -> {doc.status_documento} | "
            f"SHA-256 v{nova_versao}: {hash_novo[:16]}...). Nota: {nota_limpa}"
        ),
    )
    db.commit()

    return {
        "sucesso": True,
        "documentoId": doc.id,
        "versaoAnterior": versao_antiga,
        "versaoAtual": nova_versao,
        "statusDocumento": doc.status_documento,
        "hashSha256": hash_novo,
        "historicoVersoes": historico,
        "mensagem": f"Versão v{nova_versao} registrada! A versão anterior v{versao_antiga} foi preservada no histórico.",
    }


def _gerar_pdf_tarjado_minimo(linhas_texto: List[str]) -> bytes:
    """Gera um PDF 1.4 A4 válido e autocontido para a Cópia Truncada LGPD sem dependências externas."""
    def esc_pdf(s: str) -> str:
        latin = s.encode("latin-1", errors="replace").decode("latin-1")
        return latin.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    comandos = ["BT", "/F1 10 Tf", "50 790 Td", "14 TL"]
    for idx, linha in enumerate(linhas_texto[:48]):
        if idx == 0:
            comandos.append(f"({esc_pdf(linha[:95])}) Tj")
        else:
            comandos.append(f"T* ({esc_pdf(linha[:95])}) Tj")
    comandos.append("ET")
    stream = "\n".join(comandos).encode("latin-1")

    objs = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
        f"4 0 obj << /Length {len(stream)} >> stream\n".encode("ascii") + stream + b"\nendstream endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    out.extend(
        f"trailer << /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )
    return bytes(out)


def produzir_copia_truncada_lgpd(
    db: Session,
    doc_original: DocumentoModel,
    termos_ocultar: str,
    motivo_tarjamento: str,
    upload_tarjado: Optional[UploadFile],
    pasta_arquivos: str,
    base_url: str,
    usuario_responsavel: str,
    papel_usuario: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisitos Obrigatórios e-ARQ Brasil v2 (7.12.5 a 7.12.9 — Produção de Cópia Truncada / Tarjamento LGPD):
    Produz uma cópia ostensiva tarjada ocultando dados pessoais sensíveis (LGPD) ou trechos sigilosos,
    mantendo o documento original 100% intacto e vinculando a cópia truncada ao original.
    """
    motivo_limpo = (motivo_tarjamento or "").strip()
    if len(motivo_limpo) < 8:
        raise HTTPException(
            status_code=400,
            detail="Informe a fundamentação legal/LGPD do tarjamento (mínimo 8 caracteres).",
        )

    lista_termos = [t.strip() for t in re.split(r"[,;\n]+", termos_ocultar or "") if t.strip()]

    def aplicar_tarja(texto: str) -> str:
        res = texto or ""
        for termo in lista_termos:
            res = re.sub(re.escape(termo), "[TARJADO - LGPD]", res, flags=re.IGNORECASE)
        return res

    agora = datetime.now()
    data_str = agora.strftime("%d/%m/%Y")
    hora_str = agora.strftime("%H:%M:%S")
    data_hora_str = f"{data_str} {hora_str}"
    ano_doc = doc_original.ano or agora.year

    base_nome = os.path.splitext(doc_original.nome or "documento")[0]
    ext_final = "pdf"
    if upload_tarjado is not None and upload_tarjado.filename:
        ext_up = upload_tarjado.filename.rsplit(".", 1)[-1].lower() if "." in upload_tarjado.filename else "pdf"
        ext_final = ext_up if ext_up in ("pdf", "xlsx", "docx", "tiff") else "pdf"

    nome_truncado = f"{base_nome}_COPIA_TRUNCADA_LGPD.{ext_final}"
    nucleo_limpo = _limpar_nome(doc_original.nucleo or "FCJA")
    categoria_limpa = _limpar_nome(doc_original.categoria or "Relatório")
    nome_limpo = _limpar_nome(nome_truncado)

    subpasta = os.path.join(pasta_arquivos, nucleo_limpo, str(ano_doc), categoria_limpa)
    os.makedirs(subpasta, exist_ok=True)
    caminho_fisico = os.path.join(subpasta, nome_limpo)

    descricao_tarjada = aplicar_tarja(doc_original.descricao or "")

    if upload_tarjado is not None and upload_tarjado.filename:
        with open(caminho_fisico, "wb") as buf:
            shutil.copyfileobj(upload_tarjado.file, buf)
    else:
        linhas_pdf = [
            "FUNDACAO CASA DE JOSE AMERICO (FCJA) - SIGAD e-ARQ BRASIL v2",
            "COPIA TRUNCADA / TARJADA PARA ACESSO PUBLICO (LGPD / LAI - Reqs. 7.12.5 a 7.12.9)",
            "==============================================================================",
            f"Documento Original (NUP): {doc_original.numero_protocolo or doc_original.id}",
            f"Titulo Original         : {aplicar_tarja(doc_original.nome or '')}",
            f"Nivel Original          : {doc_original.nivel_acesso or 'RESTRITO_LGPD'} (Mantido intacto no SIGAD)",
            f"Nivel desta Copia       : OSTENSIVO (Acesso Publico Liberado apos Tarjamento)",
            f"Data / Hora da Emissao  : {data_hora_str}",
            f"Agente Responsavel      : {usuario_responsavel} ({papel_usuario})",
            "------------------------------------------------------------------------------",
            f"Fundamentacao / Motivo do Tarjamento: {motivo_limpo}",
            f"Quantidade de Trechos/Dados Ocultados: {len(lista_termos)} termo(s) sensivel(is) suprimido(s)",
            "------------------------------------------------------------------------------",
            "DESCRICAO / CONTEUDO OSTENSIVO APOS TARJAMENTO:",
            descricao_tarjada or "(Conteudo sensivel suprimido conforme fundamentacao LGPD acima.)",
            "------------------------------------------------------------------------------",
            f"Fixidade SHA-256 do Original: {doc_original.hash_sha256 or 'N/A'}",
        ]
        with open(caminho_fisico, "wb") as f_pdf:
            f_pdf.write(_gerar_pdf_tarjado_minimo(linhas_pdf))

    tamanho_bytes = os.path.getsize(caminho_fisico)
    hash_sha256 = calcular_hash_sha256(caminho_fisico)
    mime_type, genero_doc = identificar_formato_e_genero(caminho_fisico, ext_final)
    caminho_relativo = f"{nucleo_limpo}/{ano_doc}/{categoria_limpa}/{nome_limpo}"
    url_nova = f"{base_url.rstrip('/')}/arquivos/{urllib.parse.quote(caminho_relativo)}"

    novo_id = str(uuid.uuid4())
    novo_nup = gerar_numero_protocolo(
        db=db,
        sigla=doc_original.sigla or "",
        nucleo=doc_original.nucleo or "",
        ano=ano_doc,
    )

    copia_doc = DocumentoModel(
        id=novo_id,
        numero_protocolo=novo_nup,
        dossie_id=doc_original.dossie_id or "",
        codigo_dossie=doc_original.codigo_dossie or "",
        numero_volume=getattr(doc_original, "numero_volume", 1) or 1,
        tipo_atividade=doc_original.tipo_atividade or "Atividade-Meio",
        codigo_classificacao=doc_original.codigo_classificacao or "",
        descricao_codigo=doc_original.descricao_codigo or "",
        nome=nome_truncado,
        descricao=(
            f"[CÓPIA TRUNCADA LGPD do NUP {doc_original.numero_protocolo}] "
            f"{descricao_tarjada} (Motivo do tarjamento: {motivo_limpo})"
        ).strip(),
        ext=ext_final,
        categoria=doc_original.categoria or "Relatório",
        ano=ano_doc,
        nucleo=doc_original.nucleo or "",
        sigla=doc_original.sigla or "",
        upload=data_str,
        hora=hora_str,
        url=url_nova,
        tamanho=tamanho_bytes,
        autor=doc_original.autor or "Fundação Casa de José Américo (FCJA)",
        genero=genero_doc,
        status_documento="COPIA_TRUNCADA",
        meio="DIGITAL",
        fase_arquivistica=doc_original.fase_arquivistica or "CORRENTE",
        prazo_corrente_anos=doc_original.prazo_corrente_anos or 2,
        prazo_intermediaria_anos=doc_original.prazo_intermediaria_anos or 3,
        ano_destinacao_final=doc_original.ano_destinacao_final or (ano_doc + 5),
        destinacao_prevista=doc_original.destinacao_prevista or "GUARDA_PERMANENTE",
        nivel_acesso="OSTENSIVO",
        hipotese_legal="",
        formato_mime=mime_type,
        hash_sha256=hash_sha256,
        fixidade_verificada=1,
        ultima_verificacao_fixidade=data_hora_str,
        usuario_captura=usuario_responsavel,
        eh_copia_truncada=1,
        documento_original_id=doc_original.id,
        motivo_tarjamento=motivo_limpo,
        versao_atual="1.0",
        relacoes_json="[]",
    )
    db.add(copia_doc)

    comp = ComponenteDigitalModel(
        id=str(uuid.uuid4()),
        documento_id=novo_id,
        ordem=1,
        papel_componente="PRINCIPAL",
        descricao_componente=f"Cópia Truncada / Tarjada LGPD derivada de {doc_original.numero_protocolo}",
        nome_arquivo=nome_truncado,
        ext=ext_final,
        formato_mime=mime_type,
        tamanho_bytes=tamanho_bytes,
        hash_sha256=hash_sha256,
        algoritmo_hash="SHA-256",
        caminho_relativo=caminho_relativo,
        criado_em=data_hora_str,
        ultima_verificacao=data_hora_str,
        status_fixidade="INTEGRO",
    )
    db.add(comp)
    db.flush()

    # Cria vínculo bidirecional entre a Cópia Truncada e o Documento Original (Req. 7.12.7)
    vincular_relacao_entre_documentos(
        db=db,
        doc_origem_id=novo_id,
        doc_alvo_id=doc_original.id,
        tipo_relacao="VERSAO_DE",
        nota_relacao=f"Cópia Truncada / Tarjada (LGPD): {motivo_limpo}",
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        ip_origem=ip_origem,
    )

    registrar_evento(
        db=db,
        categoria_evento="CICLO_VIDA",
        tipo_evento="PRODUCAO_COPIA_TRUNCADA_LGPD",
        documento_id=doc_original.id,
        numero_protocolo=doc_original.numero_protocolo or "",
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="SUCESSO",
        hash_evidencia=hash_sha256,
        ip_origem=ip_origem,
        detalhes=(
            f"[Requisitos 7.12.5 a 7.12.9] Cópia Truncada/Tarjada (OSTENSIVO) emitida sob protocolo {novo_nup} "
            f"a partir do documento original '{doc_original.nome}' ({doc_original.numero_protocolo}), "
            f"mantido intacto. Motivo LGPD: {motivo_limpo}."
        ),
    )
    db.commit()

    return {
        "sucesso": True,
        "copiaId": novo_id,
        "numeroProtocolo": novo_nup,
        "nome": nome_truncado,
        "url": url_nova,
        "hashSha256": hash_sha256,
        "mensagem": f"Cópia Truncada (LGPD) criada sob NUP {novo_nup} com acesso OSTENSIVO!",
    }

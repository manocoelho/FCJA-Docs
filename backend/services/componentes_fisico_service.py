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

from models.documento import DocumentoModel
from models.componente_digital import ComponenteDigitalModel
from models.dossie import UnidadeArquivamentoModel
from services.auditoria_service import registrar_evento
from services.fixidade_service import (
    calcular_hash_sha256,
    identificar_formato_e_genero,
    verificar_fixidade_arquivo,
)
from services.protocolo_service import gerar_numero_protocolo
from services.temporalidade_service import calcular_temporalidade_documento


TIPOS_RELACAO_INVERSA = {
    "COMPLEMENTA": "COMPLEMENTADO_POR",
    "COMPLEMENTADO_POR": "COMPLEMENTA",
    "RESPONDE_A": "RESPONDIDO_POR",
    "RESPONDIDO_POR": "RESPONDE_A",
    "SUBSTITUI": "SUBSTITUIDO_POR",
    "SUBSTITUIDO_POR": "SUBSTITUI",
    "VERSAO_DE": "POSSUI_VERSAO",
    "POSSUI_VERSAO": "VERSAO_DE",
    "REFERENCIA": "REFERENCIADO_POR",
    "REFERENCIADO_POR": "REFERENCIA",
}


def _limpar_nome_pasta(texto: str) -> str:
    return re.sub(r'[<>:"/\\|?*]', "_", texto or "")


def parse_relacoes_documento(raw_json: Optional[str]) -> List[Dict[str, Any]]:
    if not raw_json:
        return []
    try:
        dados = json.loads(raw_json)
        return dados if isinstance(dados, list) else []
    except Exception:
        return []


def serializar_componente(comp: ComponenteDigitalModel, base_url: str) -> Dict[str, Any]:
    rel = (comp.caminho_relativo or "").replace("\\", "/").lstrip("/")
    url_comp = f"{base_url.rstrip('/')}/arquivos/{urllib.parse.quote(rel)}" if rel else ""
    return {
        "id": comp.id,
        "documentoId": comp.documento_id,
        "ordem": comp.ordem or 1,
        "papelComponente": getattr(comp, "papel_componente", "") or ("PRINCIPAL" if (comp.ordem or 1) == 1 else "ANEXO"),
        "descricaoComponente": getattr(comp, "descricao_componente", "") or "",
        "nomeArquivo": comp.nome_arquivo or "",
        "ext": comp.ext or "",
        "formatoMime": comp.formato_mime or "application/octet-stream",
        "tamanhoBytes": comp.tamanho_bytes or 0,
        "hashSha256": comp.hash_sha256 or "",
        "algoritmoHash": comp.algoritmo_hash or "SHA-256",
        "caminhoRelativo": rel,
        "url": url_comp,
        "criadoEm": comp.criado_em or "",
        "ultimaVerificacao": comp.ultima_verificacao or "",
        "statusFixidade": comp.status_fixidade or "INTEGRO",
    }


def listar_componentes_documento(db: Session, doc_id: str, base_url: str) -> List[Dict[str, Any]]:
    componentes = (
        db.query(ComponenteDigitalModel)
        .filter(ComponenteDigitalModel.documento_id == doc_id)
        .order_by(ComponenteDigitalModel.ordem.asc())
        .all()
    )
    return [serializar_componente(c, base_url) for c in componentes]


def adicionar_componente_digital_documento(
    db: Session,
    doc: DocumentoModel,
    upload_file: UploadFile,
    nome_customizado: str,
    papel_componente: str,
    descricao_componente: str,
    pasta_arquivos: str,
    base_url: str,
    usuario_responsavel: str,
    papel_usuario: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisitos Obrigatórios e-ARQ Brasil v2 (2.1.3, 2.1.19 e 2.4.3):
    Adiciona um novo componente digital (anexo, planilha complementar, matriz fotográfica ou
    representação digitalizada) a um Documento Arquivístico existente, mantendo um único NUP.
    Se o documento era 'NAO_DIGITAL', promove-o automaticamente para 'HIBRIDO'.
    """
    existentes = (
        db.query(ComponenteDigitalModel)
        .filter(ComponenteDigitalModel.documento_id == doc.id)
        .order_by(ComponenteDigitalModel.ordem.asc())
        .all()
    )
    nova_ordem = (max((c.ordem or 1) for c in existentes) + 1) if existentes else 1

    nome_base = (nome_customizado or upload_file.filename or f"anexo_{nova_ordem}.pdf").strip()
    ext = nome_base.rsplit(".", 1)[-1].lower() if "." in nome_base else "pdf"
    nome_limpo = _limpar_nome_pasta(nome_base)

    nucleo_limpo = _limpar_nome_pasta(doc.nucleo or "FCJA")
    categoria_limpa = _limpar_nome_pasta(doc.categoria or "Geral")
    ano_doc = doc.ano or datetime.now().year

    if nova_ordem == 1 and not doc.url:
        subpasta = os.path.join(pasta_arquivos, nucleo_limpo, str(ano_doc), categoria_limpa)
        nome_disco = nome_limpo
        caminho_relativo = f"{nucleo_limpo}/{ano_doc}/{categoria_limpa}/{nome_disco}"
    else:
        pasta_anexos = f"componentes_{doc.id[:8]}"
        subpasta = os.path.join(
            pasta_arquivos, nucleo_limpo, str(ano_doc), categoria_limpa, pasta_anexos
        )
        nome_disco = f"{nova_ordem:02d}_{nome_limpo}"
        caminho_relativo = f"{nucleo_limpo}/{ano_doc}/{categoria_limpa}/{pasta_anexos}/{nome_disco}"

    os.makedirs(subpasta, exist_ok=True)
    caminho_fisico = os.path.join(subpasta, nome_disco)
    with open(caminho_fisico, "wb") as buffer:
        shutil.copyfileobj(upload_file.file, buffer)

    tamanho_bytes = os.path.getsize(caminho_fisico)
    hash_sha256 = calcular_hash_sha256(caminho_fisico)
    formato_mime, genero_comp = identificar_formato_e_genero(caminho_fisico, ext)

    agora = datetime.now()
    data_hora_str = agora.strftime("%d/%m/%Y %H:%M:%S")

    papel_comp = (papel_componente or ("PRINCIPAL" if nova_ordem == 1 else "ANEXO")).upper().strip()
    if papel_comp not in ("PRINCIPAL", "ANEXO", "REPRESENTACAO_DIGITAL"):
        papel_comp = "ANEXO"

    novo_comp = ComponenteDigitalModel(
        id=str(uuid.uuid4()),
        documento_id=doc.id,
        ordem=nova_ordem,
        papel_componente=papel_comp,
        descricao_componente=(descricao_componente or "").strip(),
        nome_arquivo=nome_base,
        ext=ext,
        formato_mime=formato_mime,
        tamanho_bytes=tamanho_bytes,
        hash_sha256=hash_sha256,
        algoritmo_hash="SHA-256",
        caminho_relativo=caminho_relativo,
        criado_em=data_hora_str,
        ultima_verificacao=data_hora_str,
        status_fixidade="INTEGRO",
    )
    db.add(novo_comp)

    # Atualiza metadados consolidados do documento pai (e promove NAO_DIGITAL -> HIBRIDO conforme 2.4.3)
    meio_anterior = (doc.meio or "DIGITAL").upper()
    if meio_anterior == "NAO_DIGITAL":
        doc.meio = "HIBRIDO"

    if not doc.url:
        doc.url = f"{base_url.rstrip('/')}/arquivos/{urllib.parse.quote(caminho_relativo)}"
        doc.ext = ext if ext in ("pdf", "xlsx", "docx", "tiff") else "pdf"
        doc.formato_mime = formato_mime
        doc.genero = genero_comp
        doc.hash_sha256 = hash_sha256
        doc.fixidade_verificada = 1
        doc.ultima_verificacao_fixidade = data_hora_str

    doc.tamanho = sum((c.tamanho_bytes or 0) for c in existentes) + tamanho_bytes

    registrar_evento(
        db=db,
        categoria_evento="PRESERVACAO",
        tipo_evento="CALCULO_HASH_COMPONENTE_DIGITAL",
        documento_id=doc.id,
        numero_protocolo=doc.numero_protocolo or "",
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="SUCESSO",
        hash_evidencia=hash_sha256,
        ip_origem=ip_origem,
        detalhes=(
            f"[Requisito 2.1.3 / 2.1.19] Fixidade PREMIS calculada para o Componente #{nova_ordem} "
            f"('{nome_base}', papel={papel_comp}, {formato_mime}, {tamanho_bytes} bytes, SHA-256={hash_sha256[:16]}...)."
        ),
    )

    registrar_evento(
        db=db,
        categoria_evento="CICLO_VIDA",
        tipo_evento="VINCULACAO_COMPONENTE_DIGITAL",
        documento_id=doc.id,
        numero_protocolo=doc.numero_protocolo or "",
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="SUCESSO",
        hash_evidencia=hash_sha256,
        ip_origem=ip_origem,
        detalhes=(
            f"[Requisito 2.1.3 / 2.1.19] Componente digital #{nova_ordem} ('{nome_base}' — {papel_comp}) "
            f"incorporado ao documento '{doc.nome}' ({doc.numero_protocolo}). Meio atual: {doc.meio}."
        ),
    )
    db.commit()

    return {
        "sucesso": True,
        "componente": serializar_componente(novo_comp, base_url),
        "meioDocumento": doc.meio,
        "tamanhoTotalDocumento": doc.tamanho,
        "totalComponentes": len(existentes) + 1,
    }


def remover_componente_digital_anexo(
    db: Session,
    doc: DocumentoModel,
    componente_id: str,
    justificativa: str,
    pasta_arquivos: str,
    usuario_responsavel: str,
    papel_usuario: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    comp = (
        db.query(ComponenteDigitalModel)
        .filter(
            ComponenteDigitalModel.id == componente_id,
            ComponenteDigitalModel.documento_id == doc.id,
        )
        .first()
    )
    if not comp:
        raise HTTPException(status_code=404, detail="Componente digital não encontrado neste documento.")

    todos = (
        db.query(ComponenteDigitalModel)
        .filter(ComponenteDigitalModel.documento_id == doc.id)
        .order_by(ComponenteDigitalModel.ordem.asc())
        .all()
    )
    if (comp.ordem or 1) == 1 and (doc.meio or "DIGITAL").upper() == "DIGITAL" and len(todos) == 1:
        raise HTTPException(
            status_code=400,
            detail="O componente digital principal único não pode ser removido isoladamente. Utilize a Eliminação Controlada com Termo de Eliminação.",
        )

    just_limpa = (justificativa or "").strip()
    if (doc.status_documento or "ORIGINAL").upper() != "MINUTA" and len(just_limpa) < 8:
        raise HTTPException(
            status_code=400,
            detail="Informe uma justificativa técnica (mínimo 8 caracteres) para desvincular/remover o componente complementar.",
        )

    caminho_abs = os.path.join(
        pasta_arquivos, *(p for p in (comp.caminho_relativo or "").replace("\\", "/").split("/") if p)
    )
    if os.path.isfile(caminho_abs):
        try:
            os.remove(caminho_abs)
        except OSError:
            pass

    nome_comp = comp.nome_arquivo
    hash_comp = comp.hash_sha256
    ordem_comp = comp.ordem
    db.delete(comp)

    restantes = [c for c in todos if c.id != componente_id]
    for idx, c_rest in enumerate(restantes, start=1):
        c_rest.ordem = idx

    doc.tamanho = sum((c.tamanho_bytes or 0) for c in restantes)
    if not restantes and (doc.meio or "").upper() == "HIBRIDO":
        doc.meio = "NAO_DIGITAL"
        doc.url = ""
        doc.hash_sha256 = ""

    registrar_evento(
        db=db,
        categoria_evento="CICLO_VIDA",
        tipo_evento="REMOCAO_COMPONENTE_ANEXO",
        documento_id=doc.id,
        numero_protocolo=doc.numero_protocolo or "",
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="ALERTA",
        hash_evidencia=hash_comp or "",
        ip_origem=ip_origem,
        detalhes=(
            f"Componente digital complementar #{ordem_comp} ('{nome_comp}') removido do documento "
            f"'{doc.nome}' ({doc.numero_protocolo}). Justificativa: {just_limpa or 'Ajuste em minuta'}."
        ),
    )
    db.commit()

    return {
        "sucesso": True,
        "meioDocumento": doc.meio,
        "tamanhoTotalDocumento": doc.tamanho,
        "totalComponentes": len(restantes),
    }


def verificar_fixidade_todos_componentes(
    db: Session,
    doc: DocumentoModel,
    caminho_fisico_padrao: str,
    pasta_arquivos: str,
) -> Dict[str, Any]:
    """
    Verifica a fixidade SHA-256 de todos os componentes digitais (1..N) do documento,
    respeitando documentos puramente físicos ('NAO_DIGITAL') que não possuem bitstream.
    """
    agora_str = datetime.now().strftime("%d/%m/%Y %H:%M:%S")
    componentes = (
        db.query(ComponenteDigitalModel)
        .filter(ComponenteDigitalModel.documento_id == doc.id)
        .order_by(ComponenteDigitalModel.ordem.asc())
        .all()
    )

    if (doc.meio or "DIGITAL").upper() == "NAO_DIGITAL" and not componentes:
        doc.fixidade_verificada = 1
        doc.ultima_verificacao_fixidade = agora_str
        return {
            "integro": True,
            "status_fixidade": "SUPORTE_FISICO_NAO_DIGITAL",
            "hash_registrado": "",
            "hash_calculado": "",
            "verificado_em": agora_str,
            "mensagem": (
                f"Documento não digital (físico) localizado em '{doc.localizacao_fisica or 'Acervo Físico FCJA'}' "
                "(isento de bitstream SHA-256; metadados íntegros)."
            ),
            "componentesVerificados": 0,
        }

    if not componentes:
        res = verificar_fixidade_arquivo(caminho_fisico_padrao, doc.hash_sha256 or "")
        if res["status_fixidade"] == "HASH_INICIALIZADO":
            doc.hash_sha256 = res["hash_calculado"]
        doc.fixidade_verificada = 1 if res["integro"] else 0
        doc.ultima_verificacao_fixidade = res["verificado_em"]
        res["componentesVerificados"] = 1
        return res

    todos_integros = True
    mensagens = []
    hash_principal_calc = doc.hash_sha256 or ""
    status_geral = "INTEGRO"

    for comp in componentes:
        rel_parts = [p for p in (comp.caminho_relativo or "").replace("\\", "/").split("/") if p]
        caminho_comp = os.path.join(pasta_arquivos, *rel_parts) if rel_parts else caminho_fisico_padrao
        if not os.path.isfile(caminho_comp) and (comp.ordem or 1) == 1:
            caminho_comp = caminho_fisico_padrao

        res_c = verificar_fixidade_arquivo(caminho_comp, comp.hash_sha256 or "")
        comp.ultima_verificacao = res_c["verificado_em"]
        comp.status_fixidade = "INTEGRO" if res_c["integro"] else res_c["status_fixidade"]

        if (comp.ordem or 1) == 1:
            hash_principal_calc = res_c["hash_calculado"] or comp.hash_sha256 or ""
            if res_c["status_fixidade"] == "HASH_INICIALIZADO":
                doc.hash_sha256 = hash_principal_calc
                comp.hash_sha256 = hash_principal_calc

        if not res_c["integro"]:
            todos_integros = False
            status_geral = res_c["status_fixidade"]
            mensagens.append(f"Comp. #{comp.ordem} ({comp.nome_arquivo}): {res_c['status_fixidade']}")

    doc.fixidade_verificada = 1 if todos_integros else 0
    doc.ultima_verificacao_fixidade = agora_str

    return {
        "integro": todos_integros,
        "status_fixidade": status_geral,
        "hash_registrado": doc.hash_sha256 or "",
        "hash_calculado": hash_principal_calc,
        "verificado_em": agora_str,
        "mensagem": (
            f"Todos os {len(componentes)} componente(s) digital(is) do documento estão 100% íntegros (SHA-256)."
            if todos_integros
            else "Divergência detectada: " + "; ".join(mensagens)
        ),
        "componentesVerificados": len(componentes),
    }


def vincular_relacao_entre_documentos(
    db: Session,
    doc_origem_id: str,
    doc_alvo_id: str,
    tipo_relacao: str,
    nota_relacao: str,
    usuario_responsavel: str,
    papel_usuario: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisitos e-ARQ Brasil v2 (Metadado 1.29 Relação entre Documentos e Req. 12.1.21 / dc.relation):
    Cria referência cruzada bidirecional entre dois documentos arquivísticos do acervo.
    """
    if doc_origem_id == doc_alvo_id:
        raise HTTPException(status_code=400, detail="Um documento não pode ser vinculado a si mesmo.")

    doc_origem = db.query(DocumentoModel).filter(DocumentoModel.id == doc_origem_id).first()
    doc_alvo = db.query(DocumentoModel).filter(DocumentoModel.id == doc_alvo_id).first()
    if not doc_origem or not doc_alvo:
        raise HTTPException(status_code=404, detail="Documento de origem ou destino não encontrado.")

    tipo_limpo = (tipo_relacao or "REFERENCIA").upper().strip()
    if tipo_limpo not in TIPOS_RELACAO_INVERSA:
        tipo_limpo = "REFERENCIA"
    tipo_inverso = TIPOS_RELACAO_INVERSA[tipo_limpo]
    agora_data = datetime.now().strftime("%d/%m/%Y %H:%M")

    rel_origem = [r for r in parse_relacoes_documento(doc_origem.relacoes_json) if r.get("documentoId") != doc_alvo.id]
    rel_origem.append(
        {
            "documentoId": doc_alvo.id,
            "numeroProtocolo": doc_alvo.numero_protocolo or "",
            "nome": doc_alvo.nome or "",
            "tipoRelacao": tipo_limpo,
            "nota": (nota_relacao or "").strip(),
            "registradoEm": agora_data,
        }
    )
    doc_origem.relacoes_json = json.dumps(rel_origem, ensure_ascii=False)

    rel_alvo = [r for r in parse_relacoes_documento(doc_alvo.relacoes_json) if r.get("documentoId") != doc_origem.id]
    rel_alvo.append(
        {
            "documentoId": doc_origem.id,
            "numeroProtocolo": doc_origem.numero_protocolo or "",
            "nome": doc_origem.nome or "",
            "tipoRelacao": tipo_inverso,
            "nota": (nota_relacao or "").strip(),
            "registradoEm": agora_data,
        }
    )
    doc_alvo.relacoes_json = json.dumps(rel_alvo, ensure_ascii=False)

    registrar_evento(
        db=db,
        categoria_evento="PROCEDIMENTAL",
        tipo_evento="RELACAO_CRUZADA_DOCUMENTOS",
        documento_id=doc_origem.id,
        numero_protocolo=doc_origem.numero_protocolo or "",
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="SUCESSO",
        ip_origem=ip_origem,
        detalhes=(
            f"[Metadado e-ARQ 1.29 / dc.relation] Relação '{tipo_limpo}' estabelecida entre "
            f"'{doc_origem.numero_protocolo or doc_origem.nome}' e '{doc_alvo.numero_protocolo or doc_alvo.nome}'."
        ),
    )
    db.commit()

    return {"sucesso": True, "relacoes": rel_origem}


def remover_relacao_entre_documentos(
    db: Session,
    doc_origem_id: str,
    doc_alvo_id: str,
    usuario_responsavel: str,
    papel_usuario: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    doc_origem = db.query(DocumentoModel).filter(DocumentoModel.id == doc_origem_id).first()
    doc_alvo = db.query(DocumentoModel).filter(DocumentoModel.id == doc_alvo_id).first()
    if not doc_origem:
        raise HTTPException(status_code=404, detail="Documento não encontrado.")

    rel_origem = [
        r for r in parse_relacoes_documento(doc_origem.relacoes_json) if r.get("documentoId") != doc_alvo_id
    ]
    doc_origem.relacoes_json = json.dumps(rel_origem, ensure_ascii=False)

    if doc_alvo:
        rel_alvo = [
            r for r in parse_relacoes_documento(doc_alvo.relacoes_json) if r.get("documentoId") != doc_origem_id
        ]
        doc_alvo.relacoes_json = json.dumps(rel_alvo, ensure_ascii=False)

    registrar_evento(
        db=db,
        categoria_evento="PROCEDIMENTAL",
        tipo_evento="REMOCAO_RELACAO_DOCUMENTAL",
        documento_id=doc_origem.id,
        numero_protocolo=doc_origem.numero_protocolo or "",
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="SUCESSO",
        ip_origem=ip_origem,
        detalhes=f"Referência cruzada removida do documento {doc_origem.numero_protocolo or doc_origem.nome}.",
    )
    db.commit()
    return {"sucesso": True, "relacoes": rel_origem}



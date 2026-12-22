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


def capturar_documento_fisico_ou_hibrido(
    db: Session,
    dados: Dict[str, Any],
    upload_file: Optional[UploadFile],
    pasta_arquivos: str,
    base_url: str,
    usuario_responsavel: str,
    papel_usuario: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisitos Obrigatórios e-ARQ Brasil v2 (2.4.1 a 2.4.4, 3.4.1 a 3.4.3 e 5.5.1 a 5.5.9):
    Registra no SIGAD documentos de meio 'NAO_DIGITAL' (físicos: manuscritos, fotografias em papel,
    partituras, caixas, sem exigir arquivo binário) ou 'HIBRIDO' (suporte físico + componente digital),
    atribuindo NUP, classificação PCD, temporalidade TTD e Localização Física obrigatória.
    """
    meio = (dados.get("meio") or "NAO_DIGITAL").upper().strip()
    if meio not in ("NAO_DIGITAL", "HIBRIDO"):
        meio = "NAO_DIGITAL"

    localizacao_fisica = (dados.get("localizacao_fisica") or "").strip()
    if len(localizacao_fisica) < 4:
        raise HTTPException(
            status_code=400,
            detail=(
                "Requisito Obrigatório e-ARQ Brasil v2 (2.4.1 / 5.5.1): Para documentos não digitais "
                "(físicos) ou híbridos, é obrigatório informar a Localização Física no acervo "
                "(ex.: Sala, Estante, Prateleira, Caixa-Arquivo)."
            ),
        )

    nome = (dados.get("nome") or "").strip()
    if not nome:
        raise HTTPException(status_code=400, detail="Informe o título/identificação do documento físico ou híbrido.")

    nucleo = dados.get("nucleo") or "Fundação Casa de José Américo (FCJA)"
    sigla = dados.get("sigla") or ""
    categoria = dados.get("categoria") or "Manuscrito / Documento Físico"
    ano = int(dados.get("ano") or datetime.now().year)
    tipo_atividade = dados.get("tipo_atividade") or "Atividade-Fim"
    codigo_classificacao = dados.get("codigo_classificacao") or "FIM.100.01.001"
    descricao_codigo = dados.get("descricao_codigo") or ""

    doc_id = str(uuid.uuid4())
    agora = datetime.now()
    data_upload = agora.strftime("%d/%m/%Y")
    hora_upload = agora.strftime("%H:%M:%S")
    data_hora_str = f"{data_upload} {hora_upload}"

    numero_protocolo = gerar_numero_protocolo(db=db, sigla=sigla, nucleo=nucleo, ano=ano)
    calc_ttd = calcular_temporalidade_documento(
        db=db,
        ano_producao=ano,
        codigo_classificacao=codigo_classificacao,
        tipo_atividade=tipo_atividade,
        categoria=categoria,
    )

    dossie_vinculado = None
    dossie_id_limpo = str(dados.get("dossie_id") or "").strip()
    if dossie_id_limpo and dossie_id_limpo not in ("AVULSO", "NaN", "null", "None"):
        dossie_vinculado = (
            db.query(UnidadeArquivamentoModel)
            .filter(UnidadeArquivamentoModel.id == dossie_id_limpo)
            .first()
        )

    dossie_id_final = dossie_vinculado.id if dossie_vinculado else ""
    codigo_dossie_final = dossie_vinculado.codigo_dossie if dossie_vinculado else ""
    volume_alvo = (dossie_vinculado.volume_atual or 1) if dossie_vinculado else 1

    url_nova = ""
    tamanho_bytes = 0
    hash_sha256 = ""
    formato_mime = "physical/non-digital"
    genero_doc = dados.get("genero") or "Textual"
    ext_final = "pdf"

    if upload_file is not None and upload_file.filename:
        meio = "HIBRIDO"
        ext_arq = (
            upload_file.filename.rsplit(".", 1)[-1].lower()
            if "." in upload_file.filename
            else "pdf"
        )
        ext_final = ext_arq if ext_arq in ("pdf", "xlsx", "docx", "tiff") else "pdf"
        nucleo_limpo = _limpar_nome_pasta(nucleo)
        categoria_limpa = _limpar_nome_pasta(categoria)
        nome_limpo = _limpar_nome_pasta(
            nome if nome.lower().endswith(f".{ext_arq}") else f"{nome}.{ext_arq}"
        )
        subpasta = os.path.join(pasta_arquivos, nucleo_limpo, str(ano), categoria_limpa)
        os.makedirs(subpasta, exist_ok=True)
        caminho_fisico = os.path.join(subpasta, nome_limpo)
        with open(caminho_fisico, "wb") as buf:
            shutil.copyfileobj(upload_file.file, buf)

        tamanho_bytes = os.path.getsize(caminho_fisico)
        hash_sha256 = calcular_hash_sha256(caminho_fisico)
        formato_mime, genero_doc = identificar_formato_e_genero(caminho_fisico, ext_arq)
        caminho_relativo = f"{nucleo_limpo}/{ano}/{categoria_limpa}/{nome_limpo}"
        url_nova = f"{base_url.rstrip('/')}/arquivos/{urllib.parse.quote(caminho_relativo)}"

    novo_doc = DocumentoModel(
        id=doc_id,
        numero_protocolo=numero_protocolo,
        dossie_id=dossie_id_final,
        codigo_dossie=codigo_dossie_final,
        numero_volume=volume_alvo,
        tipo_atividade=tipo_atividade,
        codigo_classificacao=codigo_classificacao,
        descricao_codigo=descricao_codigo,
        nome=nome,
        descricao=(dados.get("descricao") or "").strip(),
        ext=ext_final,
        categoria=categoria,
        ano=ano,
        nucleo=nucleo,
        sigla=sigla,
        upload=data_upload,
        hora=hora_upload,
        url=url_nova,
        tamanho=tamanho_bytes,
        autor=dados.get("autor") or "Fundação Casa de José Américo (FCJA)",
        genero=genero_doc,
        status_documento=dados.get("status_documento") or "ORIGINAL",
        meio=meio,
        fase_arquivistica=calc_ttd["fase_arquivistica"],
        prazo_corrente_anos=calc_ttd["prazo_corrente_anos"],
        prazo_intermediaria_anos=calc_ttd["prazo_intermediaria_anos"],
        ano_destinacao_final=calc_ttd["ano_destinacao_final"],
        destinacao_prevista=calc_ttd["destinacao_prevista"],
        nivel_acesso=dados.get("nivel_acesso") or "OSTENSIVO",
        hipotese_legal=(dados.get("hipotese_legal") or "").strip(),
        formato_mime=formato_mime,
        hash_sha256=hash_sha256,
        fixidade_verificada=1,
        ultima_verificacao_fixidade=data_hora_str,
        usuario_captura=usuario_responsavel,
        localizacao_fisica=localizacao_fisica,
        suporte_fisico=(dados.get("suporte_fisico") or "Papel").strip(),
        quantidade_itens_fisicos=(dados.get("quantidade_itens_fisicos") or "1 item físico").strip(),
        status_guarda_fisica="DISPONIVEL_ACERVO",
        detalhe_movimentacao_fisica="",
        relacoes_json="[]",
    )
    db.add(novo_doc)

    if hash_sha256 and url_nova:
        comp = ComponenteDigitalModel(
            id=str(uuid.uuid4()),
            documento_id=doc_id,
            ordem=1,
            papel_componente="REPRESENTACAO_DIGITAL",
            descricao_componente="Representação digital vinculada ao suporte físico (Documento Híbrido)",
            nome_arquivo=upload_file.filename or nome,
            ext=ext_final,
            formato_mime=formato_mime,
            tamanho_bytes=tamanho_bytes,
            hash_sha256=hash_sha256,
            algoritmo_hash="SHA-256",
            caminho_relativo=caminho_relativo,
            criado_em=data_hora_str,
            ultima_verificacao=data_hora_str,
            status_fixidade="INTEGRO",
        )
        db.add(comp)

    registrar_evento(
        db=db,
        categoria_evento="CICLO_VIDA",
        tipo_evento="CAPTURA_DOCUMENTO_FISICO_HIBRIDO",
        documento_id=doc_id,
        numero_protocolo=numero_protocolo,
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="SUCESSO",
        hash_evidencia=hash_sha256,
        ip_origem=ip_origem,
        detalhes=(
            f"[Requisitos 2.4.1 / 3.4.1 / 5.5.1] Documento '{nome}' ({meio}) registrado sob NUP {numero_protocolo}. "
            f"Localização Física: '{localizacao_fisica}' | Suporte: '{novo_doc.suporte_fisico}' "
            f"({novo_doc.quantidade_itens_fisicos}) | Classe: {codigo_classificacao} | "
            f"Destinação TTD: {calc_ttd['destinacao_prevista']} ({calc_ttd['ano_destinacao_final']})."
        ),
    )
    db.commit()

    return {
        "sucesso": True,
        "id": doc_id,
        "numeroProtocolo": numero_protocolo,
        "dossieId": dossie_id_final,
        "codigoDossie": codigo_dossie_final,
        "numeroVolume": volume_alvo,
        "nome": nome,
        "ext": ext_final,
        "categoria": categoria,
        "ano": ano,
        "nucleo": nucleo,
        "sigla": sigla,
        "upload": data_upload,
        "hora": hora_upload,
        "url": url_nova,
        "tamanho": tamanho_bytes,
        "meio": meio,
        "localizacaoFisica": localizacao_fisica,
        "suporteFisico": novo_doc.suporte_fisico,
        "quantidadeItensFisicos": novo_doc.quantidade_itens_fisicos,
        "statusGuardaFisica": novo_doc.status_guarda_fisica,
        "hashSha256": hash_sha256,
        "formatoMime": formato_mime,
        "genero": genero_doc,
        "descricao": novo_doc.descricao,
        "autor": novo_doc.autor,
        "statusDocumento": novo_doc.status_documento,
        "faseArquivistica": calc_ttd["fase_arquivistica"],
        "prazoCorrenteAnos": calc_ttd["prazo_corrente_anos"],
        "prazoIntermediariaAnos": calc_ttd["prazo_intermediaria_anos"],
        "anoDestinacaoFinal": calc_ttd["ano_destinacao_final"],
        "destinacaoPrevista": calc_ttd["destinacao_prevista"],
        "nivelAcesso": novo_doc.nivel_acesso,
        "hipoteseLegal": novo_doc.hipotese_legal,
        "fixidadeVerificada": True,
        "ultimaVerificacaoFixidade": data_hora_str,
        "totalComponentes": 1 if hash_sha256 else 0,
    }


def registrar_movimentacao_fisica_documento(
    db: Session,
    doc: DocumentoModel,
    acao: str,
    localizacao_fisica: str,
    solicitante: str,
    finalidade: str,
    prazo_devolucao: str,
    usuario_responsavel: str,
    papel_usuario: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisitos Obrigatórios e-ARQ Brasil v2 (5.5.3 a 5.5.5):
    Controla a localização topográfica, retirada/empréstimo para consulta ou conservação/restauração
    e devolução ao depósito de documentos não digitais (físicos) e híbridos.
    """
    acao_limpa = (acao or "ATUALIZAR_LOCALIZACAO").upper().strip()
    agora_str = datetime.now().strftime("%d/%m/%Y %H:%M")

    if localizacao_fisica and localizacao_fisica.strip():
        doc.localizacao_fisica = localizacao_fisica.strip()

    if acao_limpa in ("EMPRESTIMO_CONSULTA", "ENVIO_RESTAURACAO"):
        if not (solicitante or "").strip():
            raise HTTPException(
                status_code=400,
                detail="Informe o nome do solicitante / setor recebedor para registrar a retirada física do acervo.",
            )
        doc.status_guarda_fisica = (
            "EMPRESTADO_CONSULTA" if acao_limpa == "EMPRESTIMO_CONSULTA" else "EM_RESTAURACAO"
        )
        doc.detalhe_movimentacao_fisica = (
            f"Retirado por: {solicitante.strip()} | Finalidade: {(finalidade or 'Consulta interna').strip()} | "
            f"Previsão de devolução: {(prazo_devolucao or 'Não informada').strip()} | Em: {agora_str}"
        )
    elif acao_limpa == "DEVOLUCAO_ACERVO":
        doc.status_guarda_fisica = "DISPONIVEL_ACERVO"
        doc.detalhe_movimentacao_fisica = f"Devolvido ao depósito em {agora_str} por {usuario_responsavel}."
    else:
        if not doc.localizacao_fisica:
            raise HTTPException(status_code=400, detail="Informe a localização física do documento.")
        if (doc.meio or "DIGITAL").upper() == "DIGITAL":
            doc.meio = "HIBRIDO"

    registrar_evento(
        db=db,
        categoria_evento="PROCEDIMENTAL",
        tipo_evento=f"CONTROLE_ACERVO_FISICO_{acao_limpa}",
        documento_id=doc.id,
        numero_protocolo=doc.numero_protocolo or "",
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="SUCESSO",
        ip_origem=ip_origem,
        detalhes=(
            f"[Requisito 5.5.3 a 5.5.5] Movimentação/Topografia física ({acao_limpa}) para '{doc.nome}' "
            f"({doc.numero_protocolo}): Status='{doc.status_guarda_fisica}', "
            f"Localização='{doc.localizacao_fisica}'. {doc.detalhe_movimentacao_fisica}"
        ),
    )
    db.commit()

    return {
        "sucesso": True,
        "documentoId": doc.id,
        "meio": doc.meio,
        "localizacaoFisica": doc.localizacao_fisica,
        "statusGuardaFisica": doc.status_guarda_fisica,
        "detalheMovimentacaoFisica": doc.detalhe_movimentacao_fisica,
    }

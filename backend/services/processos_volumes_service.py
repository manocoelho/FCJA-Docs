import json
import uuid
from datetime import datetime
from typing import Any, Dict, List
from fastapi import HTTPException
from sqlalchemy.orm import Session

from models.dossie import UnidadeArquivamentoModel
from models.documento import DocumentoModel
from services.auditoria_service import registrar_evento
from services.protocolo_service import extrair_sigla_curta


def _gerar_codigo_novo_processo(db: Session, sigla_nucleo: str, nucleo: str, ano: int) -> str:
    sigla_curta = extrair_sigla_curta(sigla_nucleo, nucleo)
    ano_valido = ano if (ano and ano > 1900) else datetime.now().year
    prefixo = f"DOSSIE.FCJA.{sigla_curta}.{ano_valido}."
    existentes = (
        db.query(UnidadeArquivamentoModel.codigo_dossie)
        .filter(UnidadeArquivamentoModel.codigo_dossie.like(f"{prefixo}%"))
        .all()
    )
    maior = 0
    for (cod,) in existentes:
        if cod and cod.startswith(prefixo):
            sufixo = cod[len(prefixo) :]
            if sufixo.isdigit():
                maior = max(maior, int(sufixo))
    return f"{prefixo}{maior + 1:04d}"


def obter_historico_operacoes(dossie: UnidadeArquivamentoModel) -> List[Dict[str, Any]]:
    raw = getattr(dossie, "historico_operacoes_json", "") or ""
    if not raw:
        return []
    try:
        dados = json.loads(raw)
        return dados if isinstance(dados, list) else []
    except Exception:
        return []


def _adicionar_termo_operacao(dossie: UnidadeArquivamentoModel, termo: Dict[str, Any]) -> None:
    hist = obter_historico_operacoes(dossie)
    hist.insert(0, termo)
    dossie.historico_operacoes_json = json.dumps(hist, ensure_ascii=False)


def obter_volumes_normalizados(
    dossie: UnidadeArquivamentoModel,
    docs_vinculados: List[DocumentoModel],
) -> List[Dict[str, Any]]:
    """
    Requisitos Obrigatórios e-ARQ Brasil v2 (5.4.4 a 5.4.9):
    Retorna a lista de volumes do Dossiê/Processo enriquecida com a contagem real de peças
    em cada volume.
    """
    vol_atual = dossie.volume_atual or 1
    contagem_por_vol: Dict[int, int] = {}
    for doc in docs_vinculados:
        nv = getattr(doc, "numero_volume", 1) or 1
        contagem_por_vol[nv] = contagem_por_vol.get(nv, 0) + 1

    raw = getattr(dossie, "volumes_json", "") or ""
    volumes: List[Dict[str, Any]] = []
    if raw:
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                volumes = parsed
        except Exception:
            volumes = []

    if not volumes:
        for num in range(1, vol_atual + 1):
            eh_ultimo = num == vol_atual
            status_vol = (
                "ENCERRADO"
                if (not eh_ultimo or dossie.status_dossie != "ABERTO")
                else "ABERTO"
            )
            volumes.append(
                {
                    "numero": num,
                    "status": status_vol,
                    "dataAbertura": dossie.data_abertura or datetime.now().strftime("%d/%m/%Y"),
                    "dataEncerramento": dossie.data_encerramento if status_vol == "ENCERRADO" else "",
                    "responsavelAbertura": dossie.responsavel_abertura or "sistema",
                    "responsavelEncerramento": "",
                    "termoEncerramento": "",
                }
            )

    for v in volumes:
        num_v = int(v.get("numero", 1))
        v["quantidadePecas"] = contagem_por_vol.get(num_v, 0)
        if dossie.status_dossie != "ABERTO":
            v["status"] = "ENCERRADO"

    return volumes


def abrir_novo_volume_processo(
    db: Session,
    dossie_id: str,
    observacao_termo: str,
    usuario_responsavel: str,
    papel_usuario: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisitos Obrigatórios e-ARQ Brasil v2 (5.4.4 a 5.4.9):
    Encerra automaticamente o volume atual (impedindo a inclusão de novas peças nele)
    e abre o próximo volume sequencial (Vol. N+1).
    """
    dossie = (
        db.query(UnidadeArquivamentoModel)
        .filter(UnidadeArquivamentoModel.id == dossie_id)
        .first()
    )
    if not dossie:
        raise HTTPException(status_code=404, detail="Dossiê/Processo não encontrado.")

    if dossie.status_dossie != "ABERTO":
        raise HTTPException(
            status_code=400,
            detail=(
                f"Não é possível abrir novo volume: a unidade '{dossie.codigo_dossie}' "
                f"encontra-se com status '{dossie.status_dossie}'."
            ),
        )

    docs_vinculados = (
        db.query(DocumentoModel).filter(DocumentoModel.dossie_id == dossie.id).all()
    )
    volumes = obter_volumes_normalizados(dossie, docs_vinculados)
    vol_anterior = dossie.volume_atual or 1
    novo_numero = vol_anterior + 1
    agora_data = datetime.now().strftime("%d/%m/%Y")
    agora_hora = datetime.now().strftime("%H:%M")

    pecas_vol_anterior = sum(
        1 for x in docs_vinculados if (getattr(x, "numero_volume", 1) or 1) == vol_anterior
    )
    termo_texto = (
        (observacao_termo or "").strip()
        or f"Encerramento formal do Volume {vol_anterior} contendo {pecas_vol_anterior} peça(s) e abertura imediata do Volume {novo_numero}."
    )

    for v in volumes:
        if int(v.get("numero", 1)) == vol_anterior:
            v["status"] = "ENCERRADO"
            v["dataEncerramento"] = agora_data
            v["responsavelEncerramento"] = usuario_responsavel
            v["termoEncerramento"] = termo_texto

    volumes.append(
        {
            "numero": novo_numero,
            "status": "ABERTO",
            "dataAbertura": agora_data,
            "dataEncerramento": "",
            "responsavelAbertura": usuario_responsavel,
            "responsavelEncerramento": "",
            "termoEncerramento": "",
            "quantidadePecas": 0,
        }
    )

    dossie.volume_atual = novo_numero
    dossie.volumes_json = json.dumps(volumes, ensure_ascii=False)

    _adicionar_termo_operacao(
        dossie,
        {
            "id": str(uuid.uuid4()),
            "codigoEvento": "VOL_ENCERRAMENTO_ABERTURA",
            "rotulo": f"Encerramento do Vol. {vol_anterior} e Abertura do Vol. {novo_numero}",
            "dataHora": f"{agora_data} {agora_hora}",
            "responsavel": usuario_responsavel,
            "justificativa": termo_texto,
        },
    )

    registrar_evento(
        db=db,
        categoria_evento="PROCEDIMENTAL",
        tipo_evento="ABERTURA_NOVO_VOLUME_DOSSIE",
        numero_protocolo=dossie.codigo_dossie,
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="SUCESSO",
        ip_origem=ip_origem,
        detalhes=(
            f"[Requisitos 5.4.4 a 5.4.9] Volume {vol_anterior} encerrado ({pecas_vol_anterior} peças) "
            f"e Volume {novo_numero} aberto na unidade '{dossie.codigo_dossie} — {dossie.titulo}'. "
            f"Termo: {termo_texto}"
        ),
    )
    db.commit()

    return {
        "sucesso": True,
        "codigoDossie": dossie.codigo_dossie,
        "volumeEncerrado": vol_anterior,
        "volumeAtual": novo_numero,
        "volumes": volumes,
    }


def anexar_ou_apensar_processo(
    db: Session,
    dossie_principal_id: str,
    dossie_alvo_id: str,
    tipo_operacao: str,  # ANEXACAO | APENSACAO
    justificativa: str,
    usuario_responsavel: str,
    papel_usuario: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisitos Obrigatórios e-ARQ Brasil v2 (5.3.5 e Eventos EPROC4 / EPROC5):
    - ANEXACAO (EPROC4): Juntada definitiva e irreversível de processo acessório ao principal.
    - APENSACAO (EPROC5): Juntada provisória de processo acessório ao principal sem perda de autonomia.
    """
    if dossie_principal_id == dossie_alvo_id:
        raise HTTPException(status_code=400, detail="Uma unidade não pode ser anexada/apensada a si mesma.")

    just_limpa = (justificativa or "").strip()
    if len(just_limpa) < 8:
        raise HTTPException(
            status_code=400,
            detail="É obrigatório informar a justificativa formal (mínimo 8 caracteres) para a operação de juntada entre processos.",
        )

    principal = db.query(UnidadeArquivamentoModel).filter(UnidadeArquivamentoModel.id == dossie_principal_id).first()
    acessorio = db.query(UnidadeArquivamentoModel).filter(UnidadeArquivamentoModel.id == dossie_alvo_id).first()
    if not principal or not acessorio:
        raise HTTPException(status_code=404, detail="Processo principal ou acessório não localizado.")

    if principal.status_dossie != "ABERTO":
        raise HTTPException(
            status_code=400,
            detail=f"O processo principal '{principal.codigo_dossie}' precisa estar ABERTO para receber Anexação ou Apensação.",
        )
    if (getattr(acessorio, "tipo_vinculo_processo", "") or "") == "ANEXADO":
        raise HTTPException(
            status_code=400,
            detail=f"O processo '{acessorio.codigo_dossie}' já foi anexado definitivamente a outro processo.",
        )

    op = (tipo_operacao or "APENSACAO").upper().strip()
    eh_anexacao = op == "ANEXACAO"
    agora_str = datetime.now().strftime("%d/%m/%Y %H:%M")

    acessorio.processo_principal_id = principal.id
    acessorio.codigo_processo_principal = principal.codigo_dossie
    acessorio.tipo_vinculo_processo = "ANEXADO" if eh_anexacao else "APENSADO"
    if eh_anexacao:
        acessorio.status_dossie = "ANEXADO"
        acessorio.data_encerramento = datetime.now().strftime("%d/%m/%Y")

    cod_ev = "EPROC4" if eh_anexacao else "EPROC5"
    rotulo_op = (
        f"[{cod_ev}] Juntada Definitiva por Anexação de {acessorio.codigo_dossie} ao principal {principal.codigo_dossie}"
        if eh_anexacao
        else f"[{cod_ev}] Juntada Provisória por Apensação de {acessorio.codigo_dossie} ao principal {principal.codigo_dossie}"
    )

    termo = {
        "id": str(uuid.uuid4()),
        "codigoEvento": cod_ev,
        "rotulo": rotulo_op,
        "dataHora": agora_str,
        "responsavel": usuario_responsavel,
        "justificativa": just_limpa,
    }
    _adicionar_termo_operacao(principal, termo)
    _adicionar_termo_operacao(acessorio, termo)

    registrar_evento(
        db=db,
        categoria_evento="PROCEDIMENTAL",
        tipo_evento=f"JUNTADA_POR_{'ANEXACAO_EPROC4' if eh_anexacao else 'APENSACAO_EPROC5'}",
        numero_protocolo=principal.codigo_dossie,
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="SUCESSO",
        ip_origem=ip_origem,
        detalhes=f"{rotulo_op}. Justificativa: {just_limpa}",
    )
    db.commit()

    return {
        "sucesso": True,
        "codigoEvento": cod_ev,
        "processoPrincipal": principal.codigo_dossie,
        "processoAcessorio": acessorio.codigo_dossie,
        "tipoVinculo": acessorio.tipo_vinculo_processo,
    }


def desapensar_processo_provisorio(
    db: Session,
    dossie_apensado_id: str,
    justificativa: str,
    usuario_responsavel: str,
    papel_usuario: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisito Obrigatório e-ARQ Brasil v2 (5.3.6 e Evento EPROC6 — Desapensação):
    Desfaz vínculo provisório de Apensação (bloqueando caso o vínculo seja de Anexação definitiva).
    """
    just_limpa = (justificativa or "").strip()
    if len(just_limpa) < 8:
        raise HTTPException(
            status_code=400,
            detail="Informe a justificativa formal (mínimo 8 caracteres) para registrar o Termo de Desapensação (EPROC6).",
        )

    apensado = db.query(UnidadeArquivamentoModel).filter(UnidadeArquivamentoModel.id == dossie_apensado_id).first()
    if not apensado:
        raise HTTPException(status_code=404, detail="Unidade de arquivamento não encontrada.")

    vinculo_atual = (getattr(apensado, "tipo_vinculo_processo", "") or "").upper()
    if vinculo_atual == "ANEXADO":
        raise HTTPException(
            status_code=400,
            detail="Processos unidos por ANEXAÇÃO (EPROC4) possuem vínculo definitivo e não podem ser desapensados.",
        )
    if vinculo_atual != "APENSADO":
        raise HTTPException(status_code=400, detail="Esta unidade não se encontra apensada a outro processo.")

    principal_id = getattr(apensado, "processo_principal_id", "") or ""
    cod_principal = getattr(apensado, "codigo_processo_principal", "") or ""
    principal = (
        db.query(UnidadeArquivamentoModel).filter(UnidadeArquivamentoModel.id == principal_id).first()
        if principal_id
        else None
    )

    apensado.processo_principal_id = ""
    apensado.codigo_processo_principal = ""
    apensado.tipo_vinculo_processo = ""

    agora_str = datetime.now().strftime("%d/%m/%Y %H:%M")
    termo = {
        "id": str(uuid.uuid4()),
        "codigoEvento": "EPROC6",
        "rotulo": f"[EPROC6] Termo de Desapensação: {apensado.codigo_dossie} desapensado de {cod_principal}",
        "dataHora": agora_str,
        "responsavel": usuario_responsavel,
        "justificativa": just_limpa,
    }
    _adicionar_termo_operacao(apensado, termo)
    if principal:
        _adicionar_termo_operacao(principal, termo)

    registrar_evento(
        db=db,
        categoria_evento="PROCEDIMENTAL",
        tipo_evento="DESAPENSACAO_PROCESSO_EPROC6",
        numero_protocolo=apensado.codigo_dossie,
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="SUCESSO",
        ip_origem=ip_origem,
        detalhes=f"{termo['rotulo']}. Justificativa: {just_limpa}",
    )
    db.commit()

    return {"sucesso": True, "codigoDossie": apensado.codigo_dossie, "desapensadoDe": cod_principal}


def desentranhar_pecas_formal(
    db: Session,
    dossie_id: str,
    ids_documentos: List[str],
    justificativa: str,
    usuario_responsavel: str,
    papel_usuario: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisito Obrigatório e-ARQ Brasil v2 (5.3.7 e Evento EPROC7 — Desentranhamento):
    Retira formalmente uma ou mais peças de um Processo/Dossiê mediante justificativa obrigatória,
    deixando Termo/Nota de Desentranhamento perpétuo no processo e retornando as peças a Documento Avulso.
    """
    just_limpa = (justificativa or "").strip()
    if len(just_limpa) < 8:
        raise HTTPException(
            status_code=400,
            detail="É obrigatório informar a justificativa formal (mínimo 8 caracteres) para emitir o Termo de Desentranhamento (EPROC7).",
        )
    if not ids_documentos:
        raise HTTPException(status_code=400, detail="Selecione ao menos uma peça para desentranhar.")

    dossie = db.query(UnidadeArquivamentoModel).filter(UnidadeArquivamentoModel.id == dossie_id).first()
    if not dossie:
        raise HTTPException(status_code=404, detail="Dossiê/Processo não encontrado.")

    pecas = (
        db.query(DocumentoModel)
        .filter(
            DocumentoModel.dossie_id == dossie.id,
            DocumentoModel.id.in_([str(x) for x in ids_documentos]),
        )
        .all()
    )
    if not pecas:
        raise HTTPException(status_code=400, detail="Nenhuma das peças selecionadas pertence a este dossiê.")

    protocolos_retirados = []
    for doc in pecas:
        protocolos_retirados.append(f"{doc.numero_protocolo or doc.id[:8]} ({doc.nome} — Vol. {getattr(doc, 'numero_volume', 1) or 1})")
        doc.dossie_id = ""
        doc.codigo_dossie = ""
        doc.numero_volume = 1
        registrar_evento(
            db=db,
            categoria_evento="PROCEDIMENTAL",
            tipo_evento="DESENTRANHAMENTO_PECA_EPROC7",
            documento_id=doc.id,
            numero_protocolo=doc.numero_protocolo or "",
            usuario_responsavel=usuario_responsavel,
            papel_usuario=papel_usuario,
            resultado="ALERTA",
            ip_origem=ip_origem,
            detalhes=(
                f"[EPROC7 — Termo de Desentranhamento] Peça '{doc.nome}' retirada formalmente da unidade "
                f"'{dossie.codigo_dossie}'. Justificativa: {just_limpa}"
            ),
        )

    agora_str = datetime.now().strftime("%d/%m/%Y %H:%M")
    resumo_pecas = "; ".join(protocolos_retirados)
    termo = {
        "id": str(uuid.uuid4()),
        "codigoEvento": "EPROC7",
        "rotulo": f"[EPROC7] Termo de Desentranhamento de {len(pecas)} peça(s): {resumo_pecas}",
        "dataHora": agora_str,
        "responsavel": usuario_responsavel,
        "justificativa": just_limpa,
    }
    _adicionar_termo_operacao(dossie, termo)

    registrar_evento(
        db=db,
        categoria_evento="PROCEDIMENTAL",
        tipo_evento="TERMO_DESENTRANHAMENTO_DOSSIE_EPROC7",
        numero_protocolo=dossie.codigo_dossie,
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="ALERTA",
        ip_origem=ip_origem,
        detalhes=f"{termo['rotulo']}. Justificativa: {just_limpa}",
    )
    db.commit()

    return {
        "sucesso": True,
        "codigoDossie": dossie.codigo_dossie,
        "pecasDesentranhadas": len(pecas),
        "termo": termo,
    }


def desmembrar_pecas_em_novo_processo(
    db: Session,
    dossie_origem_id: str,
    ids_documentos: List[str],
    titulo_novo_processo: str,
    justificativa: str,
    usuario_responsavel: str,
    papel_usuario: str,
    ip_origem: str = "",
) -> Dict[str, Any]:
    """
    Requisito Obrigatório e-ARQ Brasil v2 (5.3.8 e Evento EPROC8 — Desmembramento):
    Separa formalmente uma ou mais peças de um Processo/Dossiê existente para constituir
    automaticamente um novo Processo/Dossiê autônomo, registrando Termos de Desmembramento
    em ambas as unidades de arquivamento.
    """
    just_limpa = (justificativa or "").strip()
    titulo_limpo = (titulo_novo_processo or "").strip()
    if len(just_limpa) < 8:
        raise HTTPException(
            status_code=400,
            detail="Informe a justificativa formal (mínimo 8 caracteres) para emitir o Termo de Desmembramento (EPROC8).",
        )
    if len(titulo_limpo) < 4:
        raise HTTPException(
            status_code=400,
            detail="Informe o título do novo Processo/Dossiê resultante do desmembramento.",
        )
    if not ids_documentos:
        raise HTTPException(status_code=400, detail="Selecione ao menos uma peça para desmembrar.")

    origem = db.query(UnidadeArquivamentoModel).filter(UnidadeArquivamentoModel.id == dossie_origem_id).first()
    if not origem:
        raise HTTPException(status_code=404, detail="Dossiê/Processo de origem não encontrado.")

    pecas = (
        db.query(DocumentoModel)
        .filter(
            DocumentoModel.dossie_id == origem.id,
            DocumentoModel.id.in_([str(x) for x in ids_documentos]),
        )
        .all()
    )
    if not pecas:
        raise HTTPException(status_code=400, detail="Nenhuma das peças selecionadas pertence ao processo de origem.")

    agora = datetime.now()
    agora_data = agora.strftime("%d/%m/%Y")
    agora_str = agora.strftime("%d/%m/%Y %H:%M")
    novo_codigo = _gerar_codigo_novo_processo(db, origem.sigla_nucleo or "", origem.nucleo, agora.year)

    novo_processo = UnidadeArquivamentoModel(
        id=str(uuid.uuid4()),
        codigo_dossie=novo_codigo,
        titulo=titulo_limpo,
        tipo_unidade=origem.tipo_unidade or "PROCESSO",
        nucleo=origem.nucleo,
        sigla_nucleo=origem.sigla_nucleo or "",
        codigo_classificacao=origem.codigo_classificacao,
        descricao_codigo=origem.descricao_codigo,
        destinacao_prevista=origem.destinacao_prevista,
        fase_atual="CORRENTE",
        status_dossie="ABERTO",
        volume_atual=1,
        data_abertura=agora_data,
        responsavel_abertura=usuario_responsavel,
        descricao=f"Constituído por Desmembramento (EPROC8) a partir de {origem.codigo_dossie}. {just_limpa}",
        volumes_json=json.dumps(
            [
                {
                    "numero": 1,
                    "status": "ABERTO",
                    "dataAbertura": agora_data,
                    "dataEncerramento": "",
                    "responsavelAbertura": usuario_responsavel,
                    "responsavelEncerramento": "",
                    "termoEncerramento": "",
                }
            ],
            ensure_ascii=False,
        ),
    )
    db.add(novo_processo)

    protocolos_movidos = []
    for doc in pecas:
        protocolos_movidos.append(doc.numero_protocolo or doc.nome)
        doc.dossie_id = novo_processo.id
        doc.codigo_dossie = novo_codigo
        doc.numero_volume = 1

    termo_origem = {
        "id": str(uuid.uuid4()),
        "codigoEvento": "EPROC8",
        "rotulo": (
            f"[EPROC8] Termo de Desmembramento: {len(pecas)} peça(s) ({', '.join(protocolos_movidos)}) "
            f"transferidas para constituir o novo processo {novo_codigo}"
        ),
        "dataHora": agora_str,
        "responsavel": usuario_responsavel,
        "justificativa": just_limpa,
    }
    termo_destino = {
        "id": str(uuid.uuid4()),
        "codigoEvento": "EPROC8",
        "rotulo": (
            f"[EPROC8] Termo de Constituição por Desmembramento a partir de {origem.codigo_dossie} "
            f"com {len(pecas)} peça(s) inicial(is)"
        ),
        "dataHora": agora_str,
        "responsavel": usuario_responsavel,
        "justificativa": just_limpa,
    }
    _adicionar_termo_operacao(origem, termo_origem)
    _adicionar_termo_operacao(novo_processo, termo_destino)

    registrar_evento(
        db=db,
        categoria_evento="PROCEDIMENTAL",
        tipo_evento="DESMEMBRAMENTO_PROCESSO_EPROC8",
        numero_protocolo=novo_codigo,
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        resultado="SUCESSO",
        ip_origem=ip_origem,
        detalhes=(
            f"[EPROC8 — Desmembramento] {len(pecas)} peça(s) desmembrada(s) de '{origem.codigo_dossie}' "
            f"para constituir '{novo_codigo} — {titulo_limpo}'. Justificativa: {just_limpa}"
        ),
    )
    db.commit()

    return {
        "sucesso": True,
        "codigoOrigem": origem.codigo_dossie,
        "novoDossieId": novo_processo.id,
        "novoCodigoDossie": novo_codigo,
        "pecasDesmembradas": len(pecas),
    }

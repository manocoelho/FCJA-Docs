"""
Serviço de Gestão de Ordens / Solicitações de Digitalização do Laboratório Digitalih (SRP) — SIGAD FCJA.
Implementa integralmente o Quadro 1 (Atividades Previstas no Processo de Digitalização)
e a Figura 1 (Fluxograma das Atividades de Digitalização) das Diretrizes FCJA (págs. 11–14):
  1. Recebimento, acomodação e priorização (Seção 2.2);
  2. Triagem obrigatória (Organização prévia + Higienizado e Desmetalizado) ->
     se NÃO, devolve formalmente ao setor de origem;
  3. Verificação da integridade do original, escolha do escâner, EPIs e verificação do maquinário;
  4. Digitalização, Controle de Qualidade, Captura no SIGAD e Devolução conferida dos originais.
"""

import json
import uuid
from datetime import datetime
from typing import Any, Dict, List
from sqlalchemy.orm import Session

from models.ordem_digitalizacao import OrdemDigitalizacaoModel
from services.auditoria_service import registrar_evento


ETAPAS_FLUXOGRAMA_DIGITALIH = [
    "RECEBIDO_DIGITALIH",
    "DEVOLVIDO_SETOR_ORIGEM",
    "EM_PREPARACAO",
    "EM_DIGITALIZACAO",
    "EM_CONTROLE_QUALIDADE",
    "CAPTURADO_SIGAD",
    "DEVOLVIDO_ORIGINAIS",
]

SCANNERS_DIGITALIH_OPCOES = [
    "Zeutschel OmniScan 12 (Planetário Alta Definição)",
    "Image Access BookTEK 5 (Scan2Net — Planetário)",
    "CZUR Planetary Scanner (Portátil)",
    "Escâner de Negativos Fotográficos e Diapositivos (3000 DPI)",
]


def _serializar_ordem(o: OrdemDigitalizacaoModel) -> Dict[str, Any]:
    try:
        historico = json.loads(o.historico_etapas_json or "[]")
        if not isinstance(historico, list):
            historico = []
    except Exception:
        historico = []

    return {
        "id": o.id,
        "codigoOrdem": o.codigo_ordem,
        "tituloConjunto": o.titulo_conjunto,
        "setorOrigem": o.setor_origem or "",
        "solicitante": o.solicitante or "",
        "unidadeInformacao": o.unidade_informacao or "ARQUIVO",
        "arranjoNoId": o.arranjo_no_id or "",
        "codearqReferencia": o.codearq_referencia or "",
        "quantidadeItens": o.quantidade_itens or "",
        "suportePredominante": o.suporte_predominante or "",
        "prioridade": o.prioridade or "NORMAL",
        "criterioPriorizacao": o.criterio_priorizacao or "",
        "localAcomodacao": o.local_acomodacao or "",
        "recebidoPor": o.recebido_por or "",
        "dataRecebimento": o.data_recebimento or "",
        "possuiOrganizacaoPrevia": bool(o.possui_organizacao_previa),
        "higienizadoDesmetalizado": bool(o.higienizado_desmetalizado),
        "motivoDevolucaoTriagem": o.motivo_devolucao_triagem or "",
        "integridadeOriginalVerificada": bool(o.integridade_original_verificada),
        "scannerSelecionado": o.scanner_selecionado or "",
        "perfilQuadro2Planejado": o.perfil_quadro2_planejado or "",
        "episVerificados": bool(o.epis_verificados),
        "maquinarioVerificado": bool(o.maquinario_verificado),
        "aplicarOcrDerivadas": bool(o.aplicar_ocr_derivadas),
        "statusEtapa": o.status_etapa or "RECEBIDO_DIGITALIH",
        "integridadeDevolucaoConferida": bool(o.integridade_devolucao_conferida),
        "devolvidoPor": o.devolvido_por or "",
        "recebidoDevolucaoPor": o.recebido_devolucao_por or "",
        "dataDevolucao": o.data_devolucao or "",
        "observacoes": o.observacoes or "",
        "historicoEtapas": historico,
        "criadoEm": o.criado_em or "",
        "atualizadoEm": o.atualizado_em or "",
    }


def _gerar_codigo_ordem(db: Session) -> str:
    ano = datetime.now().year
    prefixo = f"DIG.{ano}."
    total = (
        db.query(OrdemDigitalizacaoModel)
        .filter(OrdemDigitalizacaoModel.codigo_ordem.like(f"{prefixo}%"))
        .count()
    )
    seq = total + 1
    while (
        db.query(OrdemDigitalizacaoModel)
        .filter(OrdemDigitalizacaoModel.codigo_ordem == f"{prefixo}{seq:04d}")
        .first()
    ):
        seq += 1
    return f"{prefixo}{seq:04d}"


def listar_ordens_digitalizacao(
    db: Session,
    status_etapa: str = "",
) -> Dict[str, Any]:
    q = db.query(OrdemDigitalizacaoModel)
    if status_etapa and status_etapa.upper() not in ("TODAS", "TODOS", ""):
        q = q.filter(OrdemDigitalizacaoModel.status_etapa == status_etapa.upper())
    ordens = q.order_by(OrdemDigitalizacaoModel.criado_em.desc()).all()

    resumo = {et: 0 for et in ETAPAS_FLUXOGRAMA_DIGITALIH}
    for o in db.query(OrdemDigitalizacaoModel).all():
        st = o.status_etapa or "RECEBIDO_DIGITALIH"
        resumo[st] = resumo.get(st, 0) + 1

    return {
        "total": len(ordens),
        "resumoPorEtapa": resumo,
        "scannersDisponiveis": SCANNERS_DIGITALIH_OPCOES,
        "ordens": [_serializar_ordem(o) for o in ordens],
    }


def criar_ordem_digitalizacao(
    db: Session,
    dados: Dict[str, Any],
    usuario_responsavel: str,
    papel_usuario: str = "",
    ip_origem: str = "127.0.0.1",
) -> Dict[str, Any]:
    """
    Registra o Formulário de Solicitação e Recebimento de Digitalização no Digitalih (Quadro 1).
    Aplica automaticamente a regra do Losango de Triagem da Figura 1:
      - Se NÃO houver organização prévia ou NÃO estiver higienizado/desmetalizado,
        a ordem nasce com status 'DEVOLVIDO_SETOR_ORIGEM' (Volta ao setor de origem).
      - Caso contrário, nasce com status 'RECEBIDO_DIGITALIH'.
    """
    titulo = str(dados.get("tituloConjunto") or "").strip()
    if not titulo:
        raise ValueError("Informe o título/identificação do conjunto documental a digitalizar.")

    agora = datetime.now().strftime("%d/%m/%Y %H:%M:%S")
    codigo = _gerar_codigo_ordem(db)

    org_previa = bool(dados.get("possuiOrganizacaoPrevia", True))
    higienizado = bool(dados.get("higienizadoDesmetalizado", True))

    if not org_previa or not higienizado:
        status_inicial = "DEVOLVIDO_SETOR_ORIGEM"
        motivo_triagem = str(dados.get("motivoDevolucaoTriagem") or "").strip() or (
            "Reprovado na triagem inicial (Figura 1 — Diretrizes FCJA): "
            + ("ausência de organização prévia/classificação" if not org_previa else "")
            + (" e " if (not org_previa and not higienizado) else "")
            + ("originais não higienizados/desmetalizados" if not higienizado else "")
            + ". Devolver ao setor de origem."
        )
    else:
        status_inicial = "RECEBIDO_DIGITALIH"
        motivo_triagem = ""

    historico = [
        {
            "etapa": status_inicial,
            "dataHora": agora,
            "responsavel": usuario_responsavel,
            "nota": (
                motivo_triagem
                if status_inicial == "DEVOLVIDO_SETOR_ORIGEM"
                else "Recebido e acomodado no Laboratório Digitalih (triagem prévia aprovada)."
            ),
        }
    ]

    ordem = OrdemDigitalizacaoModel(
        id=str(uuid.uuid4()),
        codigo_ordem=codigo,
        titulo_conjunto=titulo[:255],
        setor_origem=str(dados.get("setorOrigem") or "Arquivo Geral FCJA").strip()[:160],
        solicitante=str(dados.get("solicitante") or usuario_responsavel).strip()[:120],
        unidade_informacao=str(dados.get("unidadeInformacao") or "ARQUIVO").strip().upper()[:40],
        arranjo_no_id=str(dados.get("arranjoNoId") or "").strip()[:50],
        codearq_referencia=str(dados.get("codearqReferencia") or "").strip()[:255],
        quantidade_itens=str(dados.get("quantidadeItens") or "").strip()[:80],
        suporte_predominante=str(dados.get("suportePredominante") or "Papel / Documentos Avulsos").strip()[:120],
        prioridade=str(dados.get("prioridade") or "NORMAL").strip().upper()[:30],
        criterio_priorizacao=str(
            dados.get("criterioPriorizacao") or "Demanda de acesso e valor informacional"
        ).strip()[:255],
        local_acomodacao=str(
            dados.get("localAcomodacao") or "Estante de Entrada — Digitalih (Ordem de chegada)"
        ).strip()[:200],
        recebido_por=usuario_responsavel[:120],
        data_recebimento=agora,
        possui_organizacao_previa=1 if org_previa else 0,
        higienizado_desmetalizado=1 if higienizado else 0,
        motivo_devolucao_triagem=motivo_triagem[:500],
        integridade_original_verificada=1 if dados.get("integridadeOriginalVerificada") else 0,
        scanner_selecionado=str(
            dados.get("scannerSelecionado") or SCANNERS_DIGITALIH_OPCOES[0]
        ).strip()[:120],
        perfil_quadro2_planejado=str(dados.get("perfilQuadro2Planejado") or "TEXTO_IMPRESSO_COR").strip()[:80],
        epis_verificados=1 if dados.get("episVerificados") else 0,
        maquinario_verificado=1 if dados.get("maquinarioVerificado") else 0,
        aplicar_ocr_derivadas=1 if dados.get("aplicarOcrDerivadas", True) else 0,
        status_etapa=status_inicial,
        observacoes=str(dados.get("observacoes") or "").strip()[:1000],
        historico_etapas_json=json.dumps(historico, ensure_ascii=False),
        criado_em=agora,
        atualizado_em=agora,
    )
    db.add(ordem)

    registrar_evento(
        db=db,
        categoria_evento="DIGITALIZACAO",
        tipo_evento="ORDEM_DIGITALIH_CRIADA",
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        ip_origem=ip_origem,
        detalhes=(
            f"Ordem de Digitalização {codigo} ('{titulo}') registrada no Digitalih "
            f"[Setor: {ordem.setor_origem} | Prioridade: {ordem.prioridade} | Etapa: {status_inicial}]."
        ),
    )
    db.commit()
    return _serializar_ordem(ordem)


def atualizar_etapa_ordem_digitalizacao(
    db: Session,
    ordem_id: str,
    dados: Dict[str, Any],
    usuario_responsavel: str,
    papel_usuario: str = "",
    ip_origem: str = "127.0.0.1",
) -> Dict[str, Any]:
    ordem = (
        db.query(OrdemDigitalizacaoModel)
        .filter(OrdemDigitalizacaoModel.id == str(ordem_id))
        .first()
    )
    if not ordem:
        raise ValueError("Ordem de digitalização não encontrada.")

    agora = datetime.now().strftime("%d/%m/%Y %H:%M:%S")
    nova_etapa = str(dados.get("statusEtapa") or ordem.status_etapa).strip().upper()
    if nova_etapa not in ETAPAS_FLUXOGRAMA_DIGITALIH:
        raise ValueError(f"Etapa '{nova_etapa}' inválida para o fluxograma Digitalih.")

    if "possuiOrganizacaoPrevia" in dados:
        ordem.possui_organizacao_previa = 1 if dados["possuiOrganizacaoPrevia"] else 0
    if "higienizadoDesmetalizado" in dados:
        ordem.higienizado_desmetalizado = 1 if dados["higienizadoDesmetalizado"] else 0
    if "motivoDevolucaoTriagem" in dados:
        ordem.motivo_devolucao_triagem = str(dados["motivoDevolucaoTriagem"] or "").strip()[:500]
    if "integridadeOriginalVerificada" in dados:
        ordem.integridade_original_verificada = 1 if dados["integridadeOriginalVerificada"] else 0
    if "scannerSelecionado" in dados:
        ordem.scanner_selecionado = str(dados["scannerSelecionado"] or "").strip()[:120]
    if "perfilQuadro2Planejado" in dados:
        ordem.perfil_quadro2_planejado = str(dados["perfilQuadro2Planejado"] or "").strip()[:80]
    if "episVerificados" in dados:
        ordem.epis_verificados = 1 if dados["episVerificados"] else 0
    if "maquinarioVerificado" in dados:
        ordem.maquinario_verificado = 1 if dados["maquinarioVerificado"] else 0
    if "aplicarOcrDerivadas" in dados:
        ordem.aplicar_ocr_derivadas = 1 if dados["aplicarOcrDerivadas"] else 0
    if "integridadeDevolucaoConferida" in dados:
        ordem.integridade_devolucao_conferida = 1 if dados["integridadeDevolucaoConferida"] else 0
    if "recebidoDevolucaoPor" in dados:
        ordem.recebido_devolucao_por = str(dados["recebidoDevolucaoPor"] or "").strip()[:120]
    if "observacoes" in dados:
        ordem.observacoes = str(dados["observacoes"] or "").strip()[:1000]

    # Validação da transição para digitalização conforme Quadro 1
    if nova_etapa == "EM_DIGITALIZACAO" and (
        not ordem.possui_organizacao_previa or not ordem.higienizado_desmetalizado
    ):
        raise ValueError(
            "Conforme o Fluxograma (Figura 1), documentos sem organização prévia ou não higienizados/desmetalizados devem retornar ao setor de origem antes da digitalização."
        )

    if nova_etapa == "DEVOLVIDO_ORIGINAIS":
        ordem.devolvido_por = usuario_responsavel[:120]
        ordem.data_devolucao = agora
        if not ordem.integridade_devolucao_conferida:
            ordem.integridade_devolucao_conferida = 1

    ordem.status_etapa = nova_etapa
    ordem.atualizado_em = agora

    try:
        historico = json.loads(ordem.historico_etapas_json or "[]")
        if not isinstance(historico, list):
            historico = []
    except Exception:
        historico = []

    nota = str(dados.get("notaEtapa") or "").strip() or f"Transição para etapa {nova_etapa}."
    historico.append(
        {
            "etapa": nova_etapa,
            "dataHora": agora,
            "responsavel": usuario_responsavel,
            "nota": nota[:300],
        }
    )
    ordem.historico_etapas_json = json.dumps(historico[-30:], ensure_ascii=False)

    registrar_evento(
        db=db,
        categoria_evento="DIGITALIZACAO",
        tipo_evento="ORDEM_DIGITALIH_ETAPA",
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        ip_origem=ip_origem,
        detalhes=(
            f"Ordem {ordem.codigo_ordem} ('{ordem.titulo_conjunto}') atualizada para '{nova_etapa}'. "
            f"Nota: {nota}"
        ),
    )
    db.commit()
    return _serializar_ordem(ordem)


def excluir_ordem_digitalizacao(
    db: Session,
    ordem_id: str,
    usuario_responsavel: str,
    papel_usuario: str = "",
    ip_origem: str = "127.0.0.1",
) -> bool:
    ordem = (
        db.query(OrdemDigitalizacaoModel)
        .filter(OrdemDigitalizacaoModel.id == str(ordem_id))
        .first()
    )
    if not ordem:
        return False
    codigo = ordem.codigo_ordem
    titulo = ordem.titulo_conjunto
    db.delete(ordem)
    registrar_evento(
        db=db,
        categoria_evento="DIGITALIZACAO",
        tipo_evento="ORDEM_DIGITALIH_EXCLUIDA",
        usuario_responsavel=usuario_responsavel,
        papel_usuario=papel_usuario,
        ip_origem=ip_origem,
        detalhes=f"Ordem de Digitalização {codigo} ('{titulo}') removida.",
    )
    db.commit()
    return True

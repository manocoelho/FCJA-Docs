from typing import Optional
from fastapi import APIRouter, File, UploadFile, Form, Header, HTTPException, Request, Query
from fastapi.responses import FileResponse
import os
import shutil
import uuid
import urllib.parse
import re
from datetime import datetime
import pandas as pd
import platform

import database
from models.documento import DocumentoModel
from models.componente_digital import ComponenteDigitalModel
from models.dossie import UnidadeArquivamentoModel
from models.quadro_arranjo import NoQuadroArranjoModel
from schemas.documento_schema import (
    AlteracaoSigiloSchema,
    AssinaturaEletronicaSchema,
    DocUpdateSchema,
    EliminacaoLoteSchema,
    MovimentacaoFisicaSchema,
    ReclassificacaoDocumentoSchema,
    RegistroAcessoDocumentoSchema,
    RelacaoDocumentoSchema,
)
from core.dependencies import exigir_papeis, extrair_agente_requisicao
from services.assinatura_versao_lgpd_service import (
    assinar_documento_eletronicamente,
    criar_nova_versao_documento,
    parse_json_lista,
    produzir_copia_truncada_lgpd,
)
from services.componentes_fisico_service import (
    adicionar_componente_digital_documento,
    capturar_documento_fisico_ou_hibrido,
    listar_componentes_documento,
    parse_relacoes_documento,
    registrar_movimentacao_fisica_documento,
    remover_componente_digital_anexo,
    remover_relacao_entre_documentos,
    serializar_componente,
    verificar_fixidade_todos_componentes,
    vincular_relacao_entre_documentos,
)
from services.fixidade_service import (
    calcular_hash_sha256,
    identificar_formato_e_genero,
    verificar_fixidade_arquivo,
)
from services.metrologia_optica_service import calcular_dimensoes_fisicas_arquivo
from services.controle_qualidade_service import (
    avaliar_conformidade_quadro2,
    obter_checklist_padrao_documento,
)
from services.protocolo_service import gerar_numero_protocolo
from services.auditoria_service import registrar_evento
from services.eliminacao_service import executar_eliminacao_controlada
from services.temporalidade_service import calcular_temporalidade_documento
from services.planilha_service import (
    gerar_planilha_demonstracao,
    ler_planilha_completa,
)

router = APIRouter()


def limpar_nome_pasta(texto: str) -> str:
    return re.sub(r'[<>:"/\\|?*]', "_", texto or "")


def get_base_url(request: Request = None) -> str:
    if request:
        return str(request.base_url).rstrip("/")
    return "http://localhost:8000"


def get_ip_cliente(request: Request = None) -> str:
    if request and request.client:
        return request.client.host or ""
    return ""


def montar_caminho_fisico(doc: DocumentoModel) -> str:
    return os.path.join(
        database.PASTA_ARQUIVOS,
        limpar_nome_pasta(doc.nucleo),
        str(doc.ano),
        limpar_nome_pasta(doc.categoria),
        limpar_nome_pasta(doc.nome),
    )


@router.get("/api/documentos")
def listar_documentos(request: Request = None):
    base_atual = get_base_url(request)
    documentos_formatados = []

    with database.SessionLocal() as db:
        documentos = db.query(DocumentoModel).all()
        todos_comps = (
            db.query(ComponenteDigitalModel)
            .order_by(ComponenteDigitalModel.ordem.asc())
            .all()
        )
        comps_por_doc: dict[str, list[dict]] = {}
        for comp in todos_comps:
            comps_por_doc.setdefault(comp.documento_id, []).append(
                serializar_componente(comp, base_atual)
            )

        for doc in documentos:
            url_doc = doc.url or ""
            if request and url_doc and "localhost:8000" in url_doc and "localhost:8000" not in base_atual:
                url_doc = url_doc.replace("http://localhost:8000", base_atual)

            lista_comps = comps_por_doc.get(doc.id, [])
            meio_doc = doc.meio or "DIGITAL"

            documentos_formatados.append({
                "id": doc.id or "",
                "numeroProtocolo": doc.numero_protocolo or "",
                "dossieId": doc.dossie_id or "",
                "codigoDossie": doc.codigo_dossie or "",
                "numeroVolume": getattr(doc, "numero_volume", 1) or 1,
                "nome": doc.nome or "",
                "ext": doc.ext or "",
                "categoria": doc.categoria or "",
                "ano": doc.ano or 0,
                "nucleo": doc.nucleo or "",
                "sigla": doc.sigla or "",
                "upload": doc.upload or "",
                "hora": doc.hora or "",
                "url": url_doc,
                "tamanho": doc.tamanho or 0,
                "tipoAtividade": doc.tipo_atividade or "",
                "codigoClassificacao": doc.codigo_classificacao or "",
                "descricaoCodigo": doc.descricao_codigo or "",
                "descricao": getattr(doc, "descricao", "") or "",
                # Metadados e-ARQ Brasil v2, TTD & PREMIS
                "autor": doc.autor or "Fundação Casa de José Américo (FCJA)",
                "redator": doc.redator or "",
                "originador": doc.originador or "",
                "destinatario": doc.destinatario or "",
                "genero": doc.genero or "Textual",
                "statusDocumento": doc.status_documento or "ORIGINAL",
                "meio": meio_doc,
                "faseArquivistica": doc.fase_arquivistica or "CORRENTE",
                "prazoCorrenteAnos": doc.prazo_corrente_anos if doc.prazo_corrente_anos is not None else 2,
                "prazoIntermediariaAnos": doc.prazo_intermediaria_anos if doc.prazo_intermediaria_anos is not None else 3,
                "anoDestinacaoFinal": doc.ano_destinacao_final or ((doc.ano or 2026) + 5),
                "destinacaoPrevista": doc.destinacao_prevista or "GUARDA_PERMANENTE",
                "nivelAcesso": doc.nivel_acesso or "OSTENSIVO",
                "hipoteseLegal": doc.hipotese_legal or "",
                "previsaoDesclassificacao": getattr(doc, "previsao_desclassificacao", "") or "",
                "formatoMime": doc.formato_mime or "",
                "hashSha256": doc.hash_sha256 or "",
                "fixidadeVerificada": bool(doc.fixidade_verificada) if doc.fixidade_verificada is not None else True,
                "ultimaVerificacaoFixidade": doc.ultima_verificacao_fixidade or "",
                "usuarioCaptura": doc.usuario_captura or "sistema",
                "pacoteSipId": doc.pacote_sip_id or "",
                "aipUuidArchivematica": doc.aip_uuid_archivematica or "",
                # Prioridade 2: Múltiplos Componentes Digitais, Relações Cruzadas e Acervo Físico/Híbrido
                "localizacaoFisica": getattr(doc, "localizacao_fisica", "") or "",
                "suporteFisico": getattr(doc, "suporte_fisico", "") or "",
                "quantidadeItensFisicos": getattr(doc, "quantidade_itens_fisicos", "") or "",
                "statusGuardaFisica": getattr(doc, "status_guarda_fisica", "DISPONIVEL_ACERVO") or "DISPONIVEL_ACERVO",
                "detalheMovimentacaoFisica": getattr(doc, "detalhe_movimentacao_fisica", "") or "",
                "relacoes": parse_relacoes_documento(getattr(doc, "relacoes_json", "[]")),
                "totalComponentes": len(lista_comps) if lista_comps else (0 if meio_doc == "NAO_DIGITAL" else 1),
                "componentes": lista_comps,
                # Prioridade 3: Controle de Versões, Assinatura Eletrônica e Cópia Truncada LGPD
                "versaoAtual": getattr(doc, "versao_atual", "1.0") or "1.0",
                "historicoVersoes": parse_json_lista(getattr(doc, "historico_versoes_json", "[]")),
                "assinaturas": parse_json_lista(getattr(doc, "assinaturas_json", "[]")),
                "ehCopiaTruncada": bool(getattr(doc, "eh_copia_truncada", 0)),
                "documentoOriginalId": getattr(doc, "documento_original_id", "") or "",
                "motivoTarjamento": getattr(doc, "motivo_tarjamento", "") or "",
                # Metrologia Óptica e Origem da Digitalização
                "origemCaptura": getattr(doc, "origem_captura", "UPLOAD_WEB") or "UPLOAD_WEB",
                "resolucaoDpi": int(getattr(doc, "resolucao_dpi", 0) or 0),
                "larguraPx": int(getattr(doc, "largura_px", 0) or 0),
                "alturaPx": int(getattr(doc, "altura_px", 0) or 0),
                "larguraCm": getattr(doc, "largura_cm", "") or "",
                "alturaCm": getattr(doc, "altura_cm", "") or "",
                "dimensoesFisicas": getattr(doc, "dimensoes_fisicas", "") or "",
                # Quadro de Arranjo Multinível NOBRADE, Quadros 1-5 e Apêndice 1 das Diretrizes FCJA
                "unidadeInformacao": getattr(doc, "unidade_informacao", "ARQUIVO") or "ARQUIVO",
                "arranjoNoId": getattr(doc, "arranjo_no_id", "") or "",
                "codearqReferencia": getattr(doc, "codearq_referencia", "") or "",
                "caminhoArranjo": getattr(doc, "caminho_arranjo", "") or "",
                "nivelDescricao": getattr(doc, "nivel_descricao", "Item") or "Item",
                "dataDocumentoOriginal": getattr(doc, "data_documento_original", "") or "",
                "localDigitalizacao": getattr(doc, "local_digitalizacao", "") or "Laboratório Digitalih / GONGD / GEDA — FCJA",
                "pontosAcesso": getattr(doc, "pontos_acesso", "") or "",
                "estadoConservacao": getattr(doc, "estado_conservacao", "Bom") or "Bom",
                "direitosAutorais": getattr(doc, "direitos_autorais", "") or "Custódia FCJA — Lei nº 9.610/1998",
                "setorOrigem": getattr(doc, "setor_origem", "") or "",
                "higienizadoDesmetalizado": bool(getattr(doc, "higienizado_desmetalizado", 1)),
                "profundidadeCor": getattr(doc, "profundidade_cor", "") or "",
                "modoCor": getattr(doc, "modo_cor", "") or "",
                "compressaoMatriz": getattr(doc, "compressao_matriz", "") or "",
                "perfilCorIcc": getattr(doc, "perfil_cor_icc", "") or "",
                "softwareCaptura": getattr(doc, "software_captura", "") or "",
                "sistemaOperacionalCaptura": getattr(doc, "sistema_operacional_captura", "") or "",
                "sistemaIluminacao": getattr(doc, "sistema_iluminacao", "") or "",
                "perfilQuadro2": getattr(doc, "perfil_quadro2", "") or "",
                "dataModificacaoDerivada": getattr(doc, "data_modificacao_derivada", "") or "",
                "responsavelModificacaoDerivada": getattr(doc, "responsavel_modificacao_derivada", "") or "",
                "softwareProcessamentoImagem": getattr(doc, "software_processamento_imagem", "") or "",
                "acessoFisicoPermitido": getattr(doc, "acesso_fisico_permitido", "LIVRE_COM_SUPERVISAO") or "LIVRE_COM_SUPERVISAO",
                "observacaoDescritiva": getattr(doc, "observacao_descritiva", "") or "",
                "statusCq": getattr(doc, "status_cq", "PENDENTE_CQ") or "PENDENTE_CQ",
                "responsavelCq": getattr(doc, "responsavel_cq", "") or "",
                "dataCq": getattr(doc, "data_cq", "") or "",
                "conformidadeQuadro2": getattr(doc, "conformidade_quadro2", "") or "",
                "checklistCq": obter_checklist_padrao_documento(doc),
                "observacoesCq": getattr(doc, "observacoes_cq", "") or "",
                "resolucaoCq": getattr(doc, "resolucao_cq", "") or "",
            })

    return documentos_formatados


@router.post("/api/upload")
def upload_documento(
    file: UploadFile = File(...),
    nome: str = Form(...),
    ext: str = Form(...),
    tipo_atividade: str = Form(""),
    codigo_classificacao: str = Form(""),
    descricao_codigo: str = Form(""),
    descricao: str = Form(""),
    categoria: str = Form(...),
    ano: int = Form(...),
    nucleo: str = Form(...),
    sigla: str = Form(""),
    dossie_id: str = Form(""),
    autor: str = Form("Fundação Casa de José Américo (FCJA)"),
    redator: str = Form(""),
    originador: str = Form(""),
    destinatario: str = Form(""),
    genero: str = Form(""),
    status_documento: str = Form("ORIGINAL"),
    meio: str = Form("DIGITAL"),
    nivel_acesso: str = Form("OSTENSIVO"),
    hipotese_legal: str = Form(""),
    previsao_desclassificacao: str = Form(""),
    origem_captura: str = Form("UPLOAD_WEB"),
    unidade_informacao: str = Form("ARQUIVO"),
    arranjo_no_id: str = Form(""),
    nivel_descricao: str = Form("Item"),
    data_documento_original: str = Form(""),
    local_digitalizacao: str = Form("Laboratório Digitalih / GONGD / GEDA — FCJA"),
    pontos_acesso: str = Form(""),
    estado_conservacao: str = Form("Bom"),
    direitos_autorais: str = Form("Custódia FCJA — Lei nº 9.610/1998"),
    setor_origem: str = Form(""),
    higienizado_desmetalizado: int = Form(1),
    sistema_iluminacao: str = Form("Iluminação Planetária LED Controlada (Digitalih)"),
    perfil_quadro2: str = Form(""),
    localizacao_fisica: str = Form(""),
    suporte_fisico: str = Form(""),
    quantidade_itens_fisicos: str = Form(""),
    acesso_fisico_permitido: str = Form("LIVRE_COM_SUPERVISAO"),
    observacao_descritiva: str = Form(""),
    usuario_responsavel: str = Form("sistema"),
    papel_usuario: str = Form(""),
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(
        authorization=authorization,
        usuario_fallback=usuario_responsavel,
        papel_fallback=papel_usuario,
    )
    responsavel_efetivo = agente["nome"]
    papel_efetivo = agente["papel"]

    nucleo_limpo = limpar_nome_pasta(nucleo)
    categoria_limpa = limpar_nome_pasta(categoria)
    nome_limpo = limpar_nome_pasta(nome)

    subpasta = os.path.join(database.PASTA_ARQUIVOS, nucleo_limpo, str(ano), categoria_limpa)
    os.makedirs(subpasta, exist_ok=True)

    caminho_fisico = os.path.join(subpasta, nome_limpo)
    with open(caminho_fisico, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    tamanho_bytes = os.path.getsize(caminho_fisico)
    hash_sha256 = calcular_hash_sha256(caminho_fisico)
    formato_mime, genero_detectado = identificar_formato_e_genero(caminho_fisico, ext)
    genero_doc = (genero or "").strip() or genero_detectado
    ext_arquivo_real = os.path.splitext(nome_limpo)[1].lower().lstrip(".") or ext
    metro = calcular_dimensoes_fisicas_arquivo(caminho_fisico, ext=ext_arquivo_real)
    aval_q2 = avaliar_conformidade_quadro2(
        ext=ext_arquivo_real,
        categoria=categoria,
        suporte_fisico="",
        resolucao_dpi=int(metro.get("resolucaoDpi") or 0),
        compressao_matriz=str(metro.get("compressaoMatriz") or ""),
        modo_cor=str(metro.get("modoCor") or ""),
        perfil_quadro2=(perfil_quadro2 or "").strip(),
        profundidade_cor=str(metro.get("profundidadeCor") or ""),
    )
    so_atual = f"{platform.system()} {platform.release()}".strip()

    doc_id = str(uuid.uuid4())
    agora = datetime.now()
    data_upload = agora.strftime("%d/%m/%Y")
    hora_upload = agora.strftime("%H:%M:%S")
    data_hora_str = f"{data_upload} {hora_upload}"

    base_atual = get_base_url(request)
    caminho_relativo = f"{nucleo_limpo}/{ano}/{categoria_limpa}/{nome_limpo}"
    url_nova = f"{base_atual}/arquivos/{urllib.parse.quote(caminho_relativo)}"
    ip_cliente = get_ip_cliente(request)

    with database.SessionLocal() as db:
        numero_protocolo = gerar_numero_protocolo(db=db, sigla=sigla, nucleo=nucleo, ano=ano)
        calc_ttd = calcular_temporalidade_documento(
            db=db,
            ano_producao=ano,
            codigo_classificacao=codigo_classificacao,
            tipo_atividade=tipo_atividade,
            categoria=categoria,
        )

        # Vinculação orgânica com Dossiê / Processo (somente quando selecionado explicitamente pelo usuário;
        # se 'Documento Avulso' foi escolhido, permanece sem vínculo de dossiê)
        dossie_vinculado = None
        dossie_id_limpo = (dossie_id or "").strip()
        if dossie_id_limpo and dossie_id_limpo not in ("AVULSO", "NaN", "null", "None"):
            dossie_vinculado = (
                db.query(UnidadeArquivamentoModel)
                .filter(UnidadeArquivamentoModel.id == dossie_id_limpo)
                .first()
            )

        dossie_id_final = dossie_vinculado.id if dossie_vinculado else ""
        codigo_dossie_final = dossie_vinculado.codigo_dossie if dossie_vinculado else ""
        volume_dossie_final = (dossie_vinculado.volume_atual or 1) if dossie_vinculado else 1

        no_arranjo = None
        arranjo_limpo = (arranjo_no_id or "").strip()
        if arranjo_limpo and arranjo_limpo not in ("null", "None", "NENHUM"):
            no_arranjo = (
                db.query(NoQuadroArranjoModel)
                .filter(NoQuadroArranjoModel.id == arranjo_limpo)
                .first()
            )
        arranjo_no_id_final = no_arranjo.id if no_arranjo else ""
        codearq_ref_final = no_arranjo.codearq_completo if no_arranjo else (sigla or "")
        caminho_arranjo_final = no_arranjo.caminho_hierarquico if no_arranjo else ""
        unidade_final = (
            no_arranjo.unidade_informacao
            if no_arranjo
            else (
                "ADMINISTRATIVO_APEPB"
                if tipo_atividade == "Atividade-Meio"
                else (unidade_informacao or "ARQUIVO")
            )
        )
        if no_arranjo:
            no_arranjo.proximo_sequencial_item = (no_arranjo.proximo_sequencial_item or 1) + 1
            if not codigo_classificacao:
                codigo_classificacao = no_arranjo.codearq_completo
            if not descricao_codigo:
                descricao_codigo = no_arranjo.caminho_hierarquico

        codigo_classificacao = (codigo_classificacao or "").strip()[:50]
        descricao_codigo = (descricao_codigo or "").strip()[:255]

        pontos_acesso_final = (pontos_acesso or "").strip() or "000"
        data_orig_final = (data_documento_original or "").strip() or str(ano)

        novo_doc = DocumentoModel(
            id=doc_id,
            numero_protocolo=numero_protocolo,
            dossie_id=dossie_id_final,
            codigo_dossie=codigo_dossie_final,
            numero_volume=volume_dossie_final,
            tipo_atividade=tipo_atividade,
            codigo_classificacao=codigo_classificacao,
            descricao_codigo=descricao_codigo,
            nome=nome,
            descricao=(descricao or "").strip(),
            ext=ext,
            categoria=categoria,
            ano=ano,
            nucleo=nucleo,
            sigla=sigla,
            upload=data_upload,
            hora=hora_upload,
            url=url_nova,
            tamanho=tamanho_bytes,
            autor=autor or "Fundação Casa de José Américo (FCJA)",
            redator=redator or "",
            originador=originador or "",
            destinatario=destinatario or "",
            genero=genero_doc,
            status_documento=status_documento or "ORIGINAL",
            meio=meio or "DIGITAL",
            fase_arquivistica=calc_ttd["fase_arquivistica"],
            prazo_corrente_anos=calc_ttd["prazo_corrente_anos"],
            prazo_intermediaria_anos=calc_ttd["prazo_intermediaria_anos"],
            ano_destinacao_final=calc_ttd["ano_destinacao_final"],
            destinacao_prevista=calc_ttd["destinacao_prevista"],
            nivel_acesso=nivel_acesso or "OSTENSIVO",
            hipotese_legal=hipotese_legal or "",
            previsao_desclassificacao=(previsao_desclassificacao or "").strip()[:40],
            formato_mime=formato_mime,
            hash_sha256=hash_sha256,
            fixidade_verificada=1,
            ultima_verificacao_fixidade=data_hora_str,
            usuario_captura=responsavel_efetivo,
            origem_captura=(origem_captura or "UPLOAD_WEB").strip(),
            resolucao_dpi=int(metro.get("resolucaoDpi") or 0),
            largura_px=int(metro.get("larguraPx") or 0),
            altura_px=int(metro.get("alturaPx") or 0),
            largura_cm=str(metro.get("larguraCm") or ""),
            altura_cm=str(metro.get("alturaCm") or ""),
            dimensoes_fisicas=str(metro.get("dimensoesFisicasTexto") or ""),
            unidade_informacao=unidade_final,
            arranjo_no_id=arranjo_no_id_final,
            codearq_referencia=codearq_ref_final,
            caminho_arranjo=caminho_arranjo_final,
            nivel_descricao=(nivel_descricao or "Item").strip(),
            data_documento_original=data_orig_final,
            local_digitalizacao=(local_digitalizacao or "Laboratório Digitalih / GONGD / GEDA — FCJA").strip(),
            pontos_acesso=pontos_acesso_final,
            estado_conservacao=(estado_conservacao or "Bom").strip(),
            direitos_autorais=(direitos_autorais or "Custódia FCJA — Lei nº 9.610/1998").strip(),
            setor_origem=(setor_origem or "").strip(),
            higienizado_desmetalizado=1 if higienizado_desmetalizado else 0,
            localizacao_fisica=(localizacao_fisica or "").strip()[:500],
            suporte_fisico=(suporte_fisico or "").strip()[:120],
            quantidade_itens_fisicos=(quantidade_itens_fisicos or "").strip()[:80],
            perfil_quadro2=str(aval_q2.get("codigoPerfilQuadro2") or perfil_quadro2 or "").strip()[:80],
            profundidade_cor=str(metro.get("profundidadeCor") or ""),
            modo_cor=str(metro.get("modoCor") or ""),
            compressao_matriz=str(metro.get("compressaoMatriz") or ""),
            perfil_cor_icc=str(metro.get("perfilCorIcc") or ""),
            software_captura=str(metro.get("softwareCaptura") or "Estação Web SIGAD FCJA"),
            sistema_operacional_captura=so_atual,
            sistema_iluminacao=(sistema_iluminacao or "").strip(),
            acesso_fisico_permitido=(acesso_fisico_permitido or "LIVRE_COM_SUPERVISAO").strip()[:80],
            observacao_descritiva=(observacao_descritiva or "").strip()[:1000],
            status_cq="PENDENTE_CQ",
            conformidade_quadro2=aval_q2["status"],
        )
        db.add(novo_doc)

        componente = ComponenteDigitalModel(
            id=str(uuid.uuid4()),
            documento_id=doc_id,
            ordem=1,
            papel_componente="PRINCIPAL",
            descricao_componente="Componente digital principal da captura",
            nome_arquivo=nome,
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
        db.add(componente)

        registrar_evento(
            db=db,
            categoria_evento="PRESERVACAO",
            tipo_evento="CALCULO_HASH_SHA256",
            documento_id=doc_id,
            numero_protocolo=numero_protocolo,
            usuario_responsavel=responsavel_efetivo,
            papel_usuario=papel_efetivo,
            resultado="SUCESSO",
            hash_evidencia=hash_sha256,
            ip_origem=ip_cliente,
            detalhes=(
                f"Fixidade PREMIS calculada em stream (SHA-256: {hash_sha256[:16]}...) "
                f"e formato identificado ({formato_mime}, {tamanho_bytes} bytes) para '{nome}'."
            ),
        )

        registrar_evento(
            db=db,
            categoria_evento="CICLO_VIDA",
            tipo_evento="CAPTURA_ARQUIVISTICA",
            documento_id=doc_id,
            numero_protocolo=numero_protocolo,
            usuario_responsavel=responsavel_efetivo,
            papel_usuario=papel_efetivo,
            resultado="SUCESSO",
            hash_evidencia=hash_sha256,
            ip_origem=ip_cliente,
            detalhes=(
                f"Documento '{nome}' capturado no SIGAD sob protocolo {numero_protocolo} "
                f"[Dossiê: {codigo_dossie_final or 'Avulso'} | Destinação TTD: {calc_ttd['destinacao_prevista']} "
                f"({calc_ttd['ano_destinacao_final']}) | Classe: {codigo_classificacao or 'N/A'}]."
            ),
        )

        db.commit()

    return {
        "mensagem": "Captura arquivística concluída",
        "id": doc_id,
        "numeroProtocolo": numero_protocolo,
        "dossieId": dossie_id_final,
        "codigoDossie": codigo_dossie_final,
        "upload": data_upload,
        "hora": hora_upload,
        "sigla": sigla,
        "url": url_nova,
        "tamanho": tamanho_bytes,
        "hashSha256": hash_sha256,
        "formatoMime": formato_mime,
        "genero": genero_doc,
        "descricao": (descricao or "").strip(),
        "autor": autor or "Fundação Casa de José Américo (FCJA)",
        "statusDocumento": status_documento or "ORIGINAL",
        "meio": meio or "DIGITAL",
        "faseArquivistica": calc_ttd["fase_arquivistica"],
        "prazoCorrenteAnos": calc_ttd["prazo_corrente_anos"],
        "prazoIntermediariaAnos": calc_ttd["prazo_intermediaria_anos"],
        "anoDestinacaoFinal": calc_ttd["ano_destinacao_final"],
        "destinacaoPrevista": calc_ttd["destinacao_prevista"],
        "nivelAcesso": nivel_acesso or "OSTENSIVO",
        "hipoteseLegal": hipotese_legal or "",
        "fixidadeVerificada": True,
        "ultimaVerificacaoFixidade": data_hora_str,
        "origemCaptura": (origem_captura or "UPLOAD_WEB").strip(),
        "resolucaoDpi": int(metro.get("resolucaoDpi") or 0),
        "larguraPx": int(metro.get("larguraPx") or 0),
        "alturaPx": int(metro.get("alturaPx") or 0),
        "larguraCm": str(metro.get("larguraCm") or ""),
        "alturaCm": str(metro.get("alturaCm") or ""),
        "dimensoesFisicas": str(metro.get("dimensoesFisicasTexto") or ""),
        "unidadeInformacao": unidade_final,
        "arranjoNoId": arranjo_no_id_final,
        "codearqReferencia": codearq_ref_final,
        "caminhoArranjo": caminho_arranjo_final,
        "nivelDescricao": (nivel_descricao or "Item").strip(),
        "dataDocumentoOriginal": data_orig_final,
        "localDigitalizacao": (local_digitalizacao or "Laboratório Digitalih / GONGD / GEDA — FCJA").strip(),
        "pontosAcesso": pontos_acesso_final,
        "estadoConservacao": (estado_conservacao or "Bom").strip(),
        "direitosAutorais": (direitos_autorais or "Custódia FCJA — Lei nº 9.610/1998").strip(),
        "setorOrigem": (setor_origem or "").strip(),
        "higienizadoDesmetalizado": bool(higienizado_desmetalizado),
        "profundidadeCor": str(metro.get("profundidadeCor") or ""),
        "modoCor": str(metro.get("modoCor") or ""),
        "compressaoMatriz": str(metro.get("compressaoMatriz") or ""),
        "perfilCorIcc": str(metro.get("perfilCorIcc") or ""),
        "softwareCaptura": str(metro.get("softwareCaptura") or "Estação Web SIGAD FCJA"),
        "sistemaOperacionalCaptura": so_atual,
        "sistemaIluminacao": (sistema_iluminacao or "").strip(),
        "localizacaoFisica": (localizacao_fisica or "").strip()[:500],
        "perfilQuadro2": str(aval_q2.get("codigoPerfilQuadro2") or perfil_quadro2 or "").strip()[:80],
        "acessoFisicoPermitido": (acesso_fisico_permitido or "LIVRE_COM_SUPERVISAO").strip()[:80],
        "observacaoDescritiva": (observacao_descritiva or "").strip()[:1000],
        "statusCq": "PENDENTE_CQ",
        "conformidadeQuadro2": aval_q2["status"],
    }


@router.delete("/api/documentos/{doc_id}")
def deletar_documento(
    doc_id: str,
    motivo_eliminacao: str = Query("CUMPRIMENTO_PRAZO_TTD"),
    justificativa: str = Query(""),
    usuario_responsavel: str = Query("sistema"),
    papel_usuario: str = Query(""),
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(
        authorization=authorization,
        usuario_fallback=usuario_responsavel,
        papel_fallback=papel_usuario,
    )
    ip_cliente = get_ip_cliente(request)

    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado")

        caminho_fisico = montar_caminho_fisico(doc)
        termo_info = executar_eliminacao_controlada(
            db=db,
            doc=doc,
            caminho_fisico=caminho_fisico,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            motivo_eliminacao=motivo_eliminacao,
            justificativa=justificativa,
            ip_origem=ip_cliente,
        )
        db.commit()

    return {
        "sucesso": True,
        "mensagem": "Documento eliminado com emissão de Termo de Eliminação",
        "termo": termo_info,
    }


@router.post("/api/documentos/eliminar-lote")
def eliminar_documentos_lote(
    dados: EliminacaoLoteSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(
        authorization=authorization,
        usuario_fallback=dados.usuario_responsavel or "sistema",
        papel_fallback=dados.papel_usuario or "",
    )
    ip_cliente = get_ip_cliente(request)
    termos_gerados = []

    with database.SessionLocal() as db:
        for doc_id in dict.fromkeys(dados.ids_documentos):
            doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
            if not doc:
                continue
            caminho_fisico = montar_caminho_fisico(doc)
            termo = executar_eliminacao_controlada(
                db=db,
                doc=doc,
                caminho_fisico=caminho_fisico,
                usuario_responsavel=agente["nome"],
                papel_usuario=agente["papel"],
                motivo_eliminacao=dados.motivo_eliminacao,
                justificativa=dados.justificativa,
                ip_origem=ip_cliente,
            )
            termos_gerados.append(termo)
        db.commit()

    return {
        "sucesso": True,
        "totalEliminados": len(termos_gerados),
        "termos": termos_gerados,
    }


@router.put("/api/documentos/{doc_id}")
def atualizar_documento(
    doc_id: str,
    dados: DocUpdateSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(
        authorization=authorization,
        usuario_fallback=dados.usuario_responsavel or "sistema",
        papel_fallback=dados.papel_usuario or "",
    )
    ip_cliente = get_ip_cliente(request)

    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
        if not doc:
            return {"erro": "Documento não encontrado"}

        caminho_antigo = montar_caminho_fisico(doc)
        caminho_novo = os.path.join(
            database.PASTA_ARQUIVOS,
            limpar_nome_pasta(dados.nucleo),
            str(dados.ano),
            limpar_nome_pasta(dados.categoria),
            limpar_nome_pasta(dados.nome),
        )

        if caminho_antigo != caminho_novo and os.path.exists(caminho_antigo):
            os.makedirs(os.path.dirname(caminho_novo), exist_ok=True)
            os.rename(caminho_antigo, caminho_novo)

        base_atual = get_base_url(request)
        caminho_relativo = f"{limpar_nome_pasta(dados.nucleo)}/{dados.ano}/{limpar_nome_pasta(dados.categoria)}/{limpar_nome_pasta(dados.nome)}"
        url_nova = f"{base_atual}/arquivos/{urllib.parse.quote(caminho_relativo)}"

        nome_anterior = doc.nome
        doc.nome = dados.nome
        doc.categoria = dados.categoria
        doc.ano = dados.ano
        doc.nucleo = dados.nucleo
        if doc.url or (doc.meio or "DIGITAL").upper() != "NAO_DIGITAL":
            doc.url = url_nova

        if dados.sigla is not None:
            doc.sigla = dados.sigla.strip()[:100]
        if dados.descricao is not None:
            doc.descricao = dados.descricao.strip()[:2000]
        if dados.autor is not None:
            doc.autor = dados.autor.strip()[:255]
        if dados.redator is not None:
            doc.redator = dados.redator.strip()[:255]
        if dados.originador is not None:
            doc.originador = dados.originador.strip()[:255]
        if dados.destinatario is not None:
            doc.destinatario = dados.destinatario.strip()[:255]
        if dados.genero is not None:
            doc.genero = dados.genero.strip()[:100]
        if dados.status_documento is not None:
            doc.status_documento = dados.status_documento
        if dados.meio is not None:
            doc.meio = dados.meio.strip()[:50]
        if dados.nivel_acesso is not None:
            doc.nivel_acesso = dados.nivel_acesso
        if dados.hipotese_legal is not None:
            doc.hipotese_legal = dados.hipotese_legal.strip()[:255]
        if dados.previsao_desclassificacao is not None:
            doc.previsao_desclassificacao = dados.previsao_desclassificacao.strip()[:40]
        if dados.tipo_atividade is not None:
            doc.tipo_atividade = dados.tipo_atividade.strip()[:50]
        if dados.codigo_classificacao is not None:
            doc.codigo_classificacao = dados.codigo_classificacao.strip()[:50]
        if dados.descricao_codigo is not None:
            doc.descricao_codigo = dados.descricao_codigo.strip()[:255]
        if dados.unidade_informacao is not None:
            doc.unidade_informacao = dados.unidade_informacao.strip()[:40]
        if dados.nivel_descricao is not None:
            doc.nivel_descricao = dados.nivel_descricao.strip()[:40]
        if dados.data_documento_original is not None:
            doc.data_documento_original = dados.data_documento_original.strip()[:80]
        if dados.pontos_acesso is not None:
            doc.pontos_acesso = dados.pontos_acesso.strip()[:500]
        if dados.localizacao_fisica is not None:
            doc.localizacao_fisica = dados.localizacao_fisica.strip()[:500]
        if dados.suporte_fisico is not None:
            doc.suporte_fisico = dados.suporte_fisico.strip()[:120]
        if dados.quantidade_itens_fisicos is not None:
            doc.quantidade_itens_fisicos = dados.quantidade_itens_fisicos.strip()[:80]
        if dados.acesso_fisico_permitido is not None:
            doc.acesso_fisico_permitido = dados.acesso_fisico_permitido.strip()[:80]
        if dados.estado_conservacao is not None:
            doc.estado_conservacao = dados.estado_conservacao.strip()[:160]
        if dados.higienizado_desmetalizado is not None:
            doc.higienizado_desmetalizado = 1 if dados.higienizado_desmetalizado else 0
        if dados.direitos_autorais is not None:
            doc.direitos_autorais = dados.direitos_autorais.strip()[:255]
        if dados.local_digitalizacao is not None:
            doc.local_digitalizacao = dados.local_digitalizacao.strip()[:255]
        if dados.setor_origem is not None:
            doc.setor_origem = dados.setor_origem.strip()[:160]
        if dados.observacao_descritiva is not None:
            doc.observacao_descritiva = dados.observacao_descritiva.strip()[:1000]
        if dados.sistema_iluminacao is not None:
            doc.sistema_iluminacao = dados.sistema_iluminacao.strip()[:160]
        if dados.software_captura is not None:
            doc.software_captura = dados.software_captura.strip()[:160]
        if dados.software_processamento_imagem is not None:
            doc.software_processamento_imagem = dados.software_processamento_imagem.strip()[:160]

        # Vínculo com Dossiê / Processo (Unidade de Arquivamento)
        if dados.dossie_id is not None:
            d_limpo = dados.dossie_id.strip()
            if not d_limpo or d_limpo in ("AVULSO", "NaN", "null", "None"):
                doc.dossie_id = ""
                doc.codigo_dossie = ""
            else:
                dossie_vinc = (
                    db.query(UnidadeArquivamentoModel)
                    .filter(UnidadeArquivamentoModel.id == d_limpo)
                    .first()
                )
                if dossie_vinc:
                    doc.dossie_id = dossie_vinc.id
                    doc.codigo_dossie = dossie_vinc.codigo_dossie or ""

        # Vínculo com Quadro de Arranjo Multinível NOBRADE
        if dados.arranjo_no_id is not None:
            a_limpo = dados.arranjo_no_id.strip()
            if not a_limpo or a_limpo in ("NENHUM", "null", "None"):
                doc.arranjo_no_id = ""
                doc.caminho_arranjo = ""
            else:
                no_arr = (
                    db.query(NoQuadroArranjoModel)
                    .filter(NoQuadroArranjoModel.id == a_limpo)
                    .first()
                )
                if no_arr:
                    doc.arranjo_no_id = no_arr.id
                    doc.codearq_referencia = no_arr.codearq_completo or ""
                    doc.caminho_arranjo = no_arr.caminho_hierarquico or ""
                    doc.unidade_informacao = no_arr.unidade_informacao or doc.unidade_informacao
                    if not dados.codigo_classificacao:
                        doc.codigo_classificacao = (no_arr.codearq_completo or "")[:50]
                    if not dados.descricao_codigo:
                        doc.descricao_codigo = (no_arr.caminho_hierarquico or "")[:255]

        # Reavalia conformidade do Quadro 2 se o perfil de matriz foi alterado
        if dados.perfil_quadro2 is not None:
            doc.perfil_quadro2 = dados.perfil_quadro2.strip()[:80]
            ext_real_doc = os.path.splitext(doc.nome or "")[1].lower().lstrip(".") or (doc.ext or "")
            aval_q2_upd = avaliar_conformidade_quadro2(
                ext=ext_real_doc,
                categoria=doc.categoria or "",
                suporte_fisico=doc.suporte_fisico or "",
                resolucao_dpi=int(doc.resolucao_dpi or 0),
                compressao_matriz=doc.compressao_matriz or "",
                modo_cor=doc.modo_cor or "",
                perfil_quadro2=doc.perfil_quadro2 or "",
                profundidade_cor=doc.profundidade_cor or "",
            )
            doc.conformidade_quadro2 = aval_q2_upd["status"]

        conformidade_q2_final = doc.conformidade_quadro2 or ""
        codearq_final_resp = doc.codearq_referencia or ""
        caminho_arranjo_resp = doc.caminho_arranjo or ""
        codigo_dossie_resp = doc.codigo_dossie or ""

        comp = (
            db.query(ComponenteDigitalModel)
            .filter(
                ComponenteDigitalModel.documento_id == doc_id,
                ComponenteDigitalModel.ordem == 1,
            )
            .first()
        )
        if comp:
            comp.nome_arquivo = dados.nome
            comp.caminho_relativo = caminho_relativo

        registrar_evento(
            db=db,
            categoria_evento="PROCEDIMENTAL",
            tipo_evento="ATUALIZACAO_METADADOS",
            documento_id=doc.id,
            numero_protocolo=doc.numero_protocolo or "",
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            resultado="SUCESSO",
            hash_evidencia=doc.hash_sha256 or "",
            ip_origem=ip_cliente,
            detalhes=(
                f"Metadados descritivos atualizados para o protocolo {doc.numero_protocolo or doc.id}: "
                f"nome ('{nome_anterior}' -> '{dados.nome}'), tipologia='{dados.categoria}', "
                f"ano={dados.ano}, status='{doc.status_documento}', acesso='{doc.nivel_acesso}'."
            ),
        )

        db.commit()

    return {
        "mensagem": "Documento atualizado com sucesso",
        "url": url_nova,
        "conformidadeQuadro2": conformidade_q2_final,
        "codearqReferencia": codearq_final_resp,
        "caminhoArranjo": caminho_arranjo_resp,
        "codigoDossie": codigo_dossie_resp,
    }


@router.post("/api/documentos/{doc_id}/alterar-sigilo")
def alterar_sigilo_documento(
    doc_id: str,
    dados: AlteracaoSigiloSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    """
    Requisitos Obrigatórios e-ARQ Brasil v2 (7.3.13, 7.3.15 e Eventos ECV6/ECV7):
    Formaliza a classificação, reclassificação ou desclassificação de grau de sigilo (LAI / LGPD)
    com justificativa técnica, previsão de desclassificação e registro do valor anterior na trilha.
    """
    agente = extrair_agente_requisicao(
        authorization=authorization,
        usuario_fallback=dados.usuario_responsavel or "sistema",
        papel_fallback=dados.papel_usuario or "arquivista",
    )
    exigir_papeis(
        agente,
        {"arquivista", "admin"},
        "Classificação / Desclassificação de Grau de Sigilo (e-ARQ 7.3.13)",
    )
    ip_cliente = get_ip_cliente(request)

    justificativa = (dados.justificativa or "").strip()
    if len(justificativa) < 8:
        raise HTTPException(
            status_code=400,
            detail="É obrigatório informar uma justificativa formal (mínimo de 8 caracteres) para alterar ou desclassificar o grau de sigilo.",
        )

    novo_nivel = (dados.nivel_acesso or "OSTENSIVO").upper().strip()
    if novo_nivel not in ("OSTENSIVO", "RESTRITO_LGPD", "SIGILOSO_LAI"):
        raise HTTPException(status_code=400, detail="Nível de acesso inválido.")

    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado")

        nivel_anterior = (doc.nivel_acesso or "OSTENSIVO").upper()
        hipotese_anterior = doc.hipotese_legal or "Sem restrição"
        previsao_anterior = getattr(doc, "previsao_desclassificacao", "") or ""

        eh_desclassificacao = nivel_anterior != "OSTENSIVO" and novo_nivel == "OSTENSIVO"
        tipo_evento_ecv = (
            "DESCLASSIFICACAO_SIGILO_ECV7"
            if eh_desclassificacao
            else "ALTERACAO_GRAU_SIGILO_ECV6"
        )

        doc.nivel_acesso = novo_nivel
        doc.hipotese_legal = "" if novo_nivel == "OSTENSIVO" else (dados.hipotese_legal or "").strip()
        doc.previsao_desclassificacao = (
            "" if novo_nivel == "OSTENSIVO" else (dados.previsao_desclassificacao or "").strip()
        )

        registrar_evento(
            db=db,
            categoria_evento="CICLO_VIDA",
            tipo_evento=tipo_evento_ecv,
            documento_id=doc.id,
            numero_protocolo=doc.numero_protocolo or "",
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            resultado="SUCESSO",
            hash_evidencia=doc.hash_sha256 or "",
            ip_origem=ip_cliente,
            detalhes=(
                f"[{'ECV7 — Desclassificação' if eh_desclassificacao else 'ECV6 — Alteração de Grau de Sigilo'}] "
                f"Documento '{doc.nome}' ({doc.numero_protocolo or doc.id}): "
                f"valorAnterior='{nivel_anterior} ({hipotese_anterior} | Previsão: {previsao_anterior or 'N/A'})' -> "
                f"valorNovo='{doc.nivel_acesso} ({doc.hipotese_legal or 'Acesso Público Livre'} | "
                f"Previsão: {doc.previsao_desclassificacao or 'N/A'})'. "
                f"Justificativa: {justificativa}"
            ),
        )
        db.commit()

        return {
            "sucesso": True,
            "documentoId": doc.id,
            "numeroProtocolo": doc.numero_protocolo or "",
            "nivelAcessoAnterior": nivel_anterior,
            "nivelAcesso": doc.nivel_acesso,
            "hipoteseLegal": doc.hipotese_legal,
            "previsaoDesclassificacao": doc.previsao_desclassificacao,
            "eventoCicloVida": tipo_evento_ecv,
            "mensagem": (
                f"Documento desclassificado para '{doc.nivel_acesso}' (Evento ECV7 registrado)."
                if eh_desclassificacao
                else f"Grau de sigilo atualizado para '{doc.nivel_acesso}' (Evento ECV6 registrado)."
            ),
        }


@router.post("/api/documentos/{doc_id}/reclassificar")
def reclassificar_documento(
    doc_id: str,
    dados: ReclassificacaoDocumentoSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    """
    Requisitos Obrigatórios e-ARQ Brasil v2 (1.3.9, 1.3.10, 1.3.11 e 3.1.8):
    Permite ao Arquivista ou Administrador reclassificar um documento arquivístico no PCD,
    registrando o código de classificação anterior (valorAnterior) na Trilha de Auditoria e
    recalculando automaticamente seus prazos de guarda e destinação final na TTD.
    """
    agente = extrair_agente_requisicao(
        authorization=authorization,
        usuario_fallback=dados.usuario_responsavel or "sistema",
        papel_fallback=dados.papel_usuario or "arquivista",
    )
    exigir_papeis(
        agente,
        {"arquivista", "admin"},
        "Reclassificação Arquivística no PCD/TTD (e-ARQ 1.3.9)",
    )
    ip_cliente = get_ip_cliente(request)

    justificativa = (dados.justificativa or "").strip()
    if len(justificativa) < 8:
        raise HTTPException(
            status_code=400,
            detail="É obrigatório informar a justificativa técnica (mínimo de 8 caracteres) para reclassificar o documento.",
        )

    novo_codigo = (dados.codigo_classificacao or "").strip()
    if not novo_codigo:
        raise HTTPException(status_code=400, detail="Informe o novo código de classificação do PCD.")

    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado")

        valor_anterior = (
            f"Classe='{doc.codigo_classificacao or 'N/A'} - {doc.descricao_codigo or ''}' "
            f"({doc.tipo_atividade or ''}) | TTD Anterior: Corrente={doc.prazo_corrente_anos}a, "
            f"Intermediária={doc.prazo_intermediaria_anos}a, Destinação={doc.destinacao_prevista} ({doc.ano_destinacao_final})"
        )

        doc.codigo_classificacao = novo_codigo
        doc.descricao_codigo = (dados.descricao_codigo or "").strip()
        doc.tipo_atividade = (dados.tipo_atividade or "Atividade-Fim").strip()

        calc_ttd = calcular_temporalidade_documento(
            db=db,
            ano_producao=doc.ano or datetime.now().year,
            codigo_classificacao=doc.codigo_classificacao,
            tipo_atividade=doc.tipo_atividade,
            categoria=doc.categoria or "",
        )
        doc.prazo_corrente_anos = calc_ttd["prazo_corrente_anos"]
        doc.prazo_intermediaria_anos = calc_ttd["prazo_intermediaria_anos"]
        doc.ano_destinacao_final = calc_ttd["ano_destinacao_final"]
        doc.destinacao_prevista = calc_ttd["destinacao_prevista"]
        if doc.fase_arquivistica != "RECOLHIDO_RDC_ARQ":
            doc.fase_arquivistica = calc_ttd["fase_arquivistica"]

        registrar_evento(
            db=db,
            categoria_evento="CICLO_VIDA",
            tipo_evento="RECLASSIFICACAO_ARQUIVISTICA_PCD",
            documento_id=doc.id,
            numero_protocolo=doc.numero_protocolo or "",
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            resultado="SUCESSO",
            hash_evidencia=doc.hash_sha256 or "",
            ip_origem=ip_cliente,
            detalhes=(
                f"[EarqEventoCv — Requisito 1.3.9/1.3.11] Documento '{doc.nome}' reclassificado no PCD/TTD. "
                f"valorAnterior=[{valor_anterior}] -> "
                f"valorNovo=[Classe='{doc.codigo_classificacao} - {doc.descricao_codigo}' ({doc.tipo_atividade}) | "
                f"Nova TTD: Corrente={doc.prazo_corrente_anos}a, Intermediária={doc.prazo_intermediaria_anos}a, "
                f"Destinação={doc.destinacao_prevista} ({doc.ano_destinacao_final})]. "
                f"Justificativa: {justificativa}"
            ),
        )
        db.commit()

        return {
            "sucesso": True,
            "documentoId": doc.id,
            "numeroProtocolo": doc.numero_protocolo or "",
            "codigoClassificacao": doc.codigo_classificacao,
            "descricaoCodigo": doc.descricao_codigo,
            "tipoAtividade": doc.tipo_atividade,
            "prazoCorrenteAnos": doc.prazo_corrente_anos,
            "prazoIntermediariaAnos": doc.prazo_intermediaria_anos,
            "anoDestinacaoFinal": doc.ano_destinacao_final,
            "destinacaoPrevista": doc.destinacao_prevista,
            "faseArquivistica": doc.fase_arquivistica,
            "mensagem": f"Documento reclassificado para '{doc.codigo_classificacao}' com recálculo automático da TTD.",
        }


@router.post("/api/documentos/{doc_id}/registrar-acesso")
def registrar_acesso_documento(
    doc_id: str,
    dados: RegistroAcessoDocumentoSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    """
    Requisitos Obrigatórios e-ARQ Brasil v2 (7.3.5 e 7.4.1):
    - Bloqueia o acesso de usuários com perfil 'pesquisador' a documentos classificados como 'SIGILOSO_LAI',
      registrando o evento 'TENTATIVA_ACESSO_NEGADO' na Trilha de Auditoria Imutável.
    - Registra as consultas (visualização e download) autorizadas na Trilha de Auditoria.
    """
    agente = extrair_agente_requisicao(
        authorization=authorization,
        usuario_fallback=dados.usuario_responsavel or "sistema",
        papel_fallback=dados.papel_usuario or "pesquisador",
    )
    ip_cliente = get_ip_cliente(request)
    tipo_acesso = (dados.tipo_acesso or "VISUALIZACAO").upper().strip()

    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado")

        nivel_acesso = (doc.nivel_acesso or "OSTENSIVO").upper()
        papel = (agente["papel"] or "pesquisador").lower().strip()

        # Requisito 7.3.5 [O]: Restrição de acesso a documentos sigilosos conforme credencial do usuário
        if nivel_acesso == "SIGILOSO_LAI" and papel == "pesquisador":
            registrar_evento(
                db=db,
                categoria_evento="PROCEDIMENTAL",
                tipo_evento="TENTATIVA_ACESSO_NEGADO",
                documento_id=doc.id,
                numero_protocolo=doc.numero_protocolo or "",
                usuario_responsavel=agente["nome"],
                papel_usuario=papel,
                resultado="FALHA",
                hash_evidencia=doc.hash_sha256 or "",
                ip_origem=ip_cliente,
                detalhes=(
                    f"[Violação de Credencial — Requisito 7.3.5/7.4.1] Tentativa bloqueada de {tipo_acesso} "
                    f"ao documento sigiloso '{doc.nome}' (Protocolo {doc.numero_protocolo or doc.id}, "
                    f"Grau: {nivel_acesso}, Hipótese: {doc.hipotese_legal or 'LAI'}) pelo perfil '{papel}'."
                ),
            )
            db.commit()
            raise HTTPException(
                status_code=403,
                detail=(
                    f"Acesso Bloqueado (e-ARQ Brasil v2 — Requisito 7.3.5 [O] / LAI): O documento '{doc.nome}' "
                    f"está classificado como 'SIGILOSO_LAI' ({doc.hipotese_legal or 'Restrição Legal'}). "
                    "Usuários com perfil 'Pesquisador' não possuem credencial de segurança para visualizar ou "
                    "baixar documentos sigilosos antes de sua desclassificação. A tentativa foi registrada na Trilha de Auditoria."
                ),
            )

        tipo_ev = (
            "DOWNLOAD_OBJETO_DIGITAL"
            if tipo_acesso == "DOWNLOAD"
            else "CONSULTA_VISUALIZACAO_DOCUMENTO"
        )
        registrar_evento(
            db=db,
            categoria_evento="PROCEDIMENTAL",
            tipo_evento=tipo_ev,
            documento_id=doc.id,
            numero_protocolo=doc.numero_protocolo or "",
            usuario_responsavel=agente["nome"],
            papel_usuario=papel,
            resultado="SUCESSO",
            hash_evidencia=doc.hash_sha256 or "",
            ip_origem=ip_cliente,
            detalhes=(
                f"[Auditoria de Acesso — Requisito 7.4.1] Operação de {tipo_acesso} autorizada para o documento "
                f"'{doc.nome}' (Protocolo {doc.numero_protocolo or doc.id} | Grau de Acesso: {nivel_acesso})."
            ),
        )
        db.commit()

        return {
            "sucesso": True,
            "permitido": True,
            "documentoId": doc.id,
            "numeroProtocolo": doc.numero_protocolo or "",
            "nivelAcesso": nivel_acesso,
            "tipoAcesso": tipo_acesso,
        }


@router.post("/api/documentos/{doc_id}/verificar-fixidade")
def verificar_fixidade_documento(
    doc_id: str,
    usuario_responsavel: str = Query("sistema"),
    papel_usuario: str = Query(""),
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(
        authorization=authorization,
        usuario_fallback=usuario_responsavel,
        papel_fallback=papel_usuario,
    )
    ip_cliente = get_ip_cliente(request)

    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado")

        caminho_fisico = montar_caminho_fisico(doc)
        resultado = verificar_fixidade_todos_componentes(
            db=db,
            doc=doc,
            caminho_fisico_padrao=caminho_fisico,
            pasta_arquivos=database.PASTA_ARQUIVOS,
        )

        registrar_evento(
            db=db,
            categoria_evento="PRESERVACAO",
            tipo_evento="VERIFICACAO_FIXIDADE",
            documento_id=doc.id,
            numero_protocolo=doc.numero_protocolo or "",
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            resultado="SUCESSO" if resultado["integro"] else "FALHA",
            hash_evidencia=resultado["hash_calculado"] or doc.hash_sha256 or "",
            ip_origem=ip_cliente,
            detalhes=f"[{resultado['status_fixidade']}] {resultado['mensagem']}",
        )

        db.commit()

        return {
            "sucesso": True,
            "documentoId": doc.id,
            "numeroProtocolo": doc.numero_protocolo or "",
            "nome": doc.nome or "",
            "integro": resultado["integro"],
            "statusFixidade": resultado["status_fixidade"],
            "hashRegistrado": resultado["hash_registrado"],
            "hashCalculado": resultado["hash_calculado"],
            "verificadoEm": resultado["verificado_em"],
            "mensagem": resultado["mensagem"],
        }


@router.post("/api/documentos/verificar-fixidade-lote")
def verificar_fixidade_lote(
    usuario_responsavel: str = Query("sistema"),
    papel_usuario: str = Query(""),
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(
        authorization=authorization,
        usuario_fallback=usuario_responsavel,
        papel_fallback=papel_usuario or "arquivista",
    )
    exigir_papeis(agente, {"arquivista", "admin"}, "Auditoria de Fixidade SHA-256 em Lote")
    ip_cliente = get_ip_cliente(request)

    with database.SessionLocal() as db:
        documentos = db.query(DocumentoModel).all()
        integros = 0
        violados = 0
        ausentes = 0
        resultados_itens = []

        for doc in documentos:
            caminho_fisico = montar_caminho_fisico(doc)
            res = verificar_fixidade_todos_componentes(
                db=db,
                doc=doc,
                caminho_fisico_padrao=caminho_fisico,
                pasta_arquivos=database.PASTA_ARQUIVOS,
            )

            if res["integro"]:
                integros += 1
            elif res["status_fixidade"] == "ARQUIVO_AUSENTE":
                ausentes += 1
            else:
                violados += 1

            resultados_itens.append({
                "documentoId": doc.id,
                "numeroProtocolo": doc.numero_protocolo or "",
                "nome": doc.nome or "",
                "integro": res["integro"],
                "statusFixidade": res["status_fixidade"],
                "hashSha256": res["hash_calculado"] or doc.hash_sha256 or "",
                "verificadoEm": res["verificado_em"],
            })

        registrar_evento(
            db=db,
            categoria_evento="PRESERVACAO",
            tipo_evento="AUDITORIA_FIXIDADE_LOTE",
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            resultado="SUCESSO" if (violados == 0 and ausentes == 0) else "ALERTA",
            ip_origem=ip_cliente,
            detalhes=(
                f"Auditoria PREMIS de fixidade em lote concluída sobre {len(documentos)} documento(s): "
                f"{integros} íntegro(s), {violados} violado(s), {ausentes} ausente(s)."
            ),
        )
        db.commit()

        return {
            "sucesso": True,
            "totalVerificados": len(documentos),
            "integros": integros,
            "violados": violados,
            "ausentes": ausentes,
            "verificadoEm": datetime.now().strftime("%d/%m/%Y %H:%M:%S"),
            "itens": resultados_itens,
        }


@router.get("/api/visualizar-planilha/{doc_id}")
def visualizar_planilha(doc_id: str):
    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
        if not doc:
            return gerar_planilha_demonstracao()

        caminho_fisico = montar_caminho_fisico(doc)
        nome_doc = doc.nome or ""

    if not os.path.exists(caminho_fisico):
        return gerar_planilha_demonstracao(nome_doc or "Planilha_Demonstracao.xlsx")

    try:
        return ler_planilha_completa(caminho_fisico, nome_doc)
    except Exception as e:
        return {"erro": f"O arquivo não pôde ser lido como planilha ou está corrompido. Detalhe: {str(e)}"}


@router.post("/api/documentos/{doc_id}/abrir-local")
def abrir_arquivo_local(doc_id: str):
    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
        if not doc:
            return {"sucesso": False, "erro": "Documento não encontrado."}

        caminho_fisico = montar_caminho_fisico(doc)

    if not os.path.exists(caminho_fisico):
        return {"sucesso": False, "erro": "Arquivo físico não encontrado."}

    if platform.system() == "Windows":
        try:
            os.startfile(caminho_fisico)
            return {"sucesso": True}
        except Exception as e:
            return {"sucesso": False, "erro": str(e)}
    else:
        return {
            "sucesso": False,
            "erro": "Em servidor Linux remoto, o arquivo deve ser aberto diretamente pelo navegador ou baixado.",
        }


@router.get("/arquivos/{caminho_arquivo:path}")
def servir_arquivo_dinamico(caminho_arquivo: str):
    caminho_completo = os.path.join(database.PASTA_ARQUIVOS, caminho_arquivo)

    caminho_absoluto_base = os.path.abspath(database.PASTA_ARQUIVOS)
    caminho_absoluto_arquivo = os.path.abspath(caminho_completo)
    if not caminho_absoluto_arquivo.startswith(caminho_absoluto_base):
        raise HTTPException(status_code=403, detail="Acesso negado")

    if not os.path.exists(caminho_absoluto_arquivo):
        raise HTTPException(status_code=404, detail="Arquivo não encontrado no armazenamento atual")

    return FileResponse(caminho_absoluto_arquivo)


# ==============================================================================
# PRIORIDADE 2 (e-ARQ BRASIL v2): MÚLTIPLOS COMPONENTES DIGITAIS, RELAÇÕES
# CRUZADAS (1.29) E DOCUMENTOS NÃO DIGITAIS / HÍBRIDOS (2.4, 3.4, 5.5)
# ==============================================================================


@router.get("/api/documentos/{doc_id}/componentes")
def get_componentes_documento(doc_id: str, request: Request = None):
    base_atual = get_base_url(request)
    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado")
        return listar_componentes_documento(db=db, doc_id=doc_id, base_url=base_atual)


@router.post("/api/documentos/{doc_id}/componentes")
def post_componente_digital_documento(
    doc_id: str,
    file: UploadFile = File(...),
    nome_arquivo: str = Form(""),
    papel_componente: str = Form("ANEXO"),
    descricao_componente: str = Form(""),
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    """
    Requisitos Obrigatórios e-ARQ Brasil v2 (2.1.3 e 2.1.19):
    Vincula um componente digital adicional (anexo, planilha complementar, matriz fotográfica
    ou representação digitalizada) a um Documento Arquivístico existente sob o mesmo NUP.
    """
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(
        agente,
        {"auxiliar", "arquivista", "admin"},
        "Inclusão de Componente Digital / Anexo (e-ARQ 2.1.3)",
    )
    base_atual = get_base_url(request)
    ip_cliente = get_ip_cliente(request)

    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado")

        return adicionar_componente_digital_documento(
            db=db,
            doc=doc,
            upload_file=file,
            nome_customizado=nome_arquivo,
            papel_componente=papel_componente,
            descricao_componente=descricao_componente,
            pasta_arquivos=database.PASTA_ARQUIVOS,
            base_url=base_atual,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip_cliente,
        )


@router.delete("/api/documentos/{doc_id}/componentes/{comp_id}")
def delete_componente_digital_anexo(
    doc_id: str,
    comp_id: str,
    justificativa: str = Query(""),
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(
        agente,
        {"auxiliar", "arquivista", "admin"},
        "Remoção de Componente Digital Complementar",
    )
    ip_cliente = get_ip_cliente(request)

    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado")

        return remover_componente_digital_anexo(
            db=db,
            doc=doc,
            componente_id=comp_id,
            justificativa=justificativa,
            pasta_arquivos=database.PASTA_ARQUIVOS,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip_cliente,
        )


@router.post("/api/documentos/{doc_id}/relacoes")
def post_relacao_documento(
    doc_id: str,
    dados: RelacaoDocumentoSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(
        agente,
        {"auxiliar", "arquivista", "admin"},
        "Vinculação de Relação Cruzada entre Documentos (e-ARQ 1.29)",
    )
    ip_cliente = get_ip_cliente(request)

    with database.SessionLocal() as db:
        return vincular_relacao_entre_documentos(
            db=db,
            doc_origem_id=doc_id,
            doc_alvo_id=dados.documento_alvo_id,
            tipo_relacao=dados.tipo_relacao,
            nota_relacao=dados.nota,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip_cliente,
        )


@router.delete("/api/documentos/{doc_id}/relacoes/{alvo_id}")
def delete_relacao_documento(
    doc_id: str,
    alvo_id: str,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(
        agente,
        {"auxiliar", "arquivista", "admin"},
        "Remoção de Relação Cruzada entre Documentos",
    )
    ip_cliente = get_ip_cliente(request)

    with database.SessionLocal() as db:
        return remover_relacao_entre_documentos(
            db=db,
            doc_origem_id=doc_id,
            doc_alvo_id=alvo_id,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip_cliente,
        )


@router.post("/api/documentos/fisico-hibrido")
def post_capturar_documento_fisico_hibrido(
    nome: str = Form(...),
    meio: str = Form("NAO_DIGITAL"),
    localizacao_fisica: str = Form(...),
    suporte_fisico: str = Form("Papel"),
    quantidade_itens_fisicos: str = Form("1 item físico"),
    tipo_atividade: str = Form("Atividade-Fim"),
    codigo_classificacao: str = Form("FIM.100.01.001"),
    descricao_codigo: str = Form(""),
    descricao: str = Form(""),
    categoria: str = Form("Manuscrito / Documento Físico"),
    genero: str = Form("Textual"),
    ano: int = Form(2026),
    nucleo: str = Form(...),
    sigla: str = Form(""),
    dossie_id: str = Form(""),
    autor: str = Form("Fundação Casa de José Américo (FCJA)"),
    status_documento: str = Form("ORIGINAL"),
    nivel_acesso: str = Form("OSTENSIVO"),
    hipotese_legal: str = Form(""),
    file: Optional[UploadFile] = File(None),
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    """
    Requisitos Obrigatórios e-ARQ Brasil v2 (2.4.1 a 2.4.4, 3.4.1 a 3.4.3 e 5.5.1):
    Captura no SIGAD um documento Não Digital (físico, sem binário) ou Híbrido (físico + digital),
    gerando NUP, classificação PCD, temporalidade TTD e topografia física obrigatória.
    """
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(
        agente,
        {"auxiliar", "arquivista", "admin"},
        "Captura de Documento Não Digital (Físico) ou Híbrido (e-ARQ 2.4 / 5.5)",
    )
    base_atual = get_base_url(request)
    ip_cliente = get_ip_cliente(request)

    with database.SessionLocal() as db:
        return capturar_documento_fisico_ou_hibrido(
            db=db,
            dados={
                "nome": nome,
                "meio": meio,
                "localizacao_fisica": localizacao_fisica,
                "suporte_fisico": suporte_fisico,
                "quantidade_itens_fisicos": quantidade_itens_fisicos,
                "tipo_atividade": tipo_atividade,
                "codigo_classificacao": codigo_classificacao,
                "descricao_codigo": descricao_codigo,
                "descricao": descricao,
                "categoria": categoria,
                "genero": genero,
                "ano": ano,
                "nucleo": nucleo,
                "sigla": sigla,
                "dossie_id": dossie_id,
                "autor": autor,
                "status_documento": status_documento,
                "nivel_acesso": nivel_acesso,
                "hipotese_legal": hipotese_legal,
            },
            upload_file=file,
            pasta_arquivos=database.PASTA_ARQUIVOS,
            base_url=base_atual,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip_cliente,
        )


@router.post("/api/documentos/{doc_id}/movimentacao-fisica")
def post_movimentacao_fisica_documento(
    doc_id: str,
    dados: MovimentacaoFisicaSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(
        agente,
        {"auxiliar", "arquivista", "admin"},
        "Controle de Localização e Empréstimo de Acervo Físico/Híbrido (e-ARQ 5.5.3)",
    )
    ip_cliente = get_ip_cliente(request)

    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado")

        return registrar_movimentacao_fisica_documento(
            db=db,
            doc=doc,
            acao=dados.acao,
            localizacao_fisica=dados.localizacao_fisica,
            solicitante=dados.solicitante,
            finalidade=dados.finalidade,
            prazo_devolucao=dados.prazo_devolucao,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip_cliente,
        )


# ==============================================================================
# PRIORIDADE 3 (e-ARQ BRASIL v2): ASSINATURA ELETRÔNICA (7.8), CONTROLE DE
# VERSÕES (2.1.16 / 6.2.2) E CÓPIA TRUNCADA / TARJAMENTO LGPD (7.12.5 a 7.12.9)
# ==============================================================================


@router.post("/api/documentos/{doc_id}/assinar")
def post_assinar_documento(
    doc_id: str,
    dados: AssinaturaEletronicaSchema,
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="auxiliar")
    exigir_papeis(
        agente,
        {"auxiliar", "arquivista", "admin"},
        "Assinatura Eletrônica Cadastrada mediante Senha (e-ARQ 7.8.1 a 7.8.3)",
    )
    ip_cliente = get_ip_cliente(request)

    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado")

        return assinar_documento_eletronicamente(
            db=db,
            doc=doc,
            login_agente=agente.get("login") or "",
            nome_agente=agente["nome"],
            papel_agente=agente["papel"],
            senha_confirmacao=dados.senha_confirmacao,
            motivo_assinatura=dados.motivo_assinatura,
            ip_origem=ip_cliente,
        )


@router.post("/api/documentos/{doc_id}/nova-versao")
def post_nova_versao_documento(
    doc_id: str,
    file: UploadFile = File(...),
    nota_versao: str = Form(...),
    promover_para_original: bool = Form(False),
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(
        agente,
        {"auxiliar", "arquivista", "admin"},
        "Controle de Versões de Documento (e-ARQ 2.1.16 / 6.2.2)",
    )
    base_atual = get_base_url(request)
    ip_cliente = get_ip_cliente(request)

    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado")

        return criar_nova_versao_documento(
            db=db,
            doc=doc,
            upload_file=file,
            nota_versao=nota_versao,
            promover_para_original=promover_para_original,
            pasta_arquivos=database.PASTA_ARQUIVOS,
            base_url=base_atual,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip_cliente,
        )


@router.post("/api/documentos/{doc_id}/copia-truncada")
def post_produzir_copia_truncada(
    doc_id: str,
    motivo_tarjamento: str = Form(...),
    termos_ocultar: str = Form(""),
    file: Optional[UploadFile] = File(None),
    authorization: Optional[str] = Header(None),
    request: Request = None,
):
    agente = extrair_agente_requisicao(authorization=authorization, papel_fallback="arquivista")
    exigir_papeis(
        agente,
        {"arquivista", "admin"},
        "Produção de Cópia Truncada / Tarjamento LGPD (e-ARQ 7.12.5 a 7.12.9)",
    )
    base_atual = get_base_url(request)
    ip_cliente = get_ip_cliente(request)

    with database.SessionLocal() as db:
        doc = db.query(DocumentoModel).filter(DocumentoModel.id == doc_id).first()
        if not doc:
            raise HTTPException(status_code=404, detail="Documento não encontrado")

        return produzir_copia_truncada_lgpd(
            db=db,
            doc_original=doc,
            termos_ocultar=termos_ocultar,
            motivo_tarjamento=motivo_tarjamento,
            upload_tarjado=file,
            pasta_arquivos=database.PASTA_ARQUIVOS,
            base_url=base_atual,
            usuario_responsavel=agente["nome"],
            papel_usuario=agente["papel"],
            ip_origem=ip_cliente,
        )

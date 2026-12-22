"""
Serviço de Sugestão Assistida de Metadados via IA Local (Ollama Multimodal / Texto) com
Roteador Inteligente, Classificador Semântico da Aba 2 e Fallback Determinístico Offline (SRP)
— SIGAD FCJA.
"""

import json
import os
import re
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from services.automacao_metadados_service import (
    CATALOGO_NUCLEOS_FCJA,
    classificar_semanticamente_aba2,
    resolver_heranca_arquivistica,
)
from services.controle_qualidade_service import avaliar_conformidade_quadro2
from services.extrator_conteudo_ocr_service import (
    analisar_heuristicas_e_lgpd,
    extrair_texto_e_propriedades_arquivo,
    verificar_disponibilidade_ocr,
)
from services.metrologia_optica_service import calcular_dimensoes_fisicas_arquivo


INDICES_MODELO_VISAO = (
    "vl",
    "vision",
    "llava",
    "bakllava",
    "moondream",
    "minicpm-v",
    "pixtral",
    "gemma3",
)


def obter_config_ollama_env(url_override: str = "") -> Dict[str, str]:
    url = (
        url_override.strip()
        or os.getenv("OLLAMA_BASE_URL", "").strip()
        or "http://127.0.0.1:11434"
    ).rstrip("/")
    modelo_visao = os.getenv("OLLAMA_MODEL_VISION", "qwen2.5vl:3b").strip()
    modelo_texto = os.getenv("OLLAMA_MODEL_TEXT", "qwen2.5:3b").strip()
    return {
        "baseUrl": url,
        "modeloVisaoPadrao": modelo_visao,
        "modeloTextoPadrao": modelo_texto,
    }


def _eh_modelo_visao(nome_modelo: str) -> bool:
    low = (nome_modelo or "").lower()
    return any(tok in low for tok in INDICES_MODELO_VISAO)


def diagnosticar_ollama_local(url_override: str = "") -> Dict[str, Any]:
    """
    Consulta o daemon local do Ollama (/api/tags) com timeout curto (2s),
    identificando modelos de texto e visão instalados na estação/servidor da FCJA.
    """
    cfg = obter_config_ollama_env(url_override)
    ocr_info = verificar_disponibilidade_ocr()
    modelos_instalados: List[str] = []
    modelos_visao: List[str] = []
    modelos_texto: List[str] = []
    online = False
    erro_msg = ""

    try:
        req = urllib.request.Request(
            f"{cfg['baseUrl']}/api/tags",
            headers={"Accept": "application/json"},
            method="GET",
        )
        with urllib.request.urlopen(req, timeout=2.0) as resp:
            corpo = json.loads(resp.read().decode("utf-8") or "{}")
            online = True
            for m in corpo.get("models", []):
                nome = str(m.get("name") or "").strip()
                if nome:
                    modelos_instalados.append(nome)
                    if _eh_modelo_visao(nome):
                        modelos_visao.append(nome)
                    else:
                        modelos_texto.append(nome)
    except Exception as e:
        erro_msg = str(e)

    melhor_visao = (
        cfg["modeloVisaoPadrao"]
        if cfg["modeloVisaoPadrao"] in modelos_instalados
        else (modelos_visao[0] if modelos_visao else "")
    )
    melhor_texto = (
        cfg["modeloTextoPadrao"]
        if cfg["modeloTextoPadrao"] in modelos_instalados
        else (modelos_texto[0] if modelos_texto else (modelos_instalados[0] if modelos_instalados else ""))
    )

    if online and modelos_visao:
        modo = "IA_LOCAL_MULTIMODAL_VISAO_E_TEXTO"
    elif online and modelos_instalados:
        modo = "IA_LOCAL_TEXTO"
    else:
        modo = "HEURISTICA_E_HERANCA_LOCAL"

    return {
        "ollamaOnline": online,
        "ollamaBaseUrl": cfg["baseUrl"],
        "modoOperacao": modo,
        "modelosInstalados": modelos_instalados,
        "modelosVisao": modelos_visao,
        "modelosTexto": modelos_texto,
        "modeloVisaoAtivo": melhor_visao,
        "modeloTextoAtivo": melhor_texto,
        "ocrTesseractDisponivel": ocr_info["disponivel"],
        "ocrCaminho": ocr_info["caminhoBinario"],
        "avisoConexao": ""
        if online
        else f"Ollama local não detectado em {cfg['baseUrl']} ({erro_msg}). Operando com Herança + Classificador Semântico Offline.",
    }


def _limpar_eco_prompt_ia(val: Any) -> str:
    txt = str(val or "").strip()
    txt = re.sub(r"\s*\((?:ou\s+vazio|se\s+identific[áa]vel[^)]*)\)\s*", "", txt, flags=re.IGNORECASE).strip()
    if txt.lower() in ("vazio", "nenhum", "n/a", "null", "none", "não identificado", "nao identificado"):
        return ""
    return txt


def _chamar_ollama_generate(
    base_url: str,
    modelo: str,
    prompt: str,
    imagem_b64: str = "",
    timeout_seg: float = 50.0,
) -> Optional[Dict[str, Any]]:
    payload: Dict[str, Any] = {
        "model": modelo,
        "prompt": prompt,
        "format": "json",
        "stream": False,
        "options": {
            "temperature": 0.15,
            "num_predict": 680,
        },
    }
    if imagem_b64:
        payload["images"] = [imagem_b64]

    req = urllib.request.Request(
        f"{base_url.rstrip('/')}/api/generate",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout_seg) as resp:
        bruto = json.loads(resp.read().decode("utf-8") or "{}")
        texto_resp = str(bruto.get("response") or "").strip()
        if not texto_resp:
            return None
        texto_resp = re.sub(r"^```(?:json)?\s*|\s*```$", "", texto_resp, flags=re.IGNORECASE).strip()
        parsed = json.loads(texto_resp)
        return parsed if isinstance(parsed, dict) else None


def _construir_prompt_arquivistico_fcja(
    nome_arquivo: str,
    contexto_fcja: str,
    texto_extraido: str,
    tem_imagem: bool,
) -> str:
    lista_nucleos_txt = "\n".join(
        f"  {idx + 1}. {n['nome']}" for idx, n in enumerate(CATALOGO_NUCLEOS_FCJA)
    )
    instrucao_fonte = (
        "Analise visualmente a imagem do documento histórico/arquivístico anexada"
        if tem_imagem and not texto_extraido
        else "Analise o conteúdo textual extraído e o contexto arquivístico abaixo"
    )
    bloco_texto = (
        f"\nTRECHO EXTRAÍDO DO DOCUMENTO:\n\"\"\"\n{texto_extraido[:3600]}\n\"\"\"\n"
        if texto_extraido
        else "\n(Sem camada de texto prévia — baseie-se na imagem e no contexto da série.)\n"
    )
    return (
        f"Você é um arquivista especialista em descrição NOBRADE e e-ARQ Brasil v2 na Fundação Casa de José Américo (FCJA, Paraíba).\n"
        f"{instrucao_fonte} para sugerir metadados precisos em Português do Brasil, SEM inventar fatos.\n\n"
        f"ARQUIVO: {nome_arquivo}\n"
        f"CONTEXTO DO ACERVO: {contexto_fcja}\n"
        f"NÚCLEOS DE PESQUISA DA FCJA (escolha o número mais adequado em nucleoNumero, ou 0 se incerto):\n{lista_nucleos_txt}\n"
        f"{bloco_texto}\n"
        "Retorne EXCLUSIVAMENTE um objeto JSON válido com estas chaves exatas:\n"
        "{\n"
        '  "tituloSugerido": "título conciso sugerido",\n'
        '  "autor": "entidade ou pessoa produtora (se identificável, senão vazio)",\n'
        '  "redator": "pessoa que redigiu/assinou (se identificável, senão vazio)",\n'
        '  "originador": "órgão/instituição remetente no cabeçalho (se identificável, senão vazio)",\n'
        '  "destinatario": "destinatário (se identificável, senão vazio)",\n'
        '  "anoProducao": 2026,\n'
        '  "dataDocumentoOriginal": "data ou período do original ex: 1932, 14/08/1932, 1921-1926 (ou vazio)",\n'
        '  "tipologia": "espécie ex: Relatório, Ofício, Ata, Portaria, Manual, Formulário, Correspondência / Carta, Fotografia, Manuscrito, Nota técnica",\n'
        '  "genero": "Textual | Iconográfico | Cartográfico | Sonoro | Audiovisual | Textual / Tabular",\n'
        '  "statusDocumento": "ORIGINAL | MINUTA | COPIA",\n'
        '  "estadoConservacao": "Bom | Regular (Com manchas/dobras) | Frágil (Suporte delicado)",\n'
        '  "setorOrigem": "setor interno identificado (ex: GEDA, Digitalih, Hemeroteca, Museu, ou vazio)",\n'
        '  "nucleoNumero": 0,\n'
        '  "descricao": "descrição de âmbito e conteúdo padrão NOBRADE (2 a 4 frases claras contextualizando o documento)",\n'
        '  "pontosAcesso": ["termo 1", "termo 2", "termo 3", "termo 4"],\n'
        '  "indicioLgpd": false,\n'
        '  "motivoLgpd": "descreva apenas se houver dados pessoais sensíveis/CPF/prontuário"\n'
        "}"
    )


def gerar_sugestao_metadados_assistida(
    db: Session,
    caminho_arquivo: str,
    nome_arquivo: str,
    arranjo_no_id: str = "",
    ordem_id: str = "",
    modelo_preferido: str = "",
    url_ollama_override: str = "",
) -> Dict[str, Any]:
    """
    Pipeline completo ampliado para todas as 4 abas da Captura / Edição.
    """
    nome_limpo = nome_arquivo or os.path.basename(caminho_arquivo)
    ext_real = os.path.splitext(nome_limpo)[1].lower().lstrip(".")

    # 1. Camada Determinística: Herança Quadro de Arranjo + CODEARQ + Ordem Digitalih + Metrologia
    heranca = resolver_heranca_arquivistica(
        db=db,
        nome_arquivo=nome_limpo,
        arranjo_no_id=arranjo_no_id,
        ordem_id=ordem_id,
    )
    metro = calcular_dimensoes_fisicas_arquivo(caminho_arquivo, ext=ext_real)

    # 2. Camada de Pré-Extração Local (Texto nativo / Páginas / Software / OCR + Heurísticas Completas)
    extracao = extrair_texto_e_propriedades_arquivo(caminho_arquivo, nome_limpo)
    heuristica = analisar_heuristicas_e_lgpd(
        texto=extracao["textoExtraido"],
        nome_arquivo=nome_limpo,
        propriedades_nativas=extracao["propriedadesNativas"],
        total_paginas=int(extracao.get("totalPaginas") or 1),
        eh_nato_digital=bool(extracao.get("ehNatoDigital", True)),
        produtor_software=str(extracao.get("produtorSoftware") or ""),
    )

    # 2b. Classificador Semântico da Aba 2 (Núcleo, Sigla, PCD, Quadro de Arranjo e Dossiê Aberto)
    aba2_sem = classificar_semanticamente_aba2(
        db=db,
        texto=extracao["textoExtraido"],
        nome_arquivo=nome_limpo,
        total_paginas=int(extracao.get("totalPaginas") or 1),
        ja_tem_arranjo=bool(heranca["detectadoPorCodearqNome"]),
    )

    perfil_q2_sugerido = heranca["perfilQuadro2"] or ""
    if not perfil_q2_sugerido:
        aval_auto = avaliar_conformidade_quadro2(
            ext=ext_real,
            categoria=heuristica["tipologiaSugerida"] or "",
            suporte_fisico=heranca["suporteFisico"] or heuristica["suporteFisicoSugerido"] or "",
            resolucao_dpi=int(metro.get("resolucaoDpi") or 0),
            compressao_matriz=str(metro.get("compressaoMatriz") or ""),
            modo_cor=str(metro.get("modoCor") or ""),
            profundidade_cor=str(metro.get("profundidadeCor") or ""),
        )
        cat_perfil = aval_auto.get("codigoPerfilQuadro2") or ""
        if cat_perfil and cat_perfil != "NATO_DIGITAL":
            perfil_q2_sugerido = cat_perfil

    # 3. Camada de IA Local (Ollama Multimodal / Texto) — se disponível
    status_ia = diagnosticar_ollama_local(url_ollama_override)
    resposta_ia: Optional[Dict[str, Any]] = None
    modelo_usado = ""
    modo_execucao = "HEURISTICA_E_CLASSIFICADOR_SEMANTICO_LOCAL"
    aviso_ia = ""

    if status_ia["ollamaOnline"] and status_ia["modelosInstalados"]:
        texto_disp = extracao["textoExtraido"]
        img_b64 = extracao["imagemBase64"]

        usar_visao = False
        if modelo_preferido and modelo_preferido in status_ia["modelosInstalados"]:
            modelo_usado = modelo_preferido
            usar_visao = bool(img_b64 and _eh_modelo_visao(modelo_usado))
        elif len(texto_disp) >= 80 and status_ia["modeloTextoAtivo"]:
            modelo_usado = status_ia["modeloTextoAtivo"]
            usar_visao = False
        elif img_b64 and status_ia["modeloVisaoAtivo"]:
            modelo_usado = status_ia["modeloVisaoAtivo"]
            usar_visao = True
        elif status_ia["modeloTextoAtivo"]:
            modelo_usado = status_ia["modeloTextoAtivo"]
            usar_visao = False

        if modelo_usado:
            prompt = _construir_prompt_arquivistico_fcja(
                nome_arquivo=nome_limpo,
                contexto_fcja=heranca["contextoPromptIa"],
                texto_extraido=texto_disp,
                tem_imagem=usar_visao,
            )
            try:
                resposta_ia = _chamar_ollama_generate(
                    base_url=status_ia["ollamaBaseUrl"],
                    modelo=modelo_usado,
                    prompt=prompt,
                    imagem_b64=img_b64 if usar_visao else "",
                )
                if resposta_ia:
                    modo_execucao = (
                        f"OLLAMA_VISAO ({modelo_usado})"
                        if usar_visao
                        else f"OLLAMA_TEXTO ({modelo_usado})"
                    )
            except Exception as e:
                aviso_ia = f"Falha/timeout no Ollama ({modelo_usado}): {e}. Aplicado classificador semântico local."

    # 4. Consolidação Final Ampliada (4 Abas Completas)
    nucleo_final = aba2_sem["nucleoSugerido"]
    sigla_final = aba2_sem["siglaSugerida"]
    if not nucleo_final and resposta_ia:
        try:
            idx_n = int(resposta_ia.get("nucleoNumero") or 0)
            if 1 <= idx_n <= len(CATALOGO_NUCLEOS_FCJA):
                nucleo_final = CATALOGO_NUCLEOS_FCJA[idx_n - 1]["nome"]
                sigla_final = CATALOGO_NUCLEOS_FCJA[idx_n - 1]["sigla"]
        except Exception:
            pass

    arranjo_id_final = (
        heranca["arranjoNoId"]
        if heranca["detectadoPorCodearqNome"]
        else (aba2_sem["arranjoNoIdSemantico"] or heranca["arranjoNoId"])
    )
    codearq_final = (
        heranca["codearqCompleto"]
        if heranca["detectadoPorCodearqNome"]
        else (aba2_sem["codearqSemantico"] or heranca["codearqCompleto"])
    )
    caminho_final = (
        heranca["caminhoHierarquico"]
        if heranca["detectadoPorCodearqNome"]
        else (aba2_sem["caminhoArranjoSemantico"] or heranca["caminhoHierarquico"])
    )
    unidade_final = (
        heranca["unidadeInformacao"]
        if heranca["detectadoPorCodearqNome"]
        else (
            "ADMINISTRATIVO_APEPB"
            if aba2_sem["tipoAtividadeSugerido"] == "Atividade-Meio"
            else (aba2_sem["unidadeInformacaoSemantica"] or heranca["unidadeInformacao"])
        )
    )

    pontos_lista: List[str] = []
    if resposta_ia and isinstance(resposta_ia.get("pontosAcesso"), list):
        pontos_lista = [str(x).strip() for x in resposta_ia["pontosAcesso"] if str(x).strip()][:5]
    elif resposta_ia and isinstance(resposta_ia.get("pontosAcesso"), str):
        pontos_lista = [
            x.strip() for x in re.split(r"[;,]", resposta_ia["pontosAcesso"]) if x.strip()
        ][:5]

    if len(pontos_lista) < 3:
        for p_h in heuristica["pontosAcessoHeuristicos"]:
            if p_h not in pontos_lista:
                pontos_lista.append(p_h)
            if len(pontos_lista) >= 5:
                break
    if len(pontos_lista) < 3 and heranca["tituloNivelArranjo"]:
        pontos_lista.append(heranca["tituloNivelArranjo"])
    if len(pontos_lista) < 3:
        pontos_lista.append("Acervo FCJA")

    descricao_fallback = ""
    if extracao["textoExtraido"]:
        resumo_limpo = re.sub(r"\s+", " ", extracao["textoExtraido"])[:320].strip()
        contexto_rotulo = heranca["tituloNivelArranjo"] or nucleo_final or "Acervo FCJA"
        descricao_fallback = (
            f"Documento vinculado a '{contexto_rotulo}'. "
            f"Conteúdo identificado: \"{resumo_limpo}...\""
        )
    elif heranca["ambitoNivel"]:
        descricao_fallback = (
            f"Item vinculado à série '{heranca['tituloNivelArranjo']}' ({heranca['codearqCompleto']}). "
            f"{heranca['ambitoNivel']}"
        )
    elif heuristica["assuntoNativo"]:
        descricao_fallback = heuristica["assuntoNativo"]

    descricao_final = str((resposta_ia or {}).get("descricao") or "").strip() or descricao_fallback

    indicio_lgpd_final = bool(
        heuristica["indicioDadosPessoaisLgpd"] or (resposta_ia or {}).get("indicioLgpd")
    )
    motivos_lgpd_final = list(heuristica["motivosLgpd"])
    if (resposta_ia or {}).get("motivoLgpd"):
        m_ia = str(resposta_ia["motivoLgpd"]).strip()
        if m_ia and m_ia.lower() not in ("nenhum", "não", "nao", "false", "n/a"):
            motivos_lgpd_final.append(m_ia)

    nivel_acesso_sug = (
        "RESTRITO_LGPD"
        if indicio_lgpd_final
        else (heranca["condicoesAcessoNivel"] or "OSTENSIVO")
    )
    hipotese_sug = (
        heuristica["hipoteseLegalSugerida"]
        or (
            "Art. 31 da Lei Federal nº 12.527/2011 (LAI) c/c Lei nº 13.709/2018 (LGPD)"
            if indicio_lgpd_final
            else ""
        )
    )

    ano_ia = 0
    if resposta_ia and str(resposta_ia.get("anoProducao") or "").isdigit():
        v_a = int(resposta_ia["anoProducao"])
        if 1800 <= v_a <= 2030:
            ano_ia = v_a
    ano_final = heuristica["anoProducaoSugerido"] or ano_ia

    data_orig_final = (
        _limpar_eco_prompt_ia((resposta_ia or {}).get("dataDocumentoOriginal"))
        or heuristica["dataDocumentoOriginalSugerida"]
        or heranca["datasExtremasNivel"]
    )

    status_ia_doc = _limpar_eco_prompt_ia((resposta_ia or {}).get("statusDocumento")).upper()
    status_doc_final = (
        status_ia_doc
        if status_ia_doc in ("ORIGINAL", "MINUTA", "COPIA") and heuristica["statusDocumentoSugerido"] == "ORIGINAL"
        else heuristica["statusDocumentoSugerido"]
    )

    conservacao_ia = _limpar_eco_prompt_ia((resposta_ia or {}).get("estadoConservacao"))
    conservacao_validas = {
        "Bom",
        "Regular (Com manchas/dobras)",
        "Frágil (Suporte delicado)",
        "Em Restauração",
    }
    estado_conservacao_final = conservacao_ia if conservacao_ia in conservacao_validas else ""

    sugestoes = {
        # Aba 1 — Identificação & Contexto
        "tituloSugerido": _limpar_eco_prompt_ia((resposta_ia or {}).get("tituloSugerido")) or heuristica["tituloNativo"],
        "anoProducao": ano_final,
        "dataDocumentoOriginal": data_orig_final,
        "tipologia": _limpar_eco_prompt_ia((resposta_ia or {}).get("tipologia")) or heuristica["tipologiaSugerida"],
        "genero": _limpar_eco_prompt_ia((resposta_ia or {}).get("genero")) or heuristica["generoSugerido"],
        "meio": heuristica["meioSugerido"],
        "autor": _limpar_eco_prompt_ia((resposta_ia or {}).get("autor")) or heuristica["autorNativo"],
        "redator": _limpar_eco_prompt_ia((resposta_ia or {}).get("redator")),
        "originador": _limpar_eco_prompt_ia((resposta_ia or {}).get("originador")) or heuristica["originadorSugerido"],
        "destinatario": _limpar_eco_prompt_ia((resposta_ia or {}).get("destinatario")),
        "descricao": descricao_final,
        # Aba 2 — Arranjo, PCD, Núcleo & Dossiê
        "detectadoPorCodearqNome": heranca["detectadoPorCodearqNome"],
        "nucleo": nucleo_final,
        "sigla": codearq_final if heranca["detectadoPorCodearqNome"] else (sigla_final or codearq_final),
        "tipoAtividade": aba2_sem["tipoAtividadeSugerido"],
        "nivelDescricao": aba2_sem["nivelDescricaoSugerido"],
        "arranjoNoId": arranjo_id_final,
        "codearqCompleto": codearq_final,
        "caminhoHierarquico": caminho_final,
        "unidadeInformacao": unidade_final,
        "codigoClassificacaoPcd": aba2_sem["codigoClassificacaoPcd"],
        "descricaoCodigoPcd": aba2_sem["descricaoCodigoPcd"],
        "dossieId": aba2_sem["dossieIdSugerido"],
        "dossieRotulo": aba2_sem["dossieRotuloSugerido"],
        # Aba 3 — Acesso (LAI/LGPD) & Físico
        "statusDocumento": status_doc_final,
        "pontosAcesso": "; ".join(pontos_lista[:5]),
        "nivelAcesso": nivel_acesso_sug,
        "hipoteseLegal": hipotese_sug,
        "previsaoDesclassificacao": heuristica["previsaoDesclassificacaoSugerida"],
        "indicioDadosPessoaisLgpd": indicio_lgpd_final,
        "motivosLgpd": motivos_lgpd_final,
        "localizacaoFisica": heranca["localAcomodacao"],
        "suporteFisico": heranca["suporteFisico"] or heuristica["suporteFisicoSugerido"],
        "quantidadeItensFisicos": heranca["quantidadeItensFisicos"] or heuristica["quantidadeItensSugerida"],
        "observacaoDescritiva": heuristica["observacaoDescritivaSugerida"],
        # Aba 4 — Digitalih & Técnico (Quadros 1–3)
        "estadoConservacao": estado_conservacao_final,
        "setorOrigem": heranca["setorOrigem"] or str((resposta_ia or {}).get("setorOrigem") or heuristica["setorOrigemSugerido"] or "").strip(),
        "higienizadoDesmetalizado": heranca["higienizadoDesmetalizado"],
        "perfilQuadro2": perfil_q2_sugerido,
        "sistemaIluminacao": heranca["sistemaIluminacao"],
        "metrologiaResumo": {
            "resolucaoDpi": metro.get("resolucaoDpi") or 0,
            "dimensoesFisicas": metro.get("dimensoesFisicasTexto") or "",
            "modoCor": metro.get("modoCor") or "",
            "profundidadeCor": metro.get("profundidadeCor") or "",
        },
    }

    return {
        "sucesso": True,
        "arquivoAnalisado": nome_limpo,
        "modoExecucao": modo_execucao,
        "ollamaOnline": status_ia["ollamaOnline"],
        "modeloUtilizado": modelo_usado,
        "fonteTexto": extracao["fonteTexto"],
        "caracteresExtraidos": len(extracao["textoExtraido"]),
        "aviso": aviso_ia or status_ia["avisoConexao"],
        "sugestoes": sugestoes,
    }

"""
Serviço de Nomenclatura Padronizada CODEARQ (SRP) — SIGAD FCJA.
Implementa as regras obrigatórias de nomeação de pastas (Pré-SIP / Pacotes SIP) e
objetos digitais (representantes digitais) estabelecidas em:
  - Apêndice 1 (pág. 36) de 'Requisitos de Utilização do Archivematica e do AtoM da FCJA'
  - Quadro 3 / Nota de Rodapé 6 (pág. 17) de 'Diretrizes para Digitalização de Documentos da FCJA'

Regras oficiais:
  1. Proibido / Não recomendado: espaços, letras com acento, cedilha ('ç'/'Ç'), símbolos e pontos no tronco;
  2. Obrigatório: iniciar pelo CODEARQ (BR_PB_FCJA), separar siglas dos níveis por subtraço ('_')
     e aplicar zeros à esquerda em números sequenciais (ex.: 0001).
"""

import os
import re
import unicodedata
from typing import Any, Dict, List


CODEARQ_ENTIDADE_FCJA = "BR_PB_FCJA"


def remover_acentos_e_cedilha(texto: str) -> str:
    norm = unicodedata.normalize("NFKD", str(texto or ""))
    return "".join(c for c in norm if not unicodedata.combining(c))


def sanitizar_segmento_codearq(texto: str, manter_caixa: bool = False) -> str:
    """
    Converte qualquer texto em um segmento válido do padrão CODEARQ FCJA:
    apenas letras ASCII (A-Z / a-z), dígitos (0-9) e subtraço ('_'), sem espaços, acentos ou pontos.
    """
    sem_acento = remover_acentos_e_cedilha(texto).strip()
    limpo = re.sub(r"[^A-Za-z0-9_]+", "_", sem_acento)
    limpo = re.sub(r"_+", "_", limpo).strip("_")
    if not manter_caixa:
        return limpo.upper()
    return limpo


def validar_sigla_nivel(sigla: str) -> Dict[str, Any]:
    """
    Valida uma sigla de nível do Plano de Classificação / Quadro de Arranjo conforme o Apêndice 1 (pág. 36):
    sem espaços/acentos/símbolos e preferencialmente entre 2 e 12 caracteres (recomendado 3 a 9).
    """
    original = str(sigla or "").strip()
    padronizada = sanitizar_segmento_codearq(original)
    avisos: List[str] = []

    if not padronizada:
        return {
            "valida": False,
            "siglaPadronizada": "",
            "avisos": ["A sigla do nível não pode ser vazia."],
        }

    if original != padronizada and original.upper() != padronizada:
        avisos.append(
            "Foram removidos espaços, acentos, cedilhas ou pontos proibidos pelo Apêndice 1 da FCJA."
        )

    if len(padronizada) < 2 or len(padronizada) > 16:
        avisos.append(
            "O Apêndice 1 recomenda siglas controladas curtas (idealmente entre 3 e 9 caracteres)."
        )

    return {
        "valida": True,
        "siglaPadronizada": padronizada,
        "avisos": avisos,
    }


def compor_codearq_hierarquico(
    sigla_setor: str,
    siglas_niveis: List[str],
    prefixo_entidade: str = CODEARQ_ENTIDADE_FCJA,
) -> str:
    """
    Compõe o identificador CODEARQ completo de um nível do Quadro de Arranjo.
    Exemplo: BR_PB_FCJA_AG_AJAA_GPVP_SBGP_SRCORR
    """
    partes = [sanitizar_segmento_codearq(prefixo_entidade or CODEARQ_ENTIDADE_FCJA)]
    setor_limpo = sanitizar_segmento_codearq(sigla_setor)
    if setor_limpo:
        partes.append(setor_limpo)
    for s in siglas_niveis:
        seg = sanitizar_segmento_codearq(s)
        if seg:
            partes.append(seg)
    return "_".join(partes)


def gerar_nome_representante_digital_codearq(
    codearq_base: str,
    sequencial: int = 1,
    ext: str = "tif",
    zeros_esquerda: int = 4,
) -> str:
    """
    Gera o nome único e definitivo do representante digital conforme Nota 6 (pág. 17 das Diretrizes)
    e Apêndice 1 (pág. 36 dos Requisitos):
      Ex.: BR_PB_FCJA_AG_AJAA_GPVP_SRCORR_0001.tif
    """
    tronco = sanitizar_segmento_codearq(codearq_base or CODEARQ_ENTIDADE_FCJA)
    num_str = str(max(1, int(sequencial))).zfill(max(3, zeros_esquerda))
    ext_limpa = re.sub(r"[^a-z0-9]", "", str(ext or "tif").lower().lstrip(".")) or "tif"
    return f"{tronco}_{num_str}.{ext_limpa}"


def gerar_nome_pacote_transferencia_sip(
    codearq_ou_titulo_nivel: str,
    complemento_opcional: str = "",
) -> str:
    """
    Gera o 'Nome da transferência' (2º campo da Figura 8, pág. 21 dos Requisitos do Archivematica)
    a partir do nível do Plano de Classificação Documental (Fundo, Grupo, Subgrupo, Série ou Subsérie),
    garantindo conformidade com o Apêndice 1 (sem espaços, acentos, cedilha ou pontos).
    """
    base = sanitizar_segmento_codearq(codearq_ou_titulo_nivel, manter_caixa=False)
    comp = sanitizar_segmento_codearq(complemento_opcional, manter_caixa=False)
    if comp and not base.endswith(comp):
        return f"{base}_{comp}"
    return base or f"{CODEARQ_ENTIDADE_FCJA}_TRANSFERENCIA"


def diagnosticar_conformidade_nome_arquivo(
    nome_arquivo: str,
    codearq_esperado: str = "",
    sequencial_sugerido: int = 1,
) -> Dict[str, Any]:
    """
    Inspeciona se o nome de um arquivo ou pasta cumpre todas as regras do Apêndice 1 (pág. 36):
      - Sem espaços;
      - Sem letras acentuadas ou cedilha ('ç');
      - Sem pontos extras além da extensão;
      - Iniciado por CODEARQ (BR_PB_FCJA_) e separado por underline ('_').
    """
    nome = os.path.basename(str(nome_arquivo or "").strip())
    tronco, ext_com_ponto = os.path.splitext(nome)
    ext = ext_com_ponto.lstrip(".").lower() or "tif"

    violacoes: List[str] = []
    if " " in tronco:
        violacoes.append("Contém espaços em branco (proibido pelo Apêndice 1).")
    if tronco != remover_acentos_e_cedilha(tronco):
        violacoes.append("Contém acentos ou cedilha 'ç' (proibido pelo Apêndice 1).")
    if "." in tronco:
        violacoes.append("Contém ponto '.' no meio do identificador (proibido pelo Apêndice 1).")
    if re.search(r"[^A-Za-z0-9_]", remover_acentos_e_cedilha(tronco)):
        violacoes.append("Contém símbolos ou hífens fora do padrão alfanumérico + subtraço ('_').")
    if not tronco.upper().startswith("BR_PB_FCJA"):
        violacoes.append("Não inicia pelo CODEARQ institucional 'BR_PB_FCJA'.")

    if codearq_esperado:
        sugestao = gerar_nome_representante_digital_codearq(
            codearq_base=codearq_esperado,
            sequencial=sequencial_sugerido,
            ext=ext,
        )
    else:
        tronco_limpo = sanitizar_segmento_codearq(tronco) or f"{CODEARQ_ENTIDADE_FCJA}_0001"
        if not tronco_limpo.startswith("BR_PB_FCJA"):
            tronco_limpo = f"{CODEARQ_ENTIDADE_FCJA}_{tronco_limpo}"
        sugestao = f"{tronco_limpo}.{ext}"

    return {
        "conforme": len(violacoes) == 0,
        "nomeAnalisado": nome,
        "violacoes": violacoes,
        "sugestaoPadronizada": sugestao,
    }

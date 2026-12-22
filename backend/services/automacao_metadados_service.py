"""
Serviço de Herança Arquivística Multinível (NOBRADE / Quadro de Arranjo FCJA + Ordem Digitalih),
Auto-Detecção de Prefixo CODEARQ e Classificação Semântica da Aba 2 (Núcleo, Arranjo, PCD e Dossiê)
— SIGAD FCJA (SRP).
"""

import os
import re
import unicodedata
from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy.orm import Session

from models.dossie import UnidadeArquivamentoModel
from models.ordem_digitalizacao import OrdemDigitalizacaoModel
from models.pcd_ttd import ClassePcdModel
from models.quadro_arranjo import NoQuadroArranjoModel


# Catálogo oficial dos 16 Núcleos de Pesquisa da FCJA sincronizado com frontend/src/components/ged/data.ts
CATALOGO_NUCLEOS_FCJA: List[Dict[str, Any]] = [
    {
        "nome": "Manuscritos de José Américo de Almeida: identificação e descrição de documentos",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NMJAA",
        "termos": ["manuscrito", "nmjaa", "danielle alves", "cartas de jose americo", "correspondencia", "autograf"],
    },
    {
        "nome": "Acervo audiovisual da FCJA: imagem e memória",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NAFCJA",
        "termos": ["audiovisual", "nafcja", "joao de lima gomes", "fotografia", "icone", "imagem e memoria", "video", "filme", "sonoro", "diagnostico"],
    },
    {
        "nome": "A Paraíba e seus problemas: permanências e transformações",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NPBP",
        "termos": ["npbp", "permanencias e transformacoes", "secas", "paraiba e seus problemas"],
    },
    {
        "nome": "1930 A caminho do centenário: convergências bibliográficas e fontes digitais (BR 1930)",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NBR1930",
        "termos": ["nbr1930", "br 1930", "revolucao de 1930", "centenario", "jivago", "alianca liberal", "1930"],
    },
    {
        "nome": "Partituras de uma história pela democracia: as conexões artísticas e políticas entre José Siqueira e José Américo de Almeida",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NJSJAA",
        "termos": ["njsjaa", "conexoes artisticas", "partituras de uma historia"],
    },
    {
        "nome": "Maestro José Siqueira: Memórias da Música para o futuro",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NMJS",
        "termos": ["nmjs", "jose siqueira", "maestro", "partitura", "sinfonia", "musica"],
    },
    {
        "nome": "Por uma cartografia dos lugares de consciência na Paraíba: trajetos do patrimônio cultural por meio da memória das violações de direitos humanos e da resistência",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NCMR",
        "termos": ["ncmr", "lugares de consciencia", "direitos humanos", "ditadura", "resistencia", "dops", "memorial da democracia", "fernanda andrade"],
    },
    {
        "nome": "O modernismo na Paraíba: a revista Era Nova e a Novela Reflexões de uma cabra",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NRENN",
        "termos": ["nrenn", "reflexoes de uma cabra", "novela", "luiz mario burity"],
    },
    {
        "nome": "Os Modernismos na Paraíba e o Circuito de Comunicação da Revista Era Nova (1921-1926)",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NMREN",
        "termos": ["nmren", "era nova", "eranova", "modernismo", "1921", "1926", "alomia abrantes"],
    },
    {
        "nome": "De A Paraíba e seus problemas à A Bagaceira: Itinerários literários de José Américo de Almeida",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NPBPB",
        "termos": ["npbpb", "bagaceira", "itinerarios literarios", "literatura", "romance"],
    },
    {
        "nome": "Imprensa e cultura na Paraíba: os circuitos de comunicação das revistas Ilustração e Manaíra (1930-1940)",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NRIM",
        "termos": ["nrim", "revista ilustracao", "manaira", "imprensa e cultura", "periodico", "hemeroteca"],
    },
    {
        "nome": "Modernização digital do acervo da Fundação Casa de José Américo: estruturando a preservação e o acesso",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NMD",
        "termos": ["nmd", "modernizacao digital", "digitalizacao", "digitalih", "josemar henrique", "diretrizes", "controle de qualidade", "matriz digital"],
    },
    {
        "nome": "Repositório Arquivístico Digital Confiável da produção do Projeto Preservação e Difusão do Acervo da FCJA",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NRDCARQ",
        "termos": ["nrdcarq", "rdc-arq", "rdcarq", "archivematica", "atom", "e-arq", "sigad", "oais", "pacote sip", "aip", "dip", "rayan", "barbara carvalho", "lucia de fatima"],
    },
    {
        "nome": "Mapeamento do Patrimônio Arqueológico da Paraíba",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NMAPB",
        "termos": ["nmapb", "arqueolog", "sitio arqueologico", "adriana machado", "rupestre"],
    },
    {
        "nome": "Entre Termos e Conceitos: Uma Pesquisa Documental sobre Educação Patrimonial",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NEP",
        "termos": ["nep", "educacao patrimonial", "giovanna barroca", "termos e conceitos"],
    },
    {
        "nome": "Sustentabilidade e Diversidade: Pesquisa ação na Mata da Falésia de Cabo Branco",
        "sigla": "BR_PB_FCJA_GEDA_GOP_PPMD_NMFCB",
        "termos": ["nmfcb", "mata da falesia", "falesia", "cabo branco", "sustentabilidade", "meio ambiente", "franklin roosevelt", "marcus vinicius"],
    },
]

TERMOS_ATIVIDADE_MEIO_APEPB = (
    "folha de pagamento",
    "licitacao",
    "pregao",
    "nota de empenho",
    "nota fiscal",
    "almoxarifado",
    "ferias",
    "diarias",
    "ponto eletronico",
    "recursos humanos",
    "orcamento anual",
    "prestacao de contas financeira",
    "apepb",
)


def _normalizar_ascii(texto: str) -> str:
    sem_acento = "".join(
        c for c in unicodedata.normalize("NFD", texto or "") if unicodedata.category(c) != "Mn"
    )
    return sem_acento.lower()


def _tokenizar_relevante(texto: str) -> List[str]:
    norm = _normalizar_ascii(texto)
    stopwords = {
        "para", "como", "sobre", "entre", "pela", "pelo", "este", "esta", "arquivo",
        "documento", "fundacao", "casa", "jose", "americo", "fcja", "paraiba", "projeto",
        "nucleo", "pesquisa", "acervo", "serie", "fundo", "grupo",
    }
    return [t for t in re.findall(r"[a-z0-9]{4,}", norm) if t not in stopwords]


def detectar_no_arranjo_por_nome_arquivo(
    db: Session,
    nome_arquivo: str,
) -> Optional[NoQuadroArranjoModel]:
    """
    Se o nome do arquivo iniciar com um código CODEARQ (ex.: BR_PB_FCJA_AG_AJAA_..._0001.tif),
    localiza o nó mais específico (maior prefixo) cadastrado no Quadro de Arranjo da FCJA.
    """
    tronco = os.path.splitext(os.path.basename(nome_arquivo or ""))[0].upper().strip()
    tronco_norm = re.sub(r"[^A-Z0-9_]", "_", tronco)
    if not tronco_norm.startswith("BR_PB_FCJA"):
        return None

    nos = db.query(NoQuadroArranjoModel).filter(NoQuadroArranjoModel.ativo == 1).all()
    melhor: Optional[NoQuadroArranjoModel] = None
    maior_len = 0
    for no in nos:
        cod = (no.codearq_completo or "").upper().strip()
        if not cod:
            continue
        if tronco_norm == cod or tronco_norm.startswith(cod + "_"):
            if len(cod) > maior_len:
                melhor = no
                maior_len = len(cod)
    return melhor


def classificar_semanticamente_aba2(
    db: Session,
    texto: str,
    nome_arquivo: str,
    total_paginas: int = 1,
    ja_tem_arranjo: bool = False,
) -> Dict[str, Any]:
    """
    Infere automaticamente os campos da Aba 2 (Núcleo Produtor, Sigla NOBRADE, Tipo de Atividade,
    Nível de Descrição, Quadro de Arranjo, Classe PCD e Dossiê Aberto) cruzando o texto do documento
    com os registros reais cadastrados no banco do SIGAD FCJA.
    """
    base_busca = _normalizar_ascii(f"{nome_arquivo} {(texto or '')[:5000]}")
    resultado: Dict[str, Any] = {
        "nucleoSugerido": "",
        "siglaSugerida": "",
        "tipoAtividadeSugerido": "Atividade-Fim",
        "nivelDescricaoSugerido": "Item",
        "arranjoNoIdSemantico": "",
        "codearqSemantico": "",
        "caminhoArranjoSemantico": "",
        "unidadeInformacaoSemantica": "",
        "codigoClassificacaoPcd": "",
        "descricaoCodigoPcd": "",
        "dossieIdSugerido": "",
        "dossieRotuloSugerido": "",
    }

    if not base_busca.strip():
        return resultado

    # 1. Tipo de Atividade (Atividade-Meio APEPB vs. Atividade-Fim FCJA)
    hits_meio = sum(1 for t in TERMOS_ATIVIDADE_MEIO_APEPB if t in base_busca)
    if hits_meio >= 2:
        resultado["tipoAtividadeSugerido"] = "Atividade-Meio"

    # 2. Nível de Descrição (Item vs. Dossiê)
    if total_paginas >= 15 and re.search(r"\bprocesso\s+n[ºo°]?|\bdossi[êe]\b|\bautos\b", base_busca):
        resultado["nivelDescricaoSugerido"] = "Dossiê"

    # 3. Melhor Núcleo de Pesquisa da FCJA
    melhor_nuc: Optional[Dict[str, Any]] = None
    melhor_score_nuc = 0
    for item_nuc in CATALOGO_NUCLEOS_FCJA:
        sc = 0
        for termo in item_nuc["termos"]:
            if termo in base_busca:
                sc += 3 if len(termo) >= 6 else 1
        if sc > melhor_score_nuc:
            melhor_score_nuc = sc
            melhor_nuc = item_nuc

    if melhor_nuc and melhor_score_nuc >= 2:
        resultado["nucleoSugerido"] = melhor_nuc["nome"]
        resultado["siglaSugerida"] = melhor_nuc["sigla"]

    # 4. Match Semântico no Quadro de Arranjo FCJA (quando o nome do arquivo não trazia CODEARQ)
    if not ja_tem_arranjo and resultado["tipoAtividadeSugerido"] == "Atividade-Fim":
        nos = db.query(NoQuadroArranjoModel).filter(NoQuadroArranjoModel.ativo == 1).all()
        melhor_no: Optional[NoQuadroArranjoModel] = None
        melhor_sc_no = 0
        for no in nos:
            sc = 0
            sigla_low = (no.sigla_nivel or "").lower()
            if len(sigla_low) >= 4 and re.search(rf"\b{re.escape(sigla_low)}\b", base_busca):
                sc += 4
            tokens_no = set(_tokenizar_relevante(f"{no.titulo} {no.ambito_conteudo}"))
            for tk in tokens_no:
                if tk in base_busca:
                    sc += 2
            # Dá leve preferência a Série/Subsérie em vez de Fundo genérico
            if sc > 0 and no.nivel_descricao in ("Série", "Subsérie"):
                sc += 1
            if sc > melhor_sc_no:
                melhor_sc_no = sc
                melhor_no = no

        if melhor_no is not None and melhor_sc_no >= 5:
            resultado["arranjoNoIdSemantico"] = melhor_no.id
            resultado["codearqSemantico"] = melhor_no.codearq_completo or ""
            resultado["caminhoArranjoSemantico"] = melhor_no.caminho_hierarquico or ""
            resultado["unidadeInformacaoSemantica"] = melhor_no.unidade_informacao or "ARQUIVO"

    # 5. Match Semântico na Tabela PCD / TTD (Classes cadastradas no banco)
    classes_pcd = (
        db.query(ClassePcdModel)
        .filter(
            ClassePcdModel.ativa == 1,
            ClassePcdModel.tipo_atividade == resultado["tipoAtividadeSugerido"],
        )
        .all()
    )
    melhor_cl: Optional[ClassePcdModel] = None
    melhor_sc_cl = 0
    for cl in classes_pcd:
        sc = 0
        if (cl.codigo or "").lower() in base_busca:
            sc += 6
        for tk in set(_tokenizar_relevante(f"{cl.titulo} {cl.atividade} {cl.subfuncao}")):
            if tk in base_busca:
                sc += 2
        if sc > melhor_sc_cl:
            melhor_sc_cl = sc
            melhor_cl = cl

    if melhor_cl is not None and melhor_sc_cl >= 4:
        resultado["codigoClassificacaoPcd"] = melhor_cl.codigo
        resultado["descricaoCodigoPcd"] = melhor_cl.titulo

    # 6. Match Semântico em Dossiês / Processos Abertos
    dossies_abertos = (
        db.query(UnidadeArquivamentoModel)
        .filter(UnidadeArquivamentoModel.status_dossie == "ABERTO")
        .all()
    )
    melhor_dos: Optional[UnidadeArquivamentoModel] = None
    melhor_sc_dos = 0
    for dos in dossies_abertos:
        sc = 0
        cod_d = (dos.codigo_dossie or "").lower()
        if cod_d and cod_d in base_busca:
            sc += 8
        for tk in set(_tokenizar_relevante(f"{dos.titulo} {dos.descricao}")):
            if tk in base_busca:
                sc += 2
        if resultado["nucleoSugerido"] and dos.nucleo == resultado["nucleoSugerido"]:
            sc += 2
        if sc > melhor_sc_dos:
            melhor_sc_dos = sc
            melhor_dos = dos

    if melhor_dos is not None and melhor_sc_dos >= 5:
        resultado["dossieIdSugerido"] = str(melhor_dos.id)
        resultado["dossieRotuloSugerido"] = f"{melhor_dos.codigo_dossie} — {melhor_dos.titulo}"

    return resultado


def resolver_heranca_arquivistica(
    db: Session,
    nome_arquivo: str = "",
    arranjo_no_id: str = "",
    ordem_id: str = "",
) -> Dict[str, Any]:
    """
    Consolida todos os metadados normativos determinísticos herdados do Quadro de Arranjo
    e/ou da Ordem de Digitalização (Digitalih — Quadro 1).
    """
    no_detectado_nome = detectar_no_arranjo_por_nome_arquivo(db, nome_arquivo)
    no_arranjo: Optional[NoQuadroArranjoModel] = None

    if arranjo_no_id and arranjo_no_id not in ("NENHUM", "null", "None"):
        no_arranjo = (
            db.query(NoQuadroArranjoModel)
            .filter(NoQuadroArranjoModel.id == str(arranjo_no_id))
            .first()
        )
    if no_detectado_nome is not None:
        no_arranjo = no_detectado_nome

    ordem: Optional[OrdemDigitalizacaoModel] = None
    if ordem_id and ordem_id not in ("NENHUMA", "null", "None"):
        ordem = (
            db.query(OrdemDigitalizacaoModel)
            .filter(OrdemDigitalizacaoModel.id == str(ordem_id))
            .first()
        )
        if ordem and not no_arranjo and ordem.arranjo_no_id:
            no_arranjo = (
                db.query(NoQuadroArranjoModel)
                .filter(NoQuadroArranjoModel.id == str(ordem.arranjo_no_id))
                .first()
            )

    herdados: Dict[str, Any] = {
        "detectadoPorCodearqNome": no_detectado_nome is not None,
        "arranjoNoId": "",
        "codearqCompleto": "",
        "tituloNivelArranjo": "",
        "caminhoHierarquico": "",
        "unidadeInformacao": "",
        "datasExtremasNivel": "",
        "ambitoNivel": "",
        "condicoesAcessoNivel": "",
        "ordemCodigo": "",
        "setorOrigem": "",
        "localAcomodacao": "",
        "higienizadoDesmetalizado": None,
        "perfilQuadro2": "",
        "sistemaIluminacao": "",
        "suporteFisico": "",
        "quantidadeItensFisicos": "",
    }

    partes_contexto = ["Instituição Custodiadora: Fundação Casa de José Américo (FCJA — Paraíba, Brasil)."]

    if no_arranjo is not None:
        herdados["arranjoNoId"] = no_arranjo.id
        herdados["codearqCompleto"] = no_arranjo.codearq_completo or ""
        herdados["tituloNivelArranjo"] = no_arranjo.titulo or ""
        herdados["caminhoHierarquico"] = no_arranjo.caminho_hierarquico or ""
        herdados["unidadeInformacao"] = no_arranjo.unidade_informacao or "ARQUIVO"
        herdados["datasExtremasNivel"] = no_arranjo.datas_extremas or ""
        herdados["ambitoNivel"] = no_arranjo.ambito_conteudo or ""
        herdados["condicoesAcessoNivel"] = no_arranjo.condicoes_acesso or "OSTENSIVO"

        partes_contexto.append(
            f"Unidade FCJA: {no_arranjo.unidade_informacao} | "
            f"Quadro de Arranjo: {no_arranjo.caminho_hierarquico or no_arranjo.titulo} "
            f"(CODEARQ: {no_arranjo.codearq_completo})."
        )
        if no_arranjo.datas_extremas:
            partes_contexto.append(f"Datas extremas da série/fundo: {no_arranjo.datas_extremas}.")
        if no_arranjo.ambito_conteudo:
            partes_contexto.append(f"Contexto arquivístico da série: {no_arranjo.ambito_conteudo}.")

    if ordem is not None:
        herdados["ordemCodigo"] = ordem.codigo_ordem or ""
        herdados["setorOrigem"] = ordem.setor_origem or ""
        herdados["localAcomodacao"] = ordem.local_acomodacao or ""
        herdados["higienizadoDesmetalizado"] = bool(ordem.higienizado_desmetalizado)
        herdados["perfilQuadro2"] = ordem.perfil_quadro2_planejado or ""
        herdados["suporteFisico"] = ordem.suporte_predominante or ""
        herdados["quantidadeItensFisicos"] = ordem.quantidade_itens or ""
        if not herdados["unidadeInformacao"] and ordem.unidade_informacao:
            herdados["unidadeInformacao"] = ordem.unidade_informacao

        sc_low = (ordem.scanner_selecionado or "").lower()
        if "booktek" in sc_low:
            herdados["sistemaIluminacao"] = "Iluminação LED Difusa — BookTEK 5 Scan2Net"
        elif "czur" in sc_low:
            herdados["sistemaIluminacao"] = "Iluminação Integrada — CZUR Planetary Scanner"
        elif "negativo" in sc_low:
            herdados["sistemaIluminacao"] = "Luz Transmitida / Mesa de Luz (Negativos/Diapositivos)"
        else:
            herdados["sistemaIluminacao"] = "Iluminação Planetária LED Controlada (Digitalih)"

        partes_contexto.append(
            f"Ordem Digitalih {ordem.codigo_ordem}: Conjunto '{ordem.titulo_conjunto}', "
            f"Setor de origem '{ordem.setor_origem}', Suporte '{ordem.suporte_predominante}'."
        )

    herdados["contextoPromptIa"] = " ".join(partes_contexto)
    return herdados

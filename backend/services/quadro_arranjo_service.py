"""
Serviço do Plano de Classificação Documental / Quadro de Arranjo Multinível (NOBRADE) — SIGAD FCJA (SRP).
Gerencia a árvore hierárquica das 3 Unidades de Informação da FCJA (Arquivo, Biblioteca e Museu):
  Fundo -> Grupo -> Subgrupo -> Série -> Subsérie
com cálculo automático do CODEARQ (BR_PB_FCJA_...) e numeração sequencial de itens com zeros à esquerda.
"""

import re
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from models.documento import DocumentoModel
from models.quadro_arranjo import NoQuadroArranjoModel
from services.auditoria_service import registrar_evento
from services.nomenclatura_codearq_service import (
    compor_codearq_hierarquico,
    gerar_nome_pacote_transferencia_sip,
    gerar_nome_representante_digital_codearq,
    sanitizar_segmento_codearq,
    validar_sigla_nivel,
)


NIVEIS_NOBRADE_VALIDOS = ("Fundo", "Grupo", "Subgrupo", "Série", "Subsérie")
UNIDADES_INFORMACAO_FCJA = ("ARQUIVO", "BIBLIOTECA", "MUSEU")


def serializar_no_arranjo(no: NoQuadroArranjoModel, total_docs: int = 0) -> Dict[str, Any]:
    return {
        "id": no.id,
        "parentId": no.parent_id or "",
        "unidadeInformacao": no.unidade_informacao or "ARQUIVO",
        "siglaSetor": no.sigla_setor or "AG",
        "nivelDescricao": no.nivel_descricao or "Fundo",
        "siglaNivel": no.sigla_nivel or "",
        "titulo": no.titulo or "",
        "codearqCompleto": no.codearq_completo or "",
        "nomeTransferenciaSipSugerido": gerar_nome_pacote_transferencia_sip(no.codearq_completo),
        "caminhoHierarquico": no.caminho_hierarquico or no.titulo,
        "datasExtremas": no.datas_extremas or "",
        "ambitoConteudo": no.ambito_conteudo or "",
        "historiaArquivistica": no.historia_arquivistica or "",
        "sistemaArranjo": no.sistema_arranjo or "",
        "condicoesAcesso": no.condicoes_acesso or "OSTENSIVO",
        "proximoSequencialItem": no.proximo_sequencial_item or 1,
        "ordem": no.ordem or 1,
        "ativo": bool(no.ativo),
        "totalDocumentos": total_docs,
        "criadoEm": no.criado_em or "",
        "criadoPor": no.criado_por or "sistema",
    }


def _recalcular_subarvore(db: Session, todos_nos: List[NoQuadroArranjoModel]) -> None:
    mapa = {n.id: n for n in todos_nos}

    def obter_ancestrais(n: NoQuadroArranjoModel) -> List[NoQuadroArranjoModel]:
        cadeia = [n]
        atual = n
        visitados = {n.id}
        while atual.parent_id and atual.parent_id in mapa and atual.parent_id not in visitados:
            pai = mapa[atual.parent_id]
            visitados.add(pai.id)
            cadeia.append(pai)
            atual = pai
        cadeia.reverse()
        return cadeia

    for no in todos_nos:
        ancestrais = obter_ancestrais(no)
        raiz = ancestrais[0]
        no.unidade_informacao = raiz.unidade_informacao
        no.sigla_setor = raiz.sigla_setor
        siglas = [a.sigla_nivel for a in ancestrais]
        no.codearq_completo = compor_codearq_hierarquico(raiz.sigla_setor, siglas)
        no.caminho_hierarquico = " > ".join(
            f"[{a.nivel_descricao}] {a.titulo}" for a in ancestrais
        )


def popular_quadro_arranjo_inicial(db: Session) -> None:
    """
    Popula o Quadro de Arranjo Multinível da FCJA com os fundos, grupos, subgrupos e séries
    reais documentados nas Diretrizes de Digitalização e nos Requisitos do Archivematica da FCJA.
    """
    if db.query(NoQuadroArranjoModel).count() > 0:
        return

    agora = datetime.now().strftime("%d/%m/%Y %H:%M:%S")
    nos_seed: List[NoQuadroArranjoModel] = []

    def add_no(
        no_id: str,
        parent_id: str,
        unidade: str,
        setor: str,
        nivel: str,
        sigla: str,
        titulo: str,
        datas: str = "",
        ambito: str = "",
        ordem: int = 1,
    ) -> str:
        n = NoQuadroArranjoModel(
            id=no_id,
            parent_id=parent_id,
            unidade_informacao=unidade,
            sigla_setor=setor,
            nivel_descricao=nivel,
            sigla_nivel=sanitizar_segmento_codearq(sigla),
            titulo=titulo,
            codearq_completo=f"TMP_{no_id}",
            caminho_hierarquico=titulo,
            datas_extremas=datas,
            ambito_conteudo=ambito,
            historia_arquivistica="Acervo sob custódia permanente da Fundação Casa de José Américo (FCJA).",
            sistema_arranjo="Funcional / Cronológico",
            condicoes_acesso="OSTENSIVO",
            proximo_sequencial_item=1,
            ordem=ordem,
            ativo=1,
            criado_em=agora,
            criado_por="sistema",
        )
        nos_seed.append(n)
        return no_id

    # 1. UNIDADE: ARQUIVO — Fundo Arquivo José Américo de Almeida (Pág. 20 dos Requisitos)
    f_ajaa = add_no(
        "arr-ajaa", "", "ARQUIVO", "AG", "Fundo", "AJAA",
        "Arquivo José Américo de Almeida", "1887-1980",
        "Documentos pessoais, correspondências, manuscritos literários e atuação pública de José Américo de Almeida.", 1
    )
    g_ajaa_vp = add_no(
        "arr-ajaa-gpvp", f_ajaa, "ARQUIVO", "AG", "Grupo", "GPVP",
        "Vida Privada", "1900-1980", "Registros de âmbito pessoal, familiar e intelectual.", 1
    )
    sg_ajaa_rp = add_no(
        "arr-ajaa-sbgp", g_ajaa_vp, "ARQUIVO", "AG", "Subgrupo", "SBGP",
        "Registros Pessoais", "1910-1980", "Documentação pessoal e epistolar.", 1
    )
    sr_ajaa_corr = add_no(
        "arr-ajaa-srcorr", sg_ajaa_rp, "ARQUIVO", "AG", "Série", "CORRESPONDENCIAS",
        "Correspondências", "1920-1980", "Cartas, telegramas e cartões recebidos e expedidos.", 1
    )
    add_no(
        "arr-ajaa-sbscartas30", sr_ajaa_corr, "ARQUIVO", "AG", "Subsérie", "CARTAS1930",
        "Correspondências Políticas e Literárias (1930-1945)", "1930-1945",
        "Missivas trocadas durante a Revolução de 1930, Ministério da Viação e Era Vargas.", 1
    )
    add_no(
        "arr-ajaa-srmanusc", sg_ajaa_rp, "ARQUIVO", "AG", "Série", "MANUSCRITOS",
        "Manuscritos e Originais Literários", "1922-1978",
        "Originais datilografados e manuscritos de obras como A Bagaceira e A Paraíba e seus Problemas.", 2
    )
    g_ajaa_vpub = add_no(
        "arr-ajaa-gpvpub", f_ajaa, "ARQUIVO", "AG", "Grupo", "GPVPUB",
        "Vida Pública e Governamental", "1930-1975", "Atuação como Ministro, Governador da Paraíba e Senador.", 2
    )
    add_no(
        "arr-ajaa-sratos", g_ajaa_vpub, "ARQUIVO", "AG", "Série", "ATOSGOV",
        "Atos, Despachos e Dossiês Administrativos", "1930-1956", "Dossiês de gestão pública.", 1
    )

    # 2. UNIDADE: ARQUIVO — Fundo Arquivo Ronaldo Cunha Lima (Figuras 11 e 16, págs. 27 e 30)
    f_arcl = add_no(
        "arr-arcl", "", "ARQUIVO", "AG", "Fundo", "ARCL",
        "Arquivo Ronaldo Cunha Lima", "1932-2011",
        "Originais e cópias da documentação produzida e recebida por Ronaldo Cunha Lima.", 2
    )
    g_arcl_vp = add_no(
        "arr-arcl-gp", f_arcl, "ARQUIVO", "AG", "Grupo", "GP",
        "Vida Privada", "1950-2011", "Documentação privada e poética.", 1
    )
    add_no(
        "arr-arcl-sr", g_arcl_vp, "ARQUIVO", "AG", "Série", "SR",
        "Registros Pessoais e Profissionais", "1955-2011", "Cartas, poemas e registros profissionais.", 1
    )

    # 3. UNIDADE: ARQUIVO — Memorial da Democracia / DOPS-PB (Págs. 19, 20 e 30)
    f_adops = add_no(
        "arr-adops", "", "ARQUIVO", "MDPB", "Fundo", "ADOPS",
        "Arquivo Delegacia de Ordem Política e Social da Paraíba (DOPS-PB)", "1930-1985",
        "Fichas individuais e processos do Memorial da Democracia da Paraíba.", 3
    )
    add_no(
        "arr-adops-fichas", f_adops, "ARQUIVO", "MDPB", "Série", "FICHAS",
        "Fichas Pessoais", "1935-1985", "Fichas individuais digitalizadas em matriz TIFF e derivada PDF.", 1
    )
    add_no(
        "arr-adops-proc", f_adops, "ARQUIVO", "MDPB", "Série", "PROCESSOS",
        "Processos e Prontuários", "1935-1985", "Dossiês e prontuários investigativos.", 2
    )

    # 4. UNIDADE: ARQUIVO — Fundo Maestro José Siqueira
    f_ajs = add_no(
        "arr-ajs", "", "ARQUIVO", "AC", "Fundo", "AJS",
        "Arquivo Maestro José Siqueira", "1925-1985",
        "Partituras musicais, correspondências artísticas e registros sonoros.", 4
    )
    add_no(
        "arr-ajs-part", f_ajs, "ARQUIVO", "AC", "Série", "PARTITURAS",
        "Partituras e Arranjos Musicais", "1930-1982", "Partituras manuscritas e impressas.", 1
    )

    # 5. UNIDADE: BIBLIOTECA — Hemeroteca e Periódicos Históricos
    f_bib = add_no(
        "arr-bib-hem", "", "BIBLIOTECA", "BIB", "Fundo", "HMPB",
        "Hemeroteca e Coleções Bibliográficas Raras da FCJA", "1921-1960",
        "Periódicos literários e históricos custodiados pela Biblioteca da FCJA.", 5
    )
    add_no(
        "arr-bib-eranova", f_bib, "BIBLIOTECA", "BIB", "Série", "ERANOVA",
        "Revista Era Nova (1921-1926)", "1921-1926", "Exemplares digitalizados do modernismo paraibano.", 1
    )
    add_no(
        "arr-bib-ilustr", f_bib, "BIBLIOTECA", "BIB", "Série", "ILUSTRACAO",
        "Revistas Ilustração e Manaíra (1930-1940)", "1930-1940", "Periódicos culturais da década de 1930.", 2
    )

    # 6. UNIDADE: MUSEU — Acervo Museológico e Iconográfico Casa de José Américo
    f_mus = add_no(
        "arr-mus-mcja", "", "MUSEU", "MUS", "Fundo", "MCJA",
        "Acervo Museológico e Iconográfico Casa de José Américo", "1890-1990",
        "Fotografias, negativos, gravuras, cartazes e registros tridimensionais do Museu da FCJA.", 6
    )
    add_no(
        "arr-mus-foto", f_mus, "MUSEU", "MUS", "Série", "ICONOGRAFIA",
        "Fotografias, Negativos e Diapositivos", "1900-1985",
        "Ampliações fotográficas e negativos (3000 DPI conforme Quadro 2).", 1
    )

    _recalcular_subarvore(db, nos_seed)
    db.add_all(nos_seed)
    db.commit()


def listar_quadro_arranjo(
    db: Session,
    unidade_informacao: Optional[str] = None,
    apenas_ativos: bool = False,
) -> Dict[str, Any]:
    popular_quadro_arranjo_inicial(db)
    q = db.query(NoQuadroArranjoModel)
    if unidade_informacao and unidade_informacao.upper() not in ("TODAS", "TODOS", ""):
        q = q.filter(NoQuadroArranjoModel.unidade_informacao == unidade_informacao.upper())
    if apenas_ativos:
        q = q.filter(NoQuadroArranjoModel.ativo == 1)

    nos = q.order_by(NoQuadroArranjoModel.ordem.asc(), NoQuadroArranjoModel.titulo.asc()).all()

    # Conta documentos vinculados a cada nó
    docs_arranjo = (
        db.query(DocumentoModel.arranjo_no_id)
        .filter(DocumentoModel.arranjo_no_id != "")
        .all()
    )
    contagem: Dict[str, int] = {}
    for (aid,) in docs_arranjo:
        if aid:
            contagem[str(aid)] = contagem.get(str(aid), 0) + 1

    lista_plana = [serializar_no_arranjo(n, contagem.get(n.id, 0)) for n in nos]

    # Monta também representação em árvore aninhada
    mapa_arvore: Dict[str, Dict[str, Any]] = {
        item["id"]: {**item, "filhos": []} for item in lista_plana
    }
    raizes: List[Dict[str, Any]] = []
    for item in lista_plana:
        pid = item["parentId"]
        nodo = mapa_arvore[item["id"]]
        if pid and pid in mapa_arvore:
            mapa_arvore[pid]["filhos"].append(nodo)
        else:
            raizes.append(nodo)

    return {
        "totalNos": len(lista_plana),
        "unidades": list(UNIDADES_INFORMACAO_FCJA),
        "niveisNobrade": list(NIVEIS_NOBRADE_VALIDOS),
        "nos": lista_plana,
        "arvore": raizes,
    }


def criar_no_quadro_arranjo(
    db: Session,
    dados: Dict[str, Any],
    usuario_responsavel: str = "arquivista",
    ip_origem: str = "127.0.0.1",
) -> Dict[str, Any]:
    parent_id = str(dados.get("parentId") or "").strip()
    nivel = str(dados.get("nivelDescricao") or ("Grupo" if parent_id else "Fundo")).strip()
    if nivel not in NIVEIS_NOBRADE_VALIDOS:
        raise ValueError(f"Nível de descrição inválido. Use um de: {', '.join(NIVEIS_NOBRADE_VALIDOS)}.")

    titulo = str(dados.get("titulo") or "").strip()
    if len(titulo) < 2:
        raise ValueError("Informe o título do nível do Plano de Classificação / Quadro de Arranjo.")

    val_sigla = validar_sigla_nivel(dados.get("siglaNivel") or "")
    if not val_sigla["valida"]:
        raise ValueError(val_sigla["avisos"][0])
    sigla_pad = val_sigla["siglaPadronizada"]

    pai: Optional[NoQuadroArranjoModel] = None
    if parent_id:
        pai = db.query(NoQuadroArranjoModel).filter(NoQuadroArranjoModel.id == parent_id).first()
        if not pai:
            raise ValueError("Nível superior (pai) não encontrado no Quadro de Arranjo.")
        unidade = pai.unidade_informacao
        setor = pai.sigla_setor
        codearq_novo = f"{pai.codearq_completo}_{sigla_pad}"
    else:
        unidade = str(dados.get("unidadeInformacao") or "ARQUIVO").strip().upper()
        if unidade not in UNIDADES_INFORMACAO_FCJA:
            unidade = "ARQUIVO"
        setor = sanitizar_segmento_codearq(dados.get("siglaSetor") or "AG") or "AG"
        codearq_novo = compor_codearq_hierarquico(setor, [sigla_pad])

    existente = (
        db.query(NoQuadroArranjoModel)
        .filter(NoQuadroArranjoModel.codearq_completo == codearq_novo)
        .first()
    )
    if existente:
        raise ValueError(f"Já existe um nível cadastrado com o CODEARQ '{codearq_novo}'.")

    agora = datetime.now().strftime("%d/%m/%Y %H:%M:%S")
    novo = NoQuadroArranjoModel(
        id=f"arr-{uuid.uuid4().hex[:10]}",
        parent_id=parent_id,
        unidade_informacao=unidade,
        sigla_setor=setor,
        nivel_descricao=nivel,
        sigla_nivel=sigla_pad,
        titulo=titulo,
        codearq_completo=codearq_novo,
        caminho_hierarquico="",
        datas_extremas=str(dados.get("datasExtremas") or "").strip(),
        ambito_conteudo=str(dados.get("ambitoConteudo") or "").strip(),
        historia_arquivistica=str(dados.get("historiaArquivistica") or "").strip(),
        sistema_arranjo=str(dados.get("sistemaArranjo") or "Funcional / Cronológico").strip(),
        condicoes_acesso=str(dados.get("condicoesAcesso") or "OSTENSIVO").strip(),
        proximo_sequencial_item=1,
        ordem=int(dados.get("ordem") or 1),
        ativo=1,
        criado_em=agora,
        criado_por=usuario_responsavel,
    )
    db.add(novo)
    db.flush()

    todos = db.query(NoQuadroArranjoModel).all()
    _recalcular_subarvore(db, todos)

    registrar_evento(
        db=db,
        categoria_evento="PROCEDIMENTAL",
        tipo_evento="CADASTRO_NIVEL_QUADRO_ARRANJO",
        usuario_responsavel=usuario_responsavel,
        ip_origem=ip_origem,
        detalhes=(
            f"Nível '{nivel}' ('{titulo}') cadastrado na Unidade '{unidade}' "
            f"com CODEARQ '{novo.codearq_completo}'."
        ),
    )
    db.commit()
    db.refresh(novo)
    return serializar_no_arranjo(novo, 0)


def editar_no_quadro_arranjo(
    db: Session,
    no_id: str,
    dados: Dict[str, Any],
    usuario_responsavel: str = "arquivista",
    ip_origem: str = "127.0.0.1",
) -> Dict[str, Any]:
    no = db.query(NoQuadroArranjoModel).filter(NoQuadroArranjoModel.id == no_id).first()
    if not no:
        raise ValueError("Nível não encontrado no Quadro de Arranjo.")

    codearq_antigo = no.codearq_completo

    if "titulo" in dados and str(dados["titulo"]).strip():
        no.titulo = str(dados["titulo"]).strip()
    if "nivelDescricao" in dados and dados["nivelDescricao"] in NIVEIS_NOBRADE_VALIDOS:
        no.nivel_descricao = dados["nivelDescricao"]
    if "siglaNivel" in dados and str(dados["siglaNivel"]).strip():
        val = validar_sigla_nivel(dados["siglaNivel"])
        if val["valida"]:
            no.sigla_nivel = val["siglaPadronizada"]
    if not no.parent_id:
        if "unidadeInformacao" in dados and str(dados["unidadeInformacao"]).upper() in UNIDADES_INFORMACAO_FCJA:
            no.unidade_informacao = str(dados["unidadeInformacao"]).upper()
        if "siglaSetor" in dados and str(dados["siglaSetor"]).strip():
            no.sigla_setor = sanitizar_segmento_codearq(dados["siglaSetor"])

    for campo_json, attr in (
        ("datasExtremas", "datas_extremas"),
        ("ambitoConteudo", "ambito_conteudo"),
        ("historiaArquivistica", "historia_arquivistica"),
        ("sistemaArranjo", "sistema_arranjo"),
        ("condicoesAcesso", "condicoes_acesso"),
    ):
        if campo_json in dados and dados[campo_json] is not None:
            setattr(no, attr, str(dados[campo_json]).strip())
    if "ativo" in dados and dados["ativo"] is not None:
        no.ativo = 1 if dados["ativo"] else 0

    todos = db.query(NoQuadroArranjoModel).all()
    _recalcular_subarvore(db, todos)

    # Propaga atualização de CODEARQ e caminho aos documentos já vinculados a este nó
    docs_vinc = db.query(DocumentoModel).filter(DocumentoModel.arranjo_no_id == no.id).all()
    for d in docs_vinc:
        d.codearq_referencia = no.codearq_completo
        d.caminho_arranjo = no.caminho_hierarquico
        d.unidade_informacao = no.unidade_informacao

    registrar_evento(
        db=db,
        categoria_evento="PROCEDIMENTAL",
        tipo_evento="EDICAO_NIVEL_QUADRO_ARRANJO",
        usuario_responsavel=usuario_responsavel,
        ip_origem=ip_origem,
        detalhes=(
            f"Nível '{no.titulo}' atualizado (CODEARQ anterior: {codearq_antigo} -> atual: {no.codearq_completo})."
        ),
    )
    db.commit()
    db.refresh(no)
    return serializar_no_arranjo(no, len(docs_vinc))


def excluir_no_quadro_arranjo(
    db: Session,
    no_id: str,
    usuario_responsavel: str = "arquivista",
    ip_origem: str = "127.0.0.1",
) -> Dict[str, Any]:
    no = db.query(NoQuadroArranjoModel).filter(NoQuadroArranjoModel.id == no_id).first()
    if not no:
        raise ValueError("Nível não encontrado no Quadro de Arranjo.")

    tem_filhos = (
        db.query(NoQuadroArranjoModel).filter(NoQuadroArranjoModel.parent_id == no_id).count() > 0
    )
    if tem_filhos:
        raise ValueError("Remova ou mova os subníveis filhos antes de excluir este nível.")

    qtd_docs = db.query(DocumentoModel).filter(DocumentoModel.arranjo_no_id == no_id).count()
    if qtd_docs > 0:
        raise ValueError(
            f"Não é permitido excluir o nível '{no.codearq_completo}' pois há {qtd_docs} documento(s) vinculado(s)."
        )

    dados_exc = serializar_no_arranjo(no, 0)
    db.delete(no)
    registrar_evento(
        db=db,
        categoria_evento="PROCEDIMENTAL",
        tipo_evento="EXCLUSAO_NIVEL_QUADRO_ARRANJO",
        usuario_responsavel=usuario_responsavel,
        ip_origem=ip_origem,
        detalhes=f"Nível '{dados_exc['titulo']}' ({dados_exc['codearqCompleto']}) removido do Quadro de Arranjo.",
    )
    db.commit()
    return dados_exc


def sugerir_nomes_lote_codearq(
    db: Session,
    no_id: str,
    arquivos: List[str],
) -> Dict[str, Any]:
    """
    Sugere nomes padronizados pelo Apêndice 1 (CODEARQ + '_' + 0001) para uma lista de arquivos
    a partir de um nó do Quadro de Arranjo (Fundo, Grupo, Subgrupo, Série ou Subsérie).
    """
    no = db.query(NoQuadroArranjoModel).filter(NoQuadroArranjoModel.id == no_id).first()
    if not no:
        raise ValueError("Nível do Quadro de Arranjo não encontrado.")

    seq_base = max(1, int(no.proximo_sequencial_item or 1))
    qtd_existentes = db.query(DocumentoModel).filter(DocumentoModel.arranjo_no_id == no.id).count()
    inicio = max(seq_base, qtd_existentes + 1)

    sugestoes: List[Dict[str, str]] = []
    for idx, nome_orig in enumerate(arquivos):
        ext = (nome_orig.rsplit(".", 1)[-1] if "." in nome_orig else "tif").lower()
        novo_nome = gerar_nome_representante_digital_codearq(
            codearq_base=no.codearq_completo,
            sequencial=inicio + idx,
            ext=ext,
        )
        sugestoes.append({"original": nome_orig, "padronizadoCodearq": novo_nome})

    return {
        "noId": no.id,
        "codearqBase": no.codearq_completo,
        "sequencialInicial": inicio,
        "sugestoes": sugestoes,
    }


def sugerir_nomes_lote_sigla_nucleo(
    db: Session,
    sigla_nucleo: str,
    arquivos: List[str],
    nucleo: str = "",
) -> Dict[str, Any]:
    """
    Sugere nomes padronizados pelo Apêndice 1 a partir da Sigla do Núcleo Produtor
    (ex.: BR_PB_FCJA_GEDA_GOP_PPMD_NAFCJA_0001.xlsx), calculando automaticamente o próximo
    sequencial livre com base nos documentos já capturados com esse prefixo no acervo.
    """
    prefixo = sanitizar_segmento_codearq(sigla_nucleo or "")
    if not prefixo:
        raise ValueError("Selecione um Núcleo Produtor válido com sigla definida.")

    padrao_seq = re.compile(rf"^{re.escape(prefixo)}_(\d+)(?:\.[A-Za-z0-9]+)?$", re.IGNORECASE)
    docs_existentes = (
        db.query(DocumentoModel.nome)
        .filter(DocumentoModel.nome.ilike(f"{prefixo}_%"))
        .all()
    )

    maior_seq = 0
    for (nome_doc,) in docs_existentes:
        m = padrao_seq.match(str(nome_doc or "").strip())
        if m:
            maior_seq = max(maior_seq, int(m.group(1)))

    inicio = max(1, maior_seq + 1, len(docs_existentes) + 1)

    sugestoes: List[Dict[str, str]] = []
    for idx, nome_orig in enumerate(arquivos):
        ext = (nome_orig.rsplit(".", 1)[-1] if "." in nome_orig else "pdf").lower()
        novo_nome = gerar_nome_representante_digital_codearq(
            codearq_base=prefixo,
            sequencial=inicio + idx,
            ext=ext,
        )
        sugestoes.append({"original": nome_orig, "padronizadoSiglaNucleo": novo_nome})

    return {
        "nucleo": nucleo,
        "siglaBase": prefixo,
        "sequencialInicial": inicio,
        "sugestoes": sugestoes,
    }

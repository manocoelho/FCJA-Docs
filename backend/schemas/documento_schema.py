from typing import Optional
from pydantic import BaseModel


class DocUpdateSchema(BaseModel):
    nome: str
    categoria: str
    ano: int
    nucleo: str
    sigla: Optional[str] = None
    descricao: Optional[str] = None
    autor: Optional[str] = None
    redator: Optional[str] = None
    originador: Optional[str] = None
    destinatario: Optional[str] = None
    genero: Optional[str] = None
    status_documento: Optional[str] = None
    meio: Optional[str] = None
    nivel_acesso: Optional[str] = None
    hipotese_legal: Optional[str] = None
    previsao_desclassificacao: Optional[str] = None
    tipo_atividade: Optional[str] = None
    codigo_classificacao: Optional[str] = None
    descricao_codigo: Optional[str] = None
    dossie_id: Optional[str] = None
    unidade_informacao: Optional[str] = None
    arranjo_no_id: Optional[str] = None
    nivel_descricao: Optional[str] = None
    data_documento_original: Optional[str] = None
    pontos_acesso: Optional[str] = None
    localizacao_fisica: Optional[str] = None
    suporte_fisico: Optional[str] = None
    quantidade_itens_fisicos: Optional[str] = None
    acesso_fisico_permitido: Optional[str] = None
    estado_conservacao: Optional[str] = None
    higienizado_desmetalizado: Optional[bool] = None
    direitos_autorais: Optional[str] = None
    local_digitalizacao: Optional[str] = None
    setor_origem: Optional[str] = None
    observacao_descritiva: Optional[str] = None
    perfil_quadro2: Optional[str] = None
    sistema_iluminacao: Optional[str] = None
    software_captura: Optional[str] = None
    software_processamento_imagem: Optional[str] = None
    usuario_responsavel: Optional[str] = "sistema"
    papel_usuario: Optional[str] = ""


class AlteracaoSigiloSchema(BaseModel):
    nivel_acesso: str  # OSTENSIVO | RESTRITO_LGPD | SIGILOSO_LAI
    hipotese_legal: str = ""
    previsao_desclassificacao: str = ""
    justificativa: str
    usuario_responsavel: Optional[str] = "sistema"
    papel_usuario: Optional[str] = ""


class ReclassificacaoDocumentoSchema(BaseModel):
    codigo_classificacao: str
    descricao_codigo: str = ""
    tipo_atividade: str = "Atividade-Fim"
    justificativa: str
    usuario_responsavel: Optional[str] = "sistema"
    papel_usuario: Optional[str] = ""


class RegistroAcessoDocumentoSchema(BaseModel):
    tipo_acesso: str = "VISUALIZACAO"  # VISUALIZACAO | DOWNLOAD | INSPECAO_METADADOS
    usuario_responsavel: Optional[str] = "sistema"
    papel_usuario: Optional[str] = ""


class RelacaoDocumentoSchema(BaseModel):
    documento_alvo_id: str
    tipo_relacao: str = "REFERENCIA"  # REFERENCIA | COMPLEMENTA | RESPONDE_A | SUBSTITUI | VERSAO_DE
    nota: str = ""


class MovimentacaoFisicaSchema(BaseModel):
    acao: str = "EMPRESTIMO_CONSULTA"  # EMPRESTIMO_CONSULTA | ENVIO_RESTAURACAO | DEVOLUCAO_ACERVO | ATUALIZAR_LOCALIZACAO
    localizacao_fisica: str = ""
    solicitante: str = ""
    finalidade: str = ""
    prazo_devolucao: str = ""


class AssinaturaEletronicaSchema(BaseModel):
    senha_confirmacao: str
    motivo_assinatura: str = "Aprovação / Autenticação Arquivística"


class EliminacaoLoteSchema(BaseModel):
    ids_documentos: list[str]
    motivo_eliminacao: str = "CUMPRIMENTO_PRAZO_TTD"
    justificativa: str = ""
    usuario_responsavel: Optional[str] = "sistema"
    papel_usuario: Optional[str] = ""


class VerificacaoFixidadeResponseSchema(BaseModel):
    sucesso: bool
    documento_id: str
    numero_protocolo: str
    nome: str
    integro: bool
    status_fixidade: str
    hash_registrado: str
    hash_calculado: str
    verificado_em: str
    mensagem: str

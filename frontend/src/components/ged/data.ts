export interface ComponenteDigitalItem {
  id: string;
  documentoId: string;
  ordem: number;
  papelComponente: "PRINCIPAL" | "ANEXO" | "REPRESENTACAO_DIGITAL" | string;
  descricaoComponente: string;
  nomeArquivo: string;
  ext: string;
  formatoMime: string;
  tamanhoBytes: number;
  hashSha256: string;
  algoritmoHash: string;
  caminhoRelativo: string;
  url: string;
  criadoEm: string;
  ultimaVerificacao: string;
  statusFixidade: string;
}

export interface RelacaoDocumentoItem {
  documentoId: string;
  numeroProtocolo: string;
  nome: string;
  tipoRelacao: string;
  nota: string;
  registradoEm: string;
}

export interface AssinaturaEletronicaItem {
  id: string;
  signatarioNome: string;
  signatarioLogin: string;
  signatarioPapel: string;
  motivo: string;
  dataHora: string;
  timestampIso: string;
  versaoAssinada: string;
  hashDocumentoSha256: string;
  codigoVerificador: string;
}

export interface VersaoDocumentoItem {
  versao: string;
  nomeArquivo: string;
  statusDocumento: string;
  hashSha256: string;
  tamanhoBytes: number;
  url: string;
  arquivadaEm: string;
  arquivadaPor: string;
  notaSubstituicao: string;
}

export type Doc = {
  id: string;
  numeroProtocolo?: string | undefined;
  dossieId?: string | number | null | undefined;
  codigoDossie?: string | undefined;
  numeroVolume?: number | undefined;
  tipoAtividade?: string | undefined;
  codigoClassificacao?: string | undefined;
  descricaoCodigo?: string | undefined;
  descricao?: string | undefined;
  nome: string;
  ext: "pdf" | "xlsx" | "docx" | "tiff";
  categoria: string;
  ano: number;
  nucleo: string;
  sigla?: string | undefined;
  upload: string;
  hora?: string | undefined;
  url?: string | undefined;
  tamanho?: number | undefined;
  // Metadados e-ARQ Brasil v2, TTD, PREMIS & Conector OAIS Archivematica (Fases 1 a 4)
  autor?: string | undefined;
  redator?: string | undefined;
  originador?: string | undefined;
  destinatario?: string | undefined;
  genero?: string | undefined;
  statusDocumento?: "ORIGINAL" | "MINUTA" | "COPIA" | string | undefined;
  meio?: "DIGITAL" | "NAO_DIGITAL" | "HIBRIDO" | string | undefined;
  faseArquivistica?: "CORRENTE" | "INTERMEDIARIA" | "PERMANENTE" | string | undefined;
  prazoCorrenteAnos?: number | undefined;
  prazoIntermediariaAnos?: number | undefined;
  anoDestinacaoFinal?: number | undefined;
  destinacaoPrevista?: "GUARDA_PERMANENTE" | "ELIMINACAO" | string | undefined;
  nivelAcesso?: "OSTENSIVO" | "RESTRITO_LGPD" | "SIGILOSO_LAI" | string | undefined;
  hipoteseLegal?: string | undefined;
  previsaoDesclassificacao?: string | undefined;
  formatoMime?: string | undefined;
  hashSha256?: string | undefined;
  fixidadeVerificada?: boolean | undefined;
  ultimaVerificacaoFixidade?: string | undefined;
  usuarioCaptura?: string | undefined;
  pacoteSipId?: string | undefined;
  aipUuidArchivematica?: string | undefined;
  // Prioridade 2 (e-ARQ Brasil v2): Múltiplos Componentes, Relações Cruzadas e Documentos Físicos/Híbridos
  localizacaoFisica?: string | undefined;
  suporteFisico?: string | undefined;
  quantidadeItensFisicos?: string | undefined;
  statusGuardaFisica?: "DISPONIVEL_ACERVO" | "EMPRESTADO_CONSULTA" | "EM_RESTAURACAO" | string | undefined;
  detalheMovimentacaoFisica?: string | undefined;
  relacoes?: RelacaoDocumentoItem[] | undefined;
  totalComponentes?: number | undefined;
  componentes?: ComponenteDigitalItem[] | undefined;
  // Prioridade 3 (e-ARQ Brasil v2): Versões, Assinatura Eletrônica e Cópia Truncada LGPD
  versaoAtual?: string | undefined;
  historicoVersoes?: VersaoDocumentoItem[] | undefined;
  assinaturas?: AssinaturaEletronicaItem[] | undefined;
  ehCopiaTruncada?: boolean | undefined;
  documentoOriginalId?: string | undefined;
  motivoTarjamento?: string | undefined;
  // Digitalizadoras Unificadas & Metrologia Óptica 1:1 (Tamanho Físico Real sem régua física)
  origemCaptura?: string | undefined;
  resolucaoDpi?: number | undefined;
  larguraPx?: number | undefined;
  alturaPx?: number | undefined;
  larguraCm?: string | undefined;
  alturaCm?: string | undefined;
  dimensoesFisicas?: string | undefined;
  // Quadro de Arranjo Multinível NOBRADE, Quadros 1-5 e Apêndice 1 das Diretrizes FCJA
  unidadeInformacao?: "ARQUIVO" | "BIBLIOTECA" | "MUSEU" | "ADMINISTRATIVO_APEPB" | string | undefined;
  arranjoNoId?: string | undefined;
  codearqReferencia?: string | undefined;
  caminhoArranjo?: string | undefined;
  nivelDescricao?: string | undefined;
  dataDocumentoOriginal?: string | undefined;
  localDigitalizacao?: string | undefined;
  pontosAcesso?: string | undefined;
  estadoConservacao?: string | undefined;
  direitosAutorais?: string | undefined;
  setorOrigem?: string | undefined;
  higienizadoDesmetalizado?: boolean | undefined;
  profundidadeCor?: string | undefined;
  modoCor?: string | undefined;
  compressaoMatriz?: string | undefined;
  perfilCorIcc?: string | undefined;
  softwareCaptura?: string | undefined;
  sistemaOperacionalCaptura?: string | undefined;
  sistemaIluminacao?: string | undefined;
  perfilQuadro2?: string | undefined;
  dataModificacaoDerivada?: string | undefined;
  responsavelModificacaoDerivada?: string | undefined;
  softwareProcessamentoImagem?: string | undefined;
  acessoFisicoPermitido?: string | undefined;
  observacaoDescritiva?: string | undefined;
  statusCq?: "PENDENTE_CQ" | "APROVADO_CQ" | "REPROVADO_RECAPTURA" | string | undefined;
  responsavelCq?: string | undefined;
  dataCq?: string | undefined;
  conformidadeQuadro2?: "CONFORME" | "ALERTA_TECNICO" | "NATO_DIGITAL" | string | undefined;
  checklistCq?: Record<string, string> | undefined;
  observacoesCq?: string | undefined;
  resolucaoCq?: string | undefined;
};

export const SUPORTES_FISICOS_OPCOES = [
  "Papel Alcalino / Avulso",
  "Manuscrito em Papel Histórico",
  "Caderno / Livro Encadernado",
  "Partitura Musical Impressa/Manuscrita",
  "Fotografia em Papel / Ampliação",
  "Negativo Fotográfico / Diapositivo",
  "Fita Magnética / Cassete / Rolo Sonoro",
  "Disco Vinil / Suporte Fonográfico",
  "Mapa / Planta Cartográfica Física",
  "Caixa-Arquivo / Maço Documental",
] as const;

export const TIPOS_RELACAO_DOCUMENTAL_OPCOES = [
  { valor: "REFERENCIA", rotulo: "Referencia / Cita documento" },
  { valor: "COMPLEMENTA", rotulo: "Complementa / Anexo externo de" },
  { valor: "RESPONDE_A", rotulo: "Responde / Despacho referente a" },
  { valor: "SUBSTITUI", rotulo: "Substitui / Retifica documento" },
  { valor: "VERSAO_DE", rotulo: "Nova versão / Derivado de" },
] as const;

export const CLASSES_FIM_PADRAO = [
  {
    codigo: "FIM.100.01.001",
    titulo: "Inventário, Identificação e Descrição de Manuscritos de José Américo de Almeida",
    funcao: "FUNÇÃO FIM 100 — PESQUISA HISTÓRICA, LITERÁRIA E MEMÓRIA",
    prazoCorrenteAnos: 2,
    prazoIntermediariaAnos: 0,
    destinacaoFinal: "GUARDA_PERMANENTE",
  },
  {
    codigo: "FIM.100.02.001",
    titulo: "Dossiê e Estudos Críticos sobre o Modernismo na Paraíba e Revista Era Nova",
    funcao: "FUNÇÃO FIM 100 — PESQUISA HISTÓRICA, LITERÁRIA E MEMÓRIA",
    prazoCorrenteAnos: 2,
    prazoIntermediariaAnos: 2,
    destinacaoFinal: "GUARDA_PERMANENTE",
  },
  {
    codigo: "FIM.100.03.001",
    titulo: "Partituras, Registros Sonoros e Memória Musical (Maestro José Siqueira)",
    funcao: "FUNÇÃO FIM 100 — PESQUISA HISTÓRICA, LITERÁRIA E MEMÓRIA",
    prazoCorrenteAnos: 1,
    prazoIntermediariaAnos: 0,
    destinacaoFinal: "GUARDA_PERMANENTE",
  },
  {
    codigo: "FIM.200.01.001",
    titulo: "Matriz Digital, Fotografia e Acervo Audiovisual da FCJA (Imagem e Memória)",
    funcao: "FUNÇÃO FIM 200 — PRESERVAÇÃO DIGITAL, ARQUIVO E MUSEOLOGIA",
    prazoCorrenteAnos: 1,
    prazoIntermediariaAnos: 0,
    destinacaoFinal: "GUARDA_PERMANENTE",
  },
  {
    codigo: "FIM.200.02.001",
    titulo: "Especificação Técnica, Políticas de Preservação e Pacotes OAIS do RDC-Arq",
    funcao: "FUNÇÃO FIM 200 — PRESERVAÇÃO DIGITAL, ARQUIVO E MUSEOLOGIA",
    prazoCorrenteAnos: 2,
    prazoIntermediariaAnos: 3,
    destinacaoFinal: "GUARDA_PERMANENTE",
  },
  {
    codigo: "FIM.300.01.001",
    titulo: "Mapeamento Arqueológico, Cartografia de Lugares de Memória e Educação Patrimonial",
    funcao: "FUNÇÃO FIM 300 — PATRIMÔNIO CULTURAL, ARQUEOLOGIA E MEIO AMBIENTE",
    prazoCorrenteAnos: 2,
    prazoIntermediariaAnos: 2,
    destinacaoFinal: "GUARDA_PERMANENTE",
  },
  {
    codigo: "FIM.300.02.001",
    titulo: "Relatório Técnico de Pesquisa-Ação e Sustentabilidade (Mata da Falésia / Cabo Branco)",
    funcao: "FUNÇÃO FIM 300 — PATRIMÔNIO CULTURAL, ARQUEOLOGIA E MEIO AMBIENTE",
    prazoCorrenteAnos: 2,
    prazoIntermediariaAnos: 3,
    destinacaoFinal: "GUARDA_PERMANENTE",
  },
] as const;

export const STATUS_DOCUMENTO_OPCOES = [
  { valor: "ORIGINAL", rotulo: "Original (Capturado Oficial)" },
  { valor: "MINUTA", rotulo: "Minuta / Rascunho de Pesquisa" },
  { valor: "COPIA", rotulo: "Cópia Simples / Referência" },
] as const;

export const NIVEIS_ACESSO_OPCOES = [
  { valor: "OSTENSIVO", rotulo: "Ostensivo (Acesso Público / Livre)" },
  { valor: "RESTRITO_LGPD", rotulo: "Restrito — Informação Pessoal (LGPD)" },
  { valor: "SIGILOSO_LAI", rotulo: "Sigiloso — Restrição Legal (LAI)" },
] as const;

export const TIPOS = ["Planilhas", "Relatórios", "Notas Fiscais", "Formulários", "Currículos"];
export const NUCLEOS = [
  "Todos",
  "Manuscritos de José Américo de Almeida: identificação e descrição de documentos",
  "O modernismo na Paraiba a revista Era Nova e a Novela Reflexões de uma cabra",
  "A Paraíba e seus problemas: permanências e transformações",
  "Partituras de uma história pela democracia: as conexões artísticas e politicas entre José Siqueira e José Américo de Almeida",
  "Acervo audiovisual da FCJA: imagem e memória",
  "Os Modernismos na Paraiba e o Circuito de Comunicação da Revista Era Nova (1921-1926)",
  "De A Paraíba e seus problemas à A Bagaceira: Itinerários literários de José Américo de Almeida",
  "Maestro José Siqueira: Memórias da Música para o futuro",
  "1930 A caminho do centenário: convergências bibliográficas e fontes digitais (BR 1930)",
  "Modernização digital do acervo da Fundação Casa de José Américo: estruturando a preservação e o acesso",
  "Imprensa e cultura na Paraíba: os circuitos de comunicação das revistas Ilustração e Manaira (1930-1940)",
  "Por uma cartografia dos lugares de consciência na Paraíba: trajetos do patrimônio cultural por meio da memória das violações de direitos humanos e da resistência",
  "Repositório Arquivistico Digital Confiável da produção do Projeto Preservação e Difusão do Acervo da FCJA",
  "Mapeamento do Patrimonio Arqueológico da Paraiba",
  "Entre Termos e Conceitos: Uma Pesquisa Documental sobre Educação Patrimonial",
  "Sustentabilidade e Diversidade: Pesquisa ação na Mata da Falésia de Cabo Branco",
];
export const ANOS = [2022, 2023, 2024, 2025, 2026, 2027];

export const TIPO_POR_CATEGORIA: Record<string, string> = {
  Relatório: "Relatórios",
  Planilha: "Planilhas",
  "Nota Fiscal": "Notas Fiscais",
  Formulário: "Formulários",
  Currículo: "Currículos",
};

export const CATEGORIA_POR_TIPO: Record<string, string> = {
  Relatórios: "Relatório",
  Planilhas: "Planilha",
  "Notas Fiscais": "Nota Fiscal",
  Formulários: "Formulário",
  Currículos: "Currículo",
};

export const SIGLA_POR_NUCLEO: Record<string, string> = {
  "Manuscritos de José Américo de Almeida: identificação e descrição de documentos": "BR_PB_FCJA_GEDA_GOP_PPMD_NMJAA",
  "O modernismo na Paraiba a revista Era Nova e a Novela Reflexões de uma cabra": "BR_PB_FCJA_GEDA_GOP_PPMD_NRENN",
  "A Paraíba e seus problemas: permanências e transformações": "BR_PB_FCJA_GEDA_GOP_PPMD_NPBP",
  "Partituras de uma historia pela democracia: as conexões artísticas e politicas entre José Siqueira e José Américo de Almeida": "BR_PB_FCJA_GEDA_GOP_PPMD_NJSJAA",
  "Acervo audiovisual da FCJA: imagem e memória": "BR_PB_FCJA_GEDA_GOP_PPMD_NAFCJA",
  "Os Modernismos na Paraiba e o Circuito de Comunicação da Revista Era Nova (1921-1926)": "BR_PB_FCJA_GEDA_GOP_PPMD_NMREN",
  "De A Paraíba e seus problemas à A Bagaceira: Itinerários literários de José Américo de Almeida": "BR_PB_FCJA_GEDA_GOP_PPMD_NPBPB",
  "Maestro José Siqueira: Memórias da Música para o futuro": "BR_PB_FCJA_GEDA_GOP_PPMD_NMJS",
  "1930 A caminho do centenário: convergências bibliográficas e fontes digitais (BR 1930)": "BR_PB_FCJA_GEDA_GOP_PPMD_NBR1930",
  "Modernização digital do acervo da Fundação Casa de José Américo: estruturando a preservação e o acesso": "BR_PB_FCJA_GEDA_GOP_PPMD_NMD",
  "Imprensa e cultura na Paraíba: os circuitos de comunicação das revistas Ilustração e Manaira (1930-1940)": "BR_PB_FCJA_GEDA_GOP_PPMD_NRIM",
  "Por uma cartografia dos lugares de consciência na Paraíba: trajetos do patrimônio cultural por meio da memória das violações de direitos humanos e da resistência": "BR_PB_FCJA_GEDA_GOP_PPMD_NCMR",
  "Repositório Arquivistico Digital Confiável da produção do Projeto Preservação e Difusão do Acervo da FCJA": "BR_PB_FCJA_GEDA_GOP_PPMD_NRDCARQ",
  "Mapeamento do Patrimonio Arqueológico da Paraiba": "BR_PB_FCJA_GEDA_GOP_PPMD_NMAPB",
  "Entre Termos e Conceitos: Uma Pesquisa Documental sobre Educação Patrimonial": "BR_PB_FCJA_GEDA_GOP_PPMD_NEP",
  "Sustentabilidade e Diversidade: Pesquisa ação na Mata da Falésia de Cabo Branco": "BR_PB_FCJA_GEDA_GOP_PPMD_NMFCB",
};

export const DOCUMENTOS: Doc[] = [
  {
    id: "1",
    numeroProtocolo: "FCJA.NPBP.2024.00001",
    nome: "Relatorio_Impacto_Financeiro.pdf",
    ext: "pdf",
    categoria: "Relatório",
    ano: 2024,
    nucleo: NUCLEOS[3]!,
    upload: "12/03/2024",
    autor: "Fundação Casa de José Américo (FCJA)",
    statusDocumento: "ORIGINAL",
    nivelAcesso: "OSTENSIVO",
    faseArquivistica: "CORRENTE",
    fixidadeVerificada: true,
  },
  {
    id: "2",
    numeroProtocolo: "FCJA.NAFCJA.2025.00001",
    nome: "Relatorio_Anual_Operacoes.pdf",
    ext: "pdf",
    categoria: "Relatório",
    ano: 2025,
    nucleo: NUCLEOS[5]!,
    upload: "28/01/2025",
    autor: "Fundação Casa de José Américo (FCJA)",
    statusDocumento: "ORIGINAL",
    nivelAcesso: "OSTENSIVO",
    faseArquivistica: "CORRENTE",
    fixidadeVerificada: true,
  },
  {
    id: "3",
    numeroProtocolo: "FCJA.NMD.2025.00001",
    nome: "Planilha_Orcamento_Consolidado.xlsx",
    ext: "xlsx",
    categoria: "Planilha",
    ano: 2025,
    nucleo: NUCLEOS[10]!,
    upload: "09/05/2025",
    autor: "Fundação Casa de José Américo (FCJA)",
    statusDocumento: "ORIGINAL",
    nivelAcesso: "OSTENSIVO",
    faseArquivistica: "CORRENTE",
    fixidadeVerificada: true,
  },
  {
    id: "4",
    numeroProtocolo: "FCJA.NRDCARQ.2026.00001",
    nome: "Relatorio_Clima_Organizacional.pdf",
    ext: "pdf",
    categoria: "Relatório",
    ano: 2026,
    nucleo: NUCLEOS[13]!,
    upload: "11/08/2026",
    autor: "Fundação Casa de José Américo (FCJA)",
    statusDocumento: "ORIGINAL",
    nivelAcesso: "OSTENSIVO",
    faseArquivistica: "CORRENTE",
    fixidadeVerificada: true,
  },
];

export const DISTRIBUICAO_NUCLEO = [
  { name: "Manuscritos J. A. de Almeida", value: 32 },
  { name: "Era Nova / Modernismos", value: 26 },
  { name: "Acervo audiovisual", value: 24 },
  { name: "Patrimônio Arqueológico", value: 18 },
];

export const VOLUME_ANO = [
  { ano: "2024", total: 320 },
  { ano: "2025", total: 480 },
  { ano: "2026", total: 440 },
];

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
export interface MetadadosNucleoItem {
  nome: string;
  sigla: string;
  siglaCurta: string;
  coordenador: string;
  email: string;
  ano: string;
  ativo: boolean;
  observacao: string;
}

// Fonte oficial: docs/referencias/Núcleos do projeto (2022 a 2026).xlsx
export const METADADOS_NUCLEOS: MetadadosNucleoItem[] = [
  {
    nome: "Manuscritos de José Américo de Almeida: identificação e descrição de documentos",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NMJAA",
    siglaCurta: "NMJAA",
    coordenador: "Danielle Alves de Oliveira",
    email: "prof.danielle.alves@gmail.com",
    ano: "2022",
    ativo: true,
    observacao: "NMJAA - Núcleo Manuscritos José Américo de Almeida",
  },
  {
    nome: "Acervo audiovisual da FCJA: imagem e memória",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NAFCJA",
    siglaCurta: "NAFCJA",
    coordenador: "João de Lima Gomes",
    email: "",
    ano: "2022",
    ativo: true,
    observacao: "NAFCJA - Núcleo Audiovisual da Fundação Casa de José Américo",
  },
  {
    nome: "A Paraíba e seus problemas: permanências e transformações",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NPBP",
    siglaCurta: "NPBP",
    coordenador: "Jivago Correia Barbosa",
    email: "jivago.barbosa@ifpb.edu.br",
    ano: "2022-2023",
    ativo: false,
    observacao: "NPBP - Núcleo Paraíba e seus Problemas",
  },
  {
    nome: "1930 A caminho do centenário: convergências bibliográficas e fontes digitais (BR 1930)",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NBR1930",
    siglaCurta: "NBR1930",
    coordenador: "Jivago Correia Barbosa",
    email: "jivago.barbosa@ifpb.edu.br",
    ano: "2024",
    ativo: true,
    observacao: "NBR1930 - Núcleo Brasil 1930",
  },
  {
    nome: "Partituras de uma história pela democracia: as conexões artísticas e políticas entre José Siqueira e José Américo de Almeida",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NJSJAA",
    siglaCurta: "NJSJAA",
    coordenador: "Fernanda Andrade da Rocha",
    email: "",
    ano: "2022-2023",
    ativo: false,
    observacao: "NJSJAA - Núcleo José Siqueira e José Américo de Almeida",
  },
  {
    nome: "Maestro José Siqueira: Memórias da Música para o futuro",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NMJS",
    siglaCurta: "NMJS",
    coordenador: "Fernanda Andrade da Rocha",
    email: "",
    ano: "2024",
    ativo: false,
    observacao: "NMJS - Núcleo Maestro José Siqueira",
  },
  {
    nome: "Por uma cartografia dos lugares de consciência na Paraíba: trajetos do patrimônio cultural por meio da memória das violações de direitos humanos e da resistência",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NCMR",
    siglaCurta: "NCMR",
    coordenador: "Fernanda Andrade da Rocha",
    email: "",
    ano: "2025",
    ativo: true,
    observacao: "NCMR - Núcleo Cartografia, Memória e Resistência",
  },
  {
    nome: "O modernismo na Paraíba: a revista Era Nova e a Novela Reflexões de uma cabra",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NRENN",
    siglaCurta: "NRENN",
    coordenador: "Luiz Mário Burity e Alômia Abrantes",
    email: "lmdburity@gmail.com / alomiabrantes@gmail.com",
    ano: "2022-2023",
    ativo: false,
    observacao: "NRENN - Núcleo Revista Era Nova e Novela",
  },
  {
    nome: "Os Modernismos na Paraíba e o Circuito de Comunicação da Revista Era Nova (1921-1926)",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NMREN",
    siglaCurta: "NMREN",
    coordenador: "Alômia Abrantes",
    email: "alomiabrantes@gmail.com",
    ano: "2024",
    ativo: false,
    observacao: "NMREN - Núcleo Modernismos Revista Era Nova",
  },
  {
    nome: "De A Paraíba e seus problemas à A Bagaceira: Itinerários literários de José Américo de Almeida",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NPBPB",
    siglaCurta: "NPBPB",
    coordenador: "Luiz Mário Burity",
    email: "lmdburity@gmail.com",
    ano: "2024",
    ativo: true,
    observacao: "NPBPB - Núcleo Paraíba e seus Problemas à Bagaceira",
  },
  {
    nome: "Imprensa e cultura na Paraíba: os circuitos de comunicação das revistas Ilustração e Manaíra (1930-1940)",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NRIM",
    siglaCurta: "NRIM",
    coordenador: "Alômia Abrantes",
    email: "alomiabrantes@gmail.com",
    ano: "2025",
    ativo: true,
    observacao: "NRIM - Núcleo Revistas Ilustração e Manaíra",
  },
  {
    nome: "Modernização digital do acervo da Fundação Casa de José Américo: estruturando a preservação e o acesso",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NMD",
    siglaCurta: "NMD",
    coordenador: "Josemar Henrique de Melo",
    email: "josemarhenrique@gmail.com",
    ano: "2024",
    ativo: true,
    observacao: "NMD - Núcleo Modernização Digital",
  },
  {
    nome: "Repositório Arquivístico Digital Confiável da produção do Projeto Preservação e Difusão do Acervo da FCJA",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NRDCARQ",
    siglaCurta: "NRDCARQ",
    coordenador: "Lúcia de Fátima Guerra Ferreira (2024-2025); Bárbara Carvalho Diniz (2025-2026); Rayan Aramís de Brito Feitoza (atual)",
    email: "rayanbritof@gmail.com",
    ano: "2025",
    ativo: true,
    observacao: "NRDCARQ - Núcleo Repositório Arquivístico Digital Confiável",
  },
  {
    nome: "Mapeamento do Patrimônio Arqueológico da Paraíba",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NMAPB",
    siglaCurta: "NMAPB",
    coordenador: "Adriana Machado Pimentel de Oliveira",
    email: "adriana.butija@gmail.com",
    ano: "2025",
    ativo: true,
    observacao: "NMAPB - Núcleo Mapeamento Arqueológico da Paraíba",
  },
  {
    nome: "Entre Termos e Conceitos: Uma Pesquisa Documental sobre Educação Patrimonial",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NEP",
    siglaCurta: "NEP",
    coordenador: "Giovanna Barroca de Moura",
    email: "giovannabarroca@gmail.com",
    ano: "2026",
    ativo: true,
    observacao: "NEP - Núcleo Educação Patrimonial",
  },
  {
    nome: "Sustentabilidade e Diversidade: Pesquisa ação na Mata da Falésia de Cabo Branco",
    sigla: "BR_PB_FCJA_GEDA_GOP_PPMD_NMFCB",
    siglaCurta: "NMFCB",
    coordenador: "Marcus Vinícius Santa Cruz Pereira (2026) / Franklin Roosevelt Martins de Castro (atual)",
    email: "frankdecastro79@gmail.com",
    ano: "2026",
    ativo: true,
    observacao: "NMFCB - Núcleo Mata da Falésia de Cabo Branco",
  },
];

export const NUCLEOS = ["Todos", ...METADADOS_NUCLEOS.map((n) => n.nome)];
export const ANOS = [2022, 2023, 2024, 2025, 2026, 2027];

export const TIPOLOGIAS_ACERVO_FCJA = [
  "Manuscrito",
  "Correspondência / Carta",
  "Fotografia",
  "Negativo Fotográfico / Diapositivo",
  "Planta / Mapa Cartográfico",
  "Gravura / Cartaz / Desenho",
  "Microfilme / Microficha",
] as const;

export function obterTipologiasDocumentaisUnificadas(
  tipologiasMeio: readonly string[]
): string[] {
  return Array.from(new Set<string>([...TIPOLOGIAS_ACERVO_FCJA, ...tipologiasMeio]));
}

/**
 * Deriva automaticamente o ano de exercício/protocolo no SIGAD (2022–2027) a partir
 * do campo único "Data(s) / Ano de Produção (Quadro 4)", preservando notações históricas
 * (ex.: "1930", "[1924?]", "1921-1926") em `dataDocumentoOriginal` sem ocultar o registro
 * nos filtros cronológicos do Dashboard e da Tabela do Acervo.
 */
export function derivarAnoProtocoloSigad(
  dataDocumentoOriginal: string,
  anoFallback?: number
): number {
  const anoAtual = new Date().getFullYear();
  const anoPadrao =
    anoFallback && anoFallback >= 1800
      ? anoFallback
      : ANOS.includes(anoAtual)
      ? anoAtual
      : ANOS[ANOS.length - 1]!;

  const matches = (dataDocumentoOriginal || "").match(/\b(18\d{2}|19\d{2}|20\d{2})\b/g);
  if (matches) {
    for (const m of matches) {
      const n = Number(m);
      if (ANOS.includes(n)) return n;
    }
  }
  return anoPadrao;
}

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

export const SIGLA_POR_NUCLEO: Record<string, string> = Object.fromEntries(
  METADADOS_NUCLEOS.map((n) => [n.nome, n.sigla])
);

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
    nucleo: NUCLEOS[2]!,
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
    nucleo: NUCLEOS[12]!,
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

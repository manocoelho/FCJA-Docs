import { API_BASE_URL } from "@/lib/api";
import { obterHeadersAuth } from "@/lib/auth";

export interface PerfilQuadro2Item {
  codigo: string;
  generoDocumento: string;
  tipoReproducao: string;
  formatosAceitos: string[];
  exigeApenasTiff: boolean;
  semCompressao: boolean;
  dpiMinimo: number;
  bitsMinimo: number;
  bitsRecomendado: string;
  exigeMargemPreta: boolean;
  recomendaCartaCinza: boolean;
  especificacaoOficial: string;
}

export interface HistoricoEtapaOrdem {
  etapa: string;
  dataHora: string;
  responsavel: string;
  nota: string;
}

export interface OrdemDigitalizacaoItem {
  id: string;
  codigoOrdem: string;
  tituloConjunto: string;
  setorOrigem: string;
  solicitante: string;
  unidadeInformacao: string;
  arranjoNoId: string;
  codearqReferencia: string;
  quantidadeItens: string;
  suportePredominante: string;
  prioridade: "URGENTE" | "ALTA" | "NORMAL" | "PROGRAMADA" | string;
  criterioPriorizacao: string;
  localAcomodacao: string;
  recebidoPor: string;
  dataRecebimento: string;
  possuiOrganizacaoPrevia: boolean;
  higienizadoDesmetalizado: boolean;
  motivoDevolucaoTriagem: string;
  integridadeOriginalVerificada: boolean;
  scannerSelecionado: string;
  perfilQuadro2Planejado: string;
  episVerificados: boolean;
  maquinarioVerificado: boolean;
  aplicarOcrDerivadas: boolean;
  statusEtapa:
    | "RECEBIDO_DIGITALIH"
    | "DEVOLVIDO_SETOR_ORIGEM"
    | "EM_PREPARACAO"
    | "EM_DIGITALIZACAO"
    | "EM_CONTROLE_QUALIDADE"
    | "CAPTURADO_SIGAD"
    | "DEVOLVIDO_ORIGINAIS"
    | string;
  integridadeDevolucaoConferida: boolean;
  devolvidoPor: string;
  recebidoDevolucaoPor: string;
  dataDevolucao: string;
  observacoes: string;
  historicoEtapas: HistoricoEtapaOrdem[];
  criadoEm: string;
  atualizadoEm: string;
}

export interface EstatisticasControleQualidade {
  totais: {
    totalAcervo: number;
    pendentes: number;
    aprovados: number;
    reprovadosRecaptura: number;
    conformesQuadro2: number;
    alertaQuadro2: number;
    natoDigitais: number;
  };
  taxaAprovacaoPercentual: number;
  rankingFalhasQuadro5: Array<{
    chave: string;
    titulo: string;
    ocorrencias: number;
  }>;
}

export const PERFIS_QUADRO2_FALLBACK: Array<{ codigo: string; rotulo: string; resumo: string }> = [
  { codigo: "TEXTO_IMPRESSO_PB_SEM_ILUSTRACAO", rotulo: "Textos impressos P&B (sem ilustração/manchas)", resumo: "Bitonal · 300 DPI · 4 bits · TIFF/PDF-A" },
  { codigo: "TEXTO_IMPRESSO_PB_COM_ILUSTRACAO", rotulo: "Textos impressos P&B (com ilustrações/manchas)", resumo: "Tons de cinza · 300 DPI · 8 bits · TIFF/PDF-A" },
  { codigo: "TEXTO_IMPRESSO_COR", rotulo: "Textos impressos com ilustração e cor", resumo: "Colorido RGB · 300 DPI · 24 bits · TIFF/PDF-A" },
  { codigo: "MANUSCRITO_SEM_COR", rotulo: "Manuscritos sem presença de cor", resumo: "Tons de cinza · 300 DPI · 8 bits · TIFF/PDF-A" },
  { codigo: "MANUSCRITO_COM_COR", rotulo: "Manuscritos com presença de cor", resumo: "Colorido RGB · 300 DPI · 24 bits · TIFF/PDF-A" },
  { codigo: "FOTOGRAFIA_PB_COR", rotulo: "Fotografias (P&B e Cor)", resumo: "Colorido RGB · 300 DPI · 24 bits + Carta de cinza" },
  { codigo: "NEGATIVO_DIAPOSITIVO", rotulo: "Negativos fotográficos e diapositivos", resumo: "Colorido RGB · 3000 DPI · 24 bits · Apenas TIFF s/ comp." },
  { codigo: "CARTOGRAFICO", rotulo: "Documentos cartográficos", resumo: "Colorido RGB · 300 DPI · 24 bits + Carta de cinza" },
  { codigo: "PLANTAS", rotulo: "Plantas", resumo: "P&B / Cinza · 600 DPI · 8 bits · TIFF/PDF-A" },
  { codigo: "MICROFILME_MICROFICHA", rotulo: "Microfilmes e microfichas", resumo: "Tons de cinza · 300 DPI · 8 bits · TIFF/PDF-A" },
  { codigo: "GRAVURA_CARTAZ_DESENHO", rotulo: "Gravuras, cartazes e desenhos (P&B e Cor)", resumo: "Colorido RGB · 300 DPI · 24 bits + Carta cinza/cores" },
];

export const SISTEMAS_ILUMINACAO_OPCOES = [
  "Iluminação Planetária LED Controlada (Digitalih)",
  "Iluminação LED Difusa — BookTEK 5 Scan2Net",
  "Iluminação Integrada — CZUR Planetary Scanner",
  "Luz Transmitida / Mesa de Luz (Negativos/Diapositivos)",
  "Iluminação Ambiente Controlada (Sem flash)",
] as const;

export const ACESSO_FISICO_OPCOES = [
  { valor: "LIVRE_COM_SUPERVISAO", rotulo: "Acesso físico permitido (com supervisão)" },
  { valor: "RESTRITO_CONSERVACAO", rotulo: "Restrito por fragilidade — usar representante digital" },
  { valor: "VEDADO_SUBSTITUICAO_DIGITAL", rotulo: "Vedado (suporte crítico / consulta apenas digital)" },
] as const;

export async function buscarPerfisQuadro2(): Promise<PerfilQuadro2Item[]> {
  const res = await fetch(`${API_BASE_URL}/api/digitalizacao/quadro2/perfis`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) return [];
  const data = await res.json();
  return data.perfis || [];
}

export async function listarOrdensDigitalih(statusEtapa = ""): Promise<{
  total: number;
  resumoPorEtapa: Record<string, number>;
  scannersDisponiveis: string[];
  ordens: OrdemDigitalizacaoItem[];
}> {
  const qs = statusEtapa ? `?status_etapa=${encodeURIComponent(statusEtapa)}` : "";
  const res = await fetch(`${API_BASE_URL}/api/digitalizacao/ordens${qs}`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) throw new Error("Falha ao carregar ordens de digitalização do Digitalih.");
  return res.json();
}

export async function criarOrdemDigitalih(dados: {
  tituloConjunto: string;
  setorOrigem: string;
  solicitante?: string;
  unidadeInformacao?: string;
  codearqReferencia?: string;
  quantidadeItens?: string;
  suportePredominante?: string;
  prioridade?: string;
  criterioPriorizacao?: string;
  localAcomodacao?: string;
  possuiOrganizacaoPrevia: boolean;
  higienizadoDesmetalizado: boolean;
  motivoDevolucaoTriagem?: string;
  scannerSelecionado?: string;
  perfilQuadro2Planejado?: string;
  episVerificados?: boolean;
  maquinarioVerificado?: boolean;
  aplicarOcrDerivadas?: boolean;
  observacoes?: string;
}): Promise<{ sucesso: boolean; ordem: OrdemDigitalizacaoItem }> {
  const res = await fetch(`${API_BASE_URL}/api/digitalizacao/ordens`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...obterHeadersAuth() },
    body: JSON.stringify(dados),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao registrar ordem de digitalização.");
  }
  return res.json();
}

export async function atualizarEtapaOrdemDigitalih(
  ordemId: string,
  dados: Partial<OrdemDigitalizacaoItem> & { statusEtapa: string; notaEtapa?: string }
): Promise<{ sucesso: boolean; ordem: OrdemDigitalizacaoItem }> {
  const res = await fetch(
    `${API_BASE_URL}/api/digitalizacao/ordens/${encodeURIComponent(ordemId)}/etapa`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...obterHeadersAuth() },
      body: JSON.stringify(dados),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao atualizar etapa da ordem de digitalização.");
  }
  return res.json();
}

export async function buscarEstatisticasCq(): Promise<EstatisticasControleQualidade> {
  const res = await fetch(`${API_BASE_URL}/api/digitalizacao/controle-qualidade/estatisticas`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) throw new Error("Falha ao carregar estatísticas de Controle de Qualidade.");
  return res.json();
}

export async function aplicarControleQualidadeLote(dados: {
  documentoIds: string[];
  statusCq: "APROVADO_CQ" | "REPROVADO_RECAPTURA" | "PENDENTE_CQ";
  observacoesCq?: string;
  resolucaoCq?: string;
}): Promise<{ sucesso: boolean; totalAtualizados: number }> {
  const res = await fetch(`${API_BASE_URL}/api/digitalizacao/controle-qualidade/lote`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...obterHeadersAuth() },
    body: JSON.stringify(dados),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao aplicar Controle de Qualidade em lote.");
  }
  return res.json();
}

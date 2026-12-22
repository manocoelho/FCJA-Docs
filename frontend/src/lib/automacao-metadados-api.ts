import { API_BASE_URL } from "@/lib/api";
import { obterHeadersAuth } from "@/lib/auth";

export interface StatusAutomacaoIa {
  ollamaOnline: boolean;
  ollamaBaseUrl: string;
  modoOperacao:
    | "IA_LOCAL_MULTIMODAL_VISAO_E_TEXTO"
    | "IA_LOCAL_TEXTO"
    | "HEURISTICA_E_HERANCA_LOCAL"
    | string;
  modelosInstalados: string[];
  modelosVisao: string[];
  modelosTexto: string[];
  modeloVisaoAtivo: string;
  modeloTextoAtivo: string;
  ocrTesseractDisponivel: boolean;
  ocrCaminho: string;
  avisoConexao: string;
}

export interface SugestoesMetadadosIa {
  tituloSugerido: string;
  anoProducao?: number;
  autor: string;
  redator: string;
  originador?: string;
  destinatario: string;
  dataDocumentoOriginal: string;
  tipologia: string;
  genero: string;
  meio?: string;
  descricao: string;
  detectadoPorCodearqNome: boolean;
  nucleo?: string;
  sigla?: string;
  tipoAtividade?: string;
  nivelDescricao?: string;
  arranjoNoId: string;
  codearqCompleto: string;
  caminhoHierarquico: string;
  unidadeInformacao: string;
  codigoClassificacaoPcd?: string;
  descricaoCodigoPcd?: string;
  dossieId?: string;
  dossieRotulo?: string;
  statusDocumento?: string;
  pontosAcesso: string;
  nivelAcesso: string;
  hipoteseLegal: string;
  previsaoDesclassificacao?: string;
  indicioDadosPessoaisLgpd: boolean;
  motivosLgpd: string[];
  localizacaoFisica: string;
  suporteFisico: string;
  quantidadeItensFisicos: string;
  observacaoDescritiva?: string;
  estadoConservacao?: string;
  setorOrigem: string;
  higienizadoDesmetalizado: boolean | null;
  perfilQuadro2: string;
  sistemaIluminacao: string;
  metrologiaResumo?: {
    resolucaoDpi: number;
    dimensoesFisicas: string;
    modoCor: string;
    profundidadeCor: string;
  };
}

export interface RespostaAnaliseAutomacaoIa {
  sucesso: boolean;
  arquivoAnalisado: string;
  modoExecucao: string;
  ollamaOnline: boolean;
  modeloUtilizado: string;
  fonteTexto: string;
  caracteresExtraidos: number;
  aviso: string;
  sugestoes: SugestoesMetadadosIa;
}

export interface HerancaArquivisticaRapida {
  detectadoPorCodearqNome: boolean;
  arranjoNoId: string;
  codearqCompleto: string;
  tituloNivelArranjo: string;
  caminhoHierarquico: string;
  unidadeInformacao: string;
  datasExtremasNivel: string;
  ambitoNivel: string;
  condicoesAcessoNivel: string;
  ordemCodigo: string;
  setorOrigem: string;
  localAcomodacao: string;
  higienizadoDesmetalizado: boolean | null;
  perfilQuadro2: string;
  sistemaIluminacao: string;
  suporteFisico: string;
  quantidadeItensFisicos: string;
}

const STORAGE_OLLAMA_URL = "fcja_ollama_custom_url";

export function obterUrlOllamaCustom(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(STORAGE_OLLAMA_URL) || "";
}

export function salvarUrlOllamaCustom(url: string): void {
  if (typeof window === "undefined") return;
  const limpa = url.trim();
  if (limpa) localStorage.setItem(STORAGE_OLLAMA_URL, limpa);
  else localStorage.removeItem(STORAGE_OLLAMA_URL);
}

export async function buscarStatusAutomacaoIa(urlOllama = ""): Promise<StatusAutomacaoIa> {
  const u = urlOllama || obterUrlOllamaCustom();
  const qs = u ? `?url_ollama=${encodeURIComponent(u)}` : "";
  const res = await fetch(`${API_BASE_URL}/api/automacao-metadados/status${qs}`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) throw new Error("Falha ao consultar status do assistente de metadados.");
  return res.json();
}

export async function buscarHerancaArquivistica(params: {
  nomeArquivo?: string;
  arranjoNoId?: string;
  ordemId?: string;
}): Promise<HerancaArquivisticaRapida> {
  const sp = new URLSearchParams();
  if (params.nomeArquivo) sp.set("nome_arquivo", params.nomeArquivo);
  if (params.arranjoNoId) sp.set("arranjo_no_id", params.arranjoNoId);
  if (params.ordemId) sp.set("ordem_id", params.ordemId);
  const res = await fetch(`${API_BASE_URL}/api/automacao-metadados/heranca?${sp.toString()}`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) throw new Error("Falha ao resolver herança arquivística.");
  return res.json();
}

export async function analisarArquivoUploadIa(params: {
  file: File;
  arranjoNoId?: string;
  ordemId?: string;
  modeloOllama?: string;
}): Promise<RespostaAnaliseAutomacaoIa> {
  const fd = new FormData();
  fd.append("file", params.file);
  if (params.arranjoNoId) fd.append("arranjo_no_id", params.arranjoNoId);
  if (params.ordemId) fd.append("ordem_id", params.ordemId);
  if (params.modeloOllama) fd.append("modelo_ollama", params.modeloOllama);
  const customUrl = obterUrlOllamaCustom();
  if (customUrl) fd.append("url_ollama", customUrl);

  const res = await fetch(`${API_BASE_URL}/api/automacao-metadados/analisar-upload`, {
    method: "POST",
    headers: obterHeadersAuth(),
    body: fd,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao analisar arquivo para sugestão de metadados.");
  }
  return res.json();
}

export async function analisarItemBandejaIa(params: {
  itemId: string;
  arranjoNoId?: string;
  ordemId?: string;
  modeloOllama?: string;
}): Promise<RespostaAnaliseAutomacaoIa> {
  const sp = new URLSearchParams();
  if (params.arranjoNoId) sp.set("arranjo_no_id", params.arranjoNoId);
  if (params.ordemId) sp.set("ordem_id", params.ordemId);
  if (params.modeloOllama) sp.set("modelo_ollama", params.modeloOllama);
  const customUrl = obterUrlOllamaCustom();
  if (customUrl) sp.set("url_ollama", customUrl);

  const res = await fetch(
    `${API_BASE_URL}/api/automacao-metadados/analisar-bandeja/${encodeURIComponent(params.itemId)}?${sp.toString()}`,
    {
      method: "POST",
      headers: obterHeadersAuth(),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao analisar matriz da bandeja.");
  }
  return res.json();
}

export async function analisarDocumentoCapturadoIa(params: {
  docId: string;
  arranjoNoId?: string;
  ordemId?: string;
  modeloOllama?: string;
}): Promise<RespostaAnaliseAutomacaoIa> {
  const sp = new URLSearchParams();
  if (params.arranjoNoId) sp.set("arranjo_no_id", params.arranjoNoId);
  if (params.ordemId) sp.set("ordem_id", params.ordemId);
  if (params.modeloOllama) sp.set("modelo_ollama", params.modeloOllama);
  const customUrl = obterUrlOllamaCustom();
  if (customUrl) sp.set("url_ollama", customUrl);

  const res = await fetch(
    `${API_BASE_URL}/api/automacao-metadados/analisar-documento/${encodeURIComponent(params.docId)}?${sp.toString()}`,
    {
      method: "POST",
      headers: obterHeadersAuth(),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao analisar documento do acervo.");
  }
  return res.json();
}

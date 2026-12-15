import { API_BASE_URL } from "@/lib/api";
import { obterHeadersAuth } from "@/lib/auth";

export interface ConfigArchivematica {
  id: number;
  urlArchivematica: string;
  usuarioArchivematica: string;
  apiKeyConfigurada: boolean;
  apiKeyMascarada: string;
  urlStorageService: string;
  usuarioStorageService: string;
  apiKeyStorageServiceConfigurada: boolean;
  apiKeyStorageServiceMascarada: string;
  locationUuidTransfer: string;
  caminhoRelativoTransfer: string;
  diretorioCompartilhado: string;
  processingConfig: string;
  autoApprove: boolean;
  urlAtom: string;
  dipMarcaDaguaAtiva?: boolean;
  dipMarcaDaguaTexto?: string;
  dipMarcaDaguaPosicao?: "DIAGONAL_CENTRAL" | "RODAPE_DIREITO" | "MOSAICO" | string;
  dipMarcaDaguaOpacidade?: number;
  dipReguaEscalaAtiva?: boolean;
  possuiLogoCustomizada?: boolean;
  urlScannerBooktek5?: string;
  fatorCalibracaoOmniscan?: string;
  fatorCalibracaoBooktek5?: string;
  fatorCalibracaoCzur?: string;
  atualizadoPor: string;
  atualizadoEm: string;
}

export interface DiagnosticoArchivematica {
  conectadoApi: boolean;
  conectadoStorageService?: boolean;
  statusHttp: number;
  statusHttpStorageService?: number;
  diretorioAcessivel: boolean;
  modoRecomendado: string;
  latenciaMs: number;
  urlArchivematica: string;
  urlStorageService?: string;
  urlAtom: string;
  mensagem: string;
}

export interface LocalTransferSource {
  uuid: string;
  description: string;
  purpose: string;
  relativePath: string;
  enabled: boolean;
}

export interface RespostaDescobertaTransferSource {
  sucesso: boolean;
  statusHttp: number;
  endpointConsultado: string;
  locais: LocalTransferSource[];
  configAtualizada: ConfigArchivematica;
  mensagem: string;
}

export interface DocResumoSip {
  id: string;
  numeroProtocolo: string;
  nome: string;
  nomeObjeto?: string;
  codigoClassificacao: string;
  hashSha256: string;
  tamanho: number;
  dcType?: string;
  nivelAcesso?: string;
  fprPuid?: string;
  fprAcaoPreservacao?: string;
  fprFerramentaValidacao?: string;
}

export interface PacoteSipItem {
  id: number;
  codigoSip: string;
  titulo: string;
  dossieId: string;
  codigoDossie: string;
  nucleo: string;
  arranjoNoId?: string;
  codearqNivel?: string;
  nomeTransferencia?: string;
  registroEntradaAccession?: string;
  modoNormalizacao?: "PRESERVACAO_E_ACESSO" | "SOMENTE_PRESERVACAO" | "SOMENTE_ACESSO" | string;
  statusSip:
    | "EMPACOTADO_LOCAL"
    | "ENVIADO_ARCHIVEMATICA"
    | "EM_PROCESSAMENTO_AIP"
    | "ARMAZENADO_AIP"
    | "ERRO_TRANSMISSAO"
    | string;
  transferUuid: string;
  sipUuid?: string;
  aipUuid: string;
  rightsValidado?: boolean;
  statusTransfer?: string;
  statusIngest?: string;
  statusStorage?: string;
  microserviceAtual?: string;
  caminhoAipStorage?: string;
  quantidadeDocumentos: number;
  tamanhoTotalBytes: number;
  hashManifestoSha256: string;
  caminhoZip: string;
  dipGerado?: boolean;
  caminhoDipZip?: string;
  documentos: DocResumoSip[];
  modoTransmissao: string;
  urlArchivematica: string;
  mensagemStatus: string;
  usuarioResponsavel: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface ResumoPacotesSip {
  totalPacotesSip: number;
  totalDocumentosRecolhidos: number;
  totalAipsArmazenados: number;
  pacotesEmProcessamento: number;
}

export interface RespostaListagemSips {
  resumo: ResumoPacotesSip;
  pacotes: PacoteSipItem[];
}

export interface InspecaoArquivosSip {
  codigoSip: string;
  titulo: string;
  arquivos: {
    metadataCsv: string;
    rightsCsv: string;
    premisXml: string;
    metsXml: string;
    termoSubmissao: string;
  };
}

export interface RegraFprItem {
  ext: string;
  categoria: string;
  descricaoFormato: string;
  puidPronom: string;
  acaoPreservacao: string;
  formatoPreservacao: string;
  acaoAcesso: string;
  formatoAcesso: string;
  ferramentaIdentificacao: string;
  ferramentaValidacao: string;
  aceitoFpr: boolean;
}

export async function buscarConfigArchivematica(): Promise<ConfigArchivematica> {
  const res = await fetch(`${API_BASE_URL}/api/archivematica/config`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) throw new Error("Falha ao carregar configuração do conector Archivematica.");
  return res.json();
}

export async function atualizarConfigArchivematica(
  dados: Partial<ConfigArchivematica> & {
    apiKeyArchivematica?: string | undefined;
    apiKeyStorageService?: string | undefined;
  }
): Promise<{ mensagem: string; config: ConfigArchivematica }> {
  const res = await fetch(`${API_BASE_URL}/api/archivematica/config`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...obterHeadersAuth(),
    },
    body: JSON.stringify(dados),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao salvar configuração do conector Archivematica.");
  }
  return res.json();
}

export async function descobrirTransferSourceStorageService(): Promise<RespostaDescobertaTransferSource> {
  const res = await fetch(`${API_BASE_URL}/api/archivematica/descobrir-transfer-source`, {
    method: "POST",
    headers: obterHeadersAuth(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao consultar Storage Service (purpose=TS).");
  }
  return res.json();
}

export async function testarConexaoArchivematica(): Promise<DiagnosticoArchivematica> {
  const res = await fetch(`${API_BASE_URL}/api/archivematica/testar-conexao`, {
    method: "POST",
    headers: obterHeadersAuth(),
  });
  if (!res.ok) throw new Error("Falha ao diagnosticar conexão com o Archivematica.");
  return res.json();
}

export async function buscarRegrasFprArchivematica(): Promise<{
  versaoArchivematica: string;
  servidorReferencia: string;
  totalFormatosPronom: number;
  regras: RegraFprItem[];
}> {
  const res = await fetch(`${API_BASE_URL}/api/archivematica/fpr`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) throw new Error("Falha ao carregar tabela FPR do Archivematica.");
  return res.json();
}

export async function buscarPacotesSip(): Promise<RespostaListagemSips> {
  const res = await fetch(`${API_BASE_URL}/api/archivematica/sips`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) throw new Error("Falha ao listar pacotes SIP do SIGAD.");
  return res.json();
}

export async function criarPacoteSip(dados: {
  titulo: string;
  documentoIds: string[];
  dossieId?: string | undefined;
  arranjoNoId?: string | undefined;
  nomeTransferencia?: string | undefined;
  registroEntradaAccession?: string | undefined;
  modoNormalizacao?: string | undefined;
}): Promise<{ mensagem: string; pacote: PacoteSipItem }> {
  const res = await fetch(`${API_BASE_URL}/api/archivematica/sips`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...obterHeadersAuth(),
    },
    body: JSON.stringify(dados),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao construir e enviar pacote SIP.");
  }
  return res.json();
}

export async function sincronizarPacoteSip(
  sipId: number,
  confirmarAip = false
): Promise<{ mensagem: string; pacote: PacoteSipItem }> {
  const res = await fetch(`${API_BASE_URL}/api/archivematica/sips/${sipId}/sincronizar`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...obterHeadersAuth(),
    },
    body: JSON.stringify({ confirmarAip }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao sincronizar status do pacote SIP.");
  }
  return res.json();
}

export async function inspecionarArquivosPacoteSip(sipId: number): Promise<InspecaoArquivosSip> {
  const res = await fetch(`${API_BASE_URL}/api/archivematica/sips/${sipId}/inspecionar`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao inspecionar metadados do pacote SIP.");
  }
  return res.json();
}

export function urlDownloadPacoteSip(sipId: number): string {
  return `${API_BASE_URL}/api/archivematica/sips/${sipId}/download`;
}

export interface DipRemotoStorageService {
  uuid: string;
  currentPath: string;
  size: number;
  status: string;
}

export interface RespostaListagemDips {
  storageServiceConsultado: string;
  storageServiceOnline: boolean;
  dipsRemotosStorageService: DipRemotoStorageService[];
  pacotesSigadParaDip: Array<{
    sipId: number;
    codigoSip: string;
    titulo: string;
    statusSip: string;
    aipUuid: string;
    quantidadeDocumentos: number;
    dipGerado: boolean;
    criadoEm: string;
  }>;
  possuiLogoCustomizada: boolean;
}

export async function buscarPacotesDipDifusao(): Promise<RespostaListagemDips> {
  const res = await fetch(`${API_BASE_URL}/api/archivematica/dips`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) throw new Error("Falha ao consultar pacotes DIP de difusão.");
  return res.json();
}

export function urlPreviaVisualDip(params: {
  opacidade: number;
  posicao: string;
  texto: string;
  reguaAtiva: boolean;
  marcaAtiva: boolean;
  cacheBust?: number;
}): string {
  const q = new URLSearchParams({
    opacidade: String(params.opacidade),
    posicao: params.posicao,
    texto: params.texto,
    reguaAtiva: String(params.reguaAtiva),
    marcaAtiva: String(params.marcaAtiva),
    t: String(params.cacheBust ?? 0),
  });
  return `${API_BASE_URL}/api/archivematica/dip/previa?${q.toString()}`;
}

export async function enviarLogoMarcaDaguaDip(
  file: File
): Promise<{ mensagem: string; sucesso: boolean; larguraPx: number; alturaPx: number }> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`${API_BASE_URL}/api/archivematica/dip/logo`, {
    method: "POST",
    headers: obterHeadersAuth(),
    body: fd,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao enviar logotipo PNG da marca d'água.");
  }
  return res.json();
}

export async function restaurarLogoPadraoMarcaDaguaDip(): Promise<{
  sucesso: boolean;
  mensagem: string;
}> {
  const res = await fetch(`${API_BASE_URL}/api/archivematica/dip/logo`, {
    method: "DELETE",
    headers: obterHeadersAuth(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao restaurar brasão padrão da FCJA.");
  }
  return res.json();
}

export async function gerarPacoteDipMarcaDagua(sipId: number): Promise<{
  sucesso: boolean;
  arquivoDip: string;
  tamanhoBytes: number;
  downloadUrl: string;
  mensagem: string;
}> {
  const res = await fetch(`${API_BASE_URL}/api/archivematica/sips/${sipId}/gerar-dip`, {
    method: "POST",
    headers: obterHeadersAuth(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao gerar pacote DIP com marca d'água.");
  }
  return res.json();
}

export function urlDownloadPacoteDip(sipId: number, regenerar = false): string {
  return `${API_BASE_URL}/api/archivematica/sips/${sipId}/download-dip${
    regenerar ? "?regenerar=true" : ""
  }`;
}

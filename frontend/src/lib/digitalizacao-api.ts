import { API_BASE_URL } from "@/lib/api";
import { obterHeadersAuth } from "@/lib/auth";
import type { Doc } from "@/components/ged/data";

export interface MetrologiaOpticaItem {
  calculadoComSucesso: boolean;
  fonteEscala: string;
  resolucaoDpi: number;
  larguraPx: number;
  alturaPx: number;
  larguraCm: number | string;
  alturaCm: number | string;
  larguraMm: number;
  alturaMm: number;
  formatoPadraoSugerido?: string;
  totalPaginas?: number;
  areaUtilEstimada?: string;
  dimensoesFisicasTexto: string;
  dctermsExtent?: string;
}

export interface AvaliacaoQuadro2Item {
  status: "CONFORME" | "ALERTA_TECNICO" | "NATO_DIGITAL" | string;
  dpiMinimoExigido: number;
  perfilQuadro2: string;
  modoCorDetectado?: string;
  alertas: string[];
}

export interface ItemBandejaScanner {
  itemId: string;
  nomeArquivo: string;
  caminhoRelativo: string;
  subpasta: "omniscan" | "booktek5" | "czur" | "geral" | string;
  codigoMaquina: "OMNISCAN_12" | "BOOKTEK_5" | "CZUR" | "HOT_FOLDER" | string;
  nomeMaquina: string;
  ext: string;
  extSigad: "pdf" | "xlsx" | "docx" | "tiff";
  tamanhoBytes: number;
  recebidoEm: string;
  miniaturaUrl: string;
  metrologia: MetrologiaOpticaItem;
  conformidadeQuadro2?: AvaliacaoQuadro2Item;
}

export interface RespostaBandejaScanners {
  diretorioMonitorado: string;
  subpastas: {
    omniscan: string;
    booktek5: string;
    czur: string;
  };
  totalAguardando: number;
  contagemPorMaquina: Record<string, number>;
  urlBooktek5: string;
  fatoresCalibracao: {
    omniscan: string;
    booktek5: string;
    czur: string;
  };
  itens: ItemBandejaScanner[];
}

export interface DiagnosticoScannersRede {
  hotFolderAtivo: boolean;
  diretorioHotFolder: string;
  booktek5Online: boolean;
  urlBooktek5: string;
  urlScanWizard: string;
  statusHttpBooktek5: number;
  latenciaMs: number;
  mensagem: string;
}

export interface PayloadCapturaBandeja {
  itemIds: string[];
  agruparComoComposto: boolean;
  nucleo: string;
  sigla?: string;
  ano: number;
  categoria: string;
  tipoAtividade: string;
  codigoClassificacao?: string;
  descricaoCodigo?: string;
  descricao?: string;
  autor?: string;
  statusDocumento?: string;
  nivelAcesso?: string;
  hipoteseLegal?: string;
  dossieId?: string;
  nomesCustomizados?: Record<string, string>;
  unidadeInformacao?: string;
  arranjoNoId?: string;
  nivelDescricao?: string;
  dataDocumentoOriginal?: string;
  localDigitalizacao?: string;
  pontosAcesso?: string;
  estadoConservacao?: string;
  direitosAutorais?: string;
  setorOrigem?: string;
  higienizadoDesmetalizado?: boolean;
  sistemaIluminacao?: string;
  padronizarNomesCodearq?: boolean;
  padronizarPelaSiglaNucleo?: boolean;
  siglaNucleoPadronizacao?: string;
  redator?: string;
  originador?: string;
  destinatario?: string;
  genero?: string;
  meio?: string;
  previsaoDesclassificacao?: string;
  localizacaoFisica?: string;
  suporteFisico?: string;
  quantidadeItensFisicos?: string;
  acessoFisicoPermitido?: string;
  observacaoDescritiva?: string;
  perfilQuadro2?: string;
}

export function urlMiniaturaItemBandeja(itemId: string): string {
  return `${API_BASE_URL}/api/digitalizacao/bandeja/${encodeURIComponent(itemId)}/miniatura`;
}

export async function buscarBandejaDigitalizadoras(): Promise<RespostaBandejaScanners> {
  const res = await fetch(`${API_BASE_URL}/api/digitalizacao/bandeja`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) {
    throw new Error("Não foi possível consultar a Bandeja das Digitalizadoras.");
  }
  return res.json();
}

export async function diagnosticarScannersRede(): Promise<DiagnosticoScannersRede> {
  const res = await fetch(`${API_BASE_URL}/api/digitalizacao/diagnosticar`, {
    method: "POST",
    headers: obterHeadersAuth(),
  });
  if (!res.ok) {
    throw new Error("Falha ao diagnosticar digitalizadoras na rede.");
  }
  return res.json();
}

export async function simularAmostraScanner(
  scanner: "omniscan" | "booktek5" | "czur",
  dpi = 300
): Promise<{
  sucesso: boolean;
  itemId: string;
  nomeArquivo: string;
  scanner: string;
  metrologia: MetrologiaOpticaItem;
}> {
  const res = await fetch(`${API_BASE_URL}/api/digitalizacao/simular-amostra`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...obterHeadersAuth(),
    },
    body: JSON.stringify({ scanner, dpi }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao depositar matriz calibrada de homologação.");
  }
  return res.json();
}

export async function descartarItemBandeja(itemId: string): Promise<void> {
  const res = await fetch(
    `${API_BASE_URL}/api/digitalizacao/bandeja/${encodeURIComponent(itemId)}`,
    {
      method: "DELETE",
      headers: obterHeadersAuth(),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao descartar item da bandeja.");
  }
}

export async function capturarLoteBandejaNoSigad(
  dados: PayloadCapturaBandeja
): Promise<{ sucesso: boolean; totalCapturados: number; documentos: Doc[] }> {
  const res = await fetch(`${API_BASE_URL}/api/digitalizacao/bandeja/capturar`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...obterHeadersAuth(),
    },
    body: JSON.stringify(dados),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao capturar documentos da bandeja no SIGAD.");
  }
  return res.json();
}

export async function baixarCopiaDipDocumentoIndividual(
  docId: string,
  nomeBase?: string
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/documentos/${encodeURIComponent(docId)}/download-dip`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err.detail || "Não foi possível gerar a cópia DIP com marca d'água para este documento."
    );
  }
  const blob = await res.blob();
  const contentType = res.headers.get("Content-Type") || "";
  const sufixo = contentType.includes("pdf") ? ".pdf" : ".jpg";
  const limpo = (nomeBase || `documento_${docId}`).replace(/\.[^.]+$/, "");
  const nomeDownload = `${limpo}_DIP_FCJA${sufixo}`;

  const urlObj = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = urlObj;
  a.download = nomeDownload;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(urlObj);
}

export function rotuloOrigemCaptura(origem?: string): string {
  switch ((origem || "").toUpperCase()) {
    case "OMNISCAN_12":
      return "Zeutschel OmniScan 12";
    case "BOOKTEK_5":
      return "BookTEK 5 (Scan2Net 192.168.1.50)";
    case "CZUR":
      return "CZUR Scanner Planetário";
    case "HOT_FOLDER":
      return "Bandeja de Rede (Hot Folder)";
    default:
      return "Estação Web SIGAD";
  }
}

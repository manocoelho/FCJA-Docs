import { API_BASE_URL } from "@/lib/api";
import { obterHeadersAuth } from "@/lib/auth";
import type {
  AssinaturaEletronicaItem,
  VersaoDocumentoItem,
} from "@/components/ged/data";

export interface BackupSigadItem {
  nomeArquivo: string;
  tamanhoBytes: number;
  criadoEm: string;
  hashSha256: string;
}

export interface AgenteTramitacaoItem {
  login: string;
  nome: string;
  papel: string;
}

export interface TramitacaoItem {
  id: string;
  entidadeTipo: "DOCUMENTO" | "DOSSIE" | string;
  entidadeId: string;
  numeroProtocolo: string;
  tituloEntidade: string;
  remetenteLogin: string;
  remetenteNome: string;
  destinatarioLogin: string;
  destinatarioNome: string;
  nucleoDestino: string;
  despacho: string;
  prioridade: "NORMAL" | "URGENTE" | string;
  statusTramitacao: "EM_TRANSITO" | "RECEBIDO" | "CONCLUIDO" | string;
  dataEnvio: string;
  horaEnvio: string;
  timestampEnvioIso: string;
  dataRecebimento: string;
  horaRecebimento: string;
  despachoRecebimento: string;
}

// --- 1. CÓPIAS DE SEGURANÇA (BACKUP & RESTORE — e-ARQ 7.1) ---

export async function listarBackupsSigad(): Promise<BackupSigadItem[]> {
  const res = await fetch(`${API_BASE_URL}/api/backup/listar`, {
    headers: obterHeadersAuth(),
  });
  const payload = await res.json().catch(() => []);
  if (!res.ok) throw new Error(payload.detail || "Falha ao listar cópias de segurança");
  return payload;
}

export async function gerarBackupSigad(): Promise<{
  sucesso: boolean;
  nomeArquivo: string;
  tamanhoBytes: number;
  hashSha256: string;
  totalArquivosFisicos: number;
  criadoEm: string;
}> {
  const res = await fetch(`${API_BASE_URL}/api/backup/gerar`, {
    method: "POST",
    headers: obterHeadersAuth(),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.detail || "Falha ao gerar backup completo");
  return payload;
}

export async function baixarBackupSigad(nomeArquivo: string): Promise<void> {
  const res = await fetch(
    `${API_BASE_URL}/api/backup/download/${encodeURIComponent(nomeArquivo)}`,
    { headers: obterHeadersAuth() }
  );
  if (!res.ok) throw new Error("Não foi possível baixar o arquivo de backup");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeArquivo;
  a.click();
  URL.revokeObjectURL(url);
}

export async function restaurarBackupLocalSigad(nomeArquivo: string): Promise<{
  sucesso: boolean;
  mensagem: string;
  registrosRestaurados: number;
  arquivosFisicosRestaurados: number;
}> {
  const res = await fetch(
    `${API_BASE_URL}/api/backup/restaurar/${encodeURIComponent(nomeArquivo)}`,
    {
      method: "POST",
      headers: obterHeadersAuth(),
    }
  );
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.detail || "Falha ao restaurar o backup selecionado");
  return payload;
}

export async function restaurarBackupUploadSigad(file: File): Promise<{
  sucesso: boolean;
  mensagem: string;
  registrosRestaurados: number;
  arquivosFisicosRestaurados: number;
}> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`${API_BASE_URL}/api/backup/restaurar-upload`, {
    method: "POST",
    headers: obterHeadersAuth(),
    body: fd,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.detail || "Falha ao restaurar o backup enviado");
  return payload;
}

// --- 2. ASSINATURA ELETRÔNICA MEDIANTE SENHA (e-ARQ 7.8.1 a 7.8.3) ---

export async function assinarDocumentoEletronicamente(
  docId: string,
  senhaConfirmacao: string,
  motivoAssinatura: string
): Promise<{
  sucesso: boolean;
  assinatura: AssinaturaEletronicaItem;
  assinaturas: AssinaturaEletronicaItem[];
  mensagem: string;
}> {
  const res = await fetch(
    `${API_BASE_URL}/api/documentos/${encodeURIComponent(docId)}/assinar`,
    {
      method: "POST",
      headers: obterHeadersAuth({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        senha_confirmacao: senhaConfirmacao,
        motivo_assinatura: motivoAssinatura,
      }),
    }
  );
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.detail || "Não foi possível assinar o documento");
  return payload;
}

// --- 3. CONTROLE DE VERSÕES (e-ARQ 2.1.16 / 6.2.1 / 6.2.2) ---

export async function emitirNovaVersaoDocumento(
  docId: string,
  file: File,
  notaVersao: string,
  promoverParaOriginal: boolean
): Promise<{
  sucesso: boolean;
  versaoAnterior: string;
  versaoAtual: string;
  statusDocumento: string;
  hashSha256: string;
  historicoVersoes: VersaoDocumentoItem[];
  mensagem: string;
}> {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("nota_versao", notaVersao);
  fd.append("promover_para_original", promoverParaOriginal ? "true" : "false");

  const res = await fetch(
    `${API_BASE_URL}/api/documentos/${encodeURIComponent(docId)}/nova-versao`,
    {
      method: "POST",
      headers: obterHeadersAuth(),
      body: fd,
    }
  );
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.detail || "Não foi possível registrar a nova versão");
  return payload;
}

// --- 4. CÓPIA TRUNCADA / TARJAMENTO LGPD (e-ARQ 7.12.5 a 7.12.9) ---

export async function produzirCopiaTruncadaLgpd(
  docId: string,
  motivoTarjamento: string,
  termosOcultar: string,
  arquivoTarjado?: File | null
): Promise<{
  sucesso: boolean;
  copiaId: string;
  numeroProtocolo: string;
  nome: string;
  url: string;
  hashSha256: string;
  mensagem: string;
}> {
  const fd = new FormData();
  fd.append("motivo_tarjamento", motivoTarjamento);
  fd.append("termos_ocultar", termosOcultar);
  if (arquivoTarjado) {
    fd.append("file", arquivoTarjado);
  }

  const res = await fetch(
    `${API_BASE_URL}/api/documentos/${encodeURIComponent(docId)}/copia-truncada`,
    {
      method: "POST",
      headers: obterHeadersAuth(),
      body: fd,
    }
  );
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.detail || "Não foi possível gerar a Cópia Truncada LGPD");
  return payload;
}

// --- 5. TRAMITAÇÃO E FLUXO INTERNO (e-ARQ Cap. 6 / EPROC9 e EPROC10) ---

export async function buscarAgentesTramitacao(): Promise<AgenteTramitacaoItem[]> {
  const res = await fetch(`${API_BASE_URL}/api/tramitacoes/agentes`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) return [];
  return res.json();
}

export async function buscarTramitacoes(params?: {
  entidadeId?: string;
  statusTramitacao?: string;
}): Promise<TramitacaoItem[]> {
  const search = new URLSearchParams();
  if (params?.entidadeId) search.set("entidade_id", params.entidadeId);
  if (params?.statusTramitacao && params.statusTramitacao !== "TODOS") {
    search.set("status_tramitacao", params.statusTramitacao);
  }
  const q = search.toString();
  const res = await fetch(`${API_BASE_URL}/api/tramitacoes${q ? `?${q}` : ""}`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) throw new Error("Falha ao carregar tramitações");
  return res.json();
}

export async function enviarTramitacao(dados: {
  entidade_tipo: "DOCUMENTO" | "DOSSIE";
  entidade_id: string;
  destinatario_login: string;
  nucleo_destino?: string;
  despacho: string;
  prioridade: "NORMAL" | "URGENTE";
}): Promise<{ sucesso: boolean; tramitacao: TramitacaoItem; mensagem: string }> {
  const res = await fetch(`${API_BASE_URL}/api/tramitacoes`, {
    method: "POST",
    headers: obterHeadersAuth({ "Content-Type": "application/json" }),
    body: JSON.stringify(dados),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.detail || "Não foi possível tramitar o item");
  return payload;
}

export async function receberOuConcluirTramitacao(
  tramitacaoId: string,
  statusTramitacao: "RECEBIDO" | "CONCLUIDO",
  despachoRecebimento: string = ""
): Promise<{ sucesso: boolean; tramitacao: TramitacaoItem; mensagem: string }> {
  const res = await fetch(
    `${API_BASE_URL}/api/tramitacoes/${encodeURIComponent(tramitacaoId)}/receber`,
    {
      method: "PUT",
      headers: obterHeadersAuth({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        status_tramitacao: statusTramitacao,
        despacho_recebimento: despachoRecebimento,
      }),
    }
  );
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.detail || "Não foi possível atualizar o recebimento");
  return payload;
}

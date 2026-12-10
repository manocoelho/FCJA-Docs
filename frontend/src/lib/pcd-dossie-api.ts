import { API_BASE_URL } from "@/lib/api";
import { obterHeadersAuth } from "@/lib/auth";

export interface ClassePcdItem {
  id: string;
  codigo: string;
  titulo: string;
  tipoAtividade: "Atividade-Fim" | "Atividade-Meio" | string;
  funcao: string;
  subfuncao: string;
  atividade: string;
  prazoCorrenteAnos: number;
  eventoCorrente: string;
  prazoIntermediariaAnos: number;
  eventoIntermediaria: string;
  destinacaoFinal: "GUARDA_PERMANENTE" | "ELIMINACAO" | string;
  observacoesTtd: string;
  ativa: boolean;
  criadoEm: string;
}

export interface VolumeDossieItem {
  numero: number;
  status: "ABERTO" | "ENCERRADO" | string;
  dataAbertura: string;
  dataEncerramento: string;
  responsavelAbertura: string;
  responsavelEncerramento: string;
  termoEncerramento: string;
  quantidadePecas?: number | undefined;
}

export interface TermoOperacaoProcessoItem {
  id: string;
  codigoEvento: string;
  rotulo: string;
  dataHora: string;
  responsavel: string;
  justificativa: string;
}

export interface DossieItem {
  id: string;
  codigoDossie: string;
  titulo: string;
  tipoUnidade: "DOSSIE" | "PROCESSO" | string;
  nucleo: string;
  siglaNucleo: string;
  codigoClassificacao: string;
  descricaoCodigo: string;
  destinacaoPrevista: "GUARDA_PERMANENTE" | "ELIMINACAO" | string;
  faseAtual: string;
  statusDossie: "ABERTO" | "ENCERRADO" | "ANEXADO" | "RECOLHIDO_ARCHIVEMATICA" | string;
  volumeAtual: number;
  volumes?: VolumeDossieItem[] | undefined;
  processoPrincipalId?: string | undefined;
  codigoProcessoPrincipal?: string | undefined;
  tipoVinculoProcesso?: "" | "ANEXADO" | "APENSADO" | string | undefined;
  unidadesVinculadas?: Array<{
    id: string;
    codigoDossie: string;
    titulo: string;
    tipoVinculo: string;
  }> | undefined;
  historicoOperacoes?: TermoOperacaoProcessoItem[] | undefined;
  dataAbertura: string;
  dataEncerramento: string;
  responsavelAbertura: string;
  descricao: string;
  totalDocumentos: number;
  tamanhoTotalBytes: number;
  documentos: Array<{
    id: string;
    numeroProtocolo: string;
    nome: string;
    categoria: string;
    ano: number;
    hashSha256: string;
    numeroVolume?: number | undefined;
    meio?: string | undefined;
  }>;
}

export interface ItemAvaliacaoTemporal {
  id: string;
  numeroProtocolo: string;
  nome: string;
  nucleo: string;
  ano: number;
  codigoClassificacao: string;
  tipoAtividade: string;
  destinacaoPrevista: string;
  faseArquivistica: string;
  anoDestinacaoFinal: number;
  codigoDossie: string;
}

export interface AvaliacaoTemporalAcervo {
  totalAvaliados: number;
  porFase: {
    CORRENTE: number;
    INTERMEDIARIA: number;
    APTO_RECOLHIMENTO: number;
    APTO_ELIMINACAO: number;
    [key: string]: number;
  };
  porDestinacao: {
    GUARDA_PERMANENTE: number;
    ELIMINACAO: number;
    [key: string]: number;
  };
  relacaoGuardaPermanente: ItemAvaliacaoTemporal[];
  listagemGuardaTemporaria: ItemAvaliacaoTemporal[];
}

export async function buscarClassesPcd(
  tipoAtividade?: string,
  apenasAtivas: boolean = false
): Promise<ClassePcdItem[]> {
  const params = new URLSearchParams();
  if (tipoAtividade && tipoAtividade !== "TODAS") {
    params.set("tipo_atividade", tipoAtividade);
  }
  if (apenasAtivas) {
    params.set("apenas_ativas", "true");
  }
  const q = params.toString();
  const res = await fetch(`${API_BASE_URL}/api/pcd/classes${q ? `?${q}` : ""}`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) throw new Error("Falha ao buscar classes do PCD/TTD");
  return res.json();
}

export async function criarClassePcd(dados: {
  codigo: string;
  titulo: string;
  tipo_atividade: string;
  funcao: string;
  subfuncao?: string;
  atividade?: string;
  prazo_corrente_anos: number;
  prazo_intermediaria_anos: number;
  destinacao_final: string;
  observacoes_ttd?: string;
}): Promise<{ sucesso: boolean; classe: Partial<ClassePcdItem> }> {
  const res = await fetch(`${API_BASE_URL}/api/pcd/classes`, {
    method: "POST",
    headers: obterHeadersAuth({ "Content-Type": "application/json" }),
    body: JSON.stringify(dados),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.detail || "Não foi possível cadastrar a classe no PCD/TTD");
  }
  return payload;
}

export async function alternarStatusClassePcd(
  classeId: string
): Promise<{ sucesso: boolean; classe: { id: string; codigo: string; ativa: boolean } }> {
  const res = await fetch(`${API_BASE_URL}/api/pcd/classes/${encodeURIComponent(classeId)}/status`, {
    method: "PUT",
    headers: obterHeadersAuth(),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.detail || "Não foi possível alterar o status da classe");
  }
  return payload;
}

export async function editarClassePcd(
  classeId: string,
  dados: {
    codigo: string;
    titulo: string;
    tipo_atividade: string;
    funcao: string;
    subfuncao?: string;
    atividade?: string;
    prazo_corrente_anos: number;
    prazo_intermediaria_anos: number;
    destinacao_final: string;
    observacoes_ttd?: string;
  }
): Promise<{
  sucesso: boolean;
  classe: {
    id: string;
    codigo: string;
    titulo: string;
    documentosPropagados: number;
    dossiesPropagados: number;
  };
}> {
  const res = await fetch(`${API_BASE_URL}/api/pcd/classes/${encodeURIComponent(classeId)}`, {
    method: "PUT",
    headers: obterHeadersAuth({ "Content-Type": "application/json" }),
    body: JSON.stringify(dados),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.detail || "Não foi possível editar a classe no PCD/TTD");
  }
  return payload;
}

export async function excluirClassePcd(
  classeId: string
): Promise<{
  sucesso: boolean;
  mensagem: string;
  classe: { id: string; codigo: string; titulo: string };
}> {
  const res = await fetch(`${API_BASE_URL}/api/pcd/classes/${encodeURIComponent(classeId)}`, {
    method: "DELETE",
    headers: obterHeadersAuth(),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.detail || "Não foi possível excluir a classe do PCD/TTD");
  }
  return payload;
}

export async function buscarAvaliacaoTemporalAcervo(): Promise<AvaliacaoTemporalAcervo> {
  const res = await fetch(`${API_BASE_URL}/api/pcd/avaliacao-acervo`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) throw new Error("Falha ao buscar avaliação temporal do acervo");
  return res.json();
}

export async function buscarDossies(): Promise<DossieItem[]> {
  const res = await fetch(`${API_BASE_URL}/api/dossies`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) throw new Error("Falha ao buscar Dossiês/Processos");
  return res.json();
}

export async function criarDossie(dados: {
  titulo: string;
  tipo_unidade: string;
  nucleo: string;
  sigla_nucleo: string;
  codigo_classificacao: string;
  descricao_codigo: string;
  destinacao_prevista: string;
  ano: number;
  descricao: string;
}): Promise<{ sucesso: boolean; dossie: Partial<DossieItem> }> {
  const res = await fetch(`${API_BASE_URL}/api/dossies`, {
    method: "POST",
    headers: obterHeadersAuth({ "Content-Type": "application/json" }),
    body: JSON.stringify(dados),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.detail || "Não foi possível abrir o Dossiê/Processo");
  }
  return payload;
}

export async function alterarStatusDossie(
  dossieId: string,
  statusDossie: "ABERTO" | "ENCERRADO" | "RECOLHIDO_ARCHIVEMATICA"
): Promise<{ sucesso: boolean }> {
  const res = await fetch(`${API_BASE_URL}/api/dossies/${encodeURIComponent(dossieId)}/status`, {
    method: "PUT",
    headers: obterHeadersAuth({ "Content-Type": "application/json" }),
    body: JSON.stringify({ status_dossie: statusDossie }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.detail || "Não foi possível alterar o status do dossiê");
  }
  return payload;
}

export async function juntarDocumentosAoDossie(
  dossieId: string,
  idsDocumentos: string[]
): Promise<{
  sucesso: boolean;
  juntada: { codigoDossie: string; documentosJuntados: number; documentosDesvinculados?: number };
}> {
  const res = await fetch(`${API_BASE_URL}/api/dossies/${encodeURIComponent(dossieId)}/juntar`, {
    method: "POST",
    headers: obterHeadersAuth({ "Content-Type": "application/json" }),
    body: JSON.stringify({ ids_documentos: idsDocumentos }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.detail || "Falha ao realizar a juntada de documentos ao dossiê");
  }
  return payload;
}

export async function excluirDossie(
  dossieId: string
): Promise<{
  sucesso: boolean;
  mensagem: string;
  dossie: { id: string; codigoDossie: string; titulo: string; documentosDesvinculados: number };
}> {
  const res = await fetch(`${API_BASE_URL}/api/dossies/${encodeURIComponent(dossieId)}`, {
    method: "DELETE",
    headers: obterHeadersAuth(),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.detail || "Não foi possível excluir o dossiê/processo");
  }
  return payload;
}

export async function reclassificarDossie(
  dossieId: string,
  dados: {
    codigo_classificacao: string;
    descricao_codigo: string;
    destinacao_prevista: string;
    justificativa: string;
    propagar_documentos: boolean;
  }
): Promise<{
  sucesso: boolean;
  mensagem: string;
  dossie: {
    id: string;
    codigoDossie: string;
    codigoClassificacao: string;
    descricaoCodigo: string;
    destinacaoPrevista: string;
    documentosPropagados: number;
  };
}> {
  const res = await fetch(
    `${API_BASE_URL}/api/dossies/${encodeURIComponent(dossieId)}/reclassificar`,
    {
      method: "PUT",
      headers: obterHeadersAuth({ "Content-Type": "application/json" }),
      body: JSON.stringify(dados),
    }
  );
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.detail || "Não foi possível reclassificar o dossiê");
  }
  return payload;
}

export async function abrirNovoVolumeDossie(
  dossieId: string,
  termoEncerramentoAnterior: string = ""
): Promise<{
  sucesso: boolean;
  codigoDossie: string;
  volumeEncerrado: number;
  volumeAtual: number;
  volumes: VolumeDossieItem[];
}> {
  const res = await fetch(
    `${API_BASE_URL}/api/dossies/${encodeURIComponent(dossieId)}/volumes`,
    {
      method: "POST",
      headers: obterHeadersAuth({ "Content-Type": "application/json" }),
      body: JSON.stringify({ termo_encerramento_anterior: termoEncerramentoAnterior }),
    }
  );
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.detail || "Não foi possível abrir o novo volume");
  }
  return payload;
}

export async function anexarOuApensarProcesso(
  dossiePrincipalId: string,
  dossieAlvoId: string,
  tipoOperacao: "ANEXACAO" | "APENSACAO",
  justificativa: string
): Promise<{
  sucesso: boolean;
  codigoEvento: string;
  processoPrincipal: string;
  processoAcessorio: string;
  tipoVinculo: string;
}> {
  const res = await fetch(
    `${API_BASE_URL}/api/dossies/${encodeURIComponent(dossiePrincipalId)}/anexar-apensar`,
    {
      method: "POST",
      headers: obterHeadersAuth({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        dossie_alvo_id: dossieAlvoId,
        tipo_operacao: tipoOperacao,
        justificativa,
      }),
    }
  );
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.detail || "Falha na operação de Anexação / Apensação");
  }
  return payload;
}

export async function desapensarProcesso(
  dossieApensadoId: string,
  justificativa: string
): Promise<{ sucesso: boolean; codigoDossie: string; desapensadoDe: string }> {
  const res = await fetch(
    `${API_BASE_URL}/api/dossies/${encodeURIComponent(dossieApensadoId)}/desapensar`,
    {
      method: "POST",
      headers: obterHeadersAuth({ "Content-Type": "application/json" }),
      body: JSON.stringify({ justificativa }),
    }
  );
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.detail || "Falha ao desapensar processo");
  }
  return payload;
}

export async function desentranharPecasDossie(
  dossieId: string,
  idsDocumentos: string[],
  justificativa: string
): Promise<{
  sucesso: boolean;
  codigoDossie: string;
  pecasDesentranhadas: number;
  termo: TermoOperacaoProcessoItem;
}> {
  const res = await fetch(
    `${API_BASE_URL}/api/dossies/${encodeURIComponent(dossieId)}/desentranhar`,
    {
      method: "POST",
      headers: obterHeadersAuth({ "Content-Type": "application/json" }),
      body: JSON.stringify({ ids_documentos: idsDocumentos, justificativa }),
    }
  );
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.detail || "Falha ao executar Desentranhamento formal (EPROC7)");
  }
  return payload;
}

export async function desmembrarPecasEmNovoProcesso(
  dossieOrigemId: string,
  idsDocumentos: string[],
  tituloNovoProcesso: string,
  justificativa: string
): Promise<{
  sucesso: boolean;
  codigoOrigem: string;
  novoDossieId: string;
  novoCodigoDossie: string;
  pecasDesmembradas: number;
}> {
  const res = await fetch(
    `${API_BASE_URL}/api/dossies/${encodeURIComponent(dossieOrigemId)}/desmembrar`,
    {
      method: "POST",
      headers: obterHeadersAuth({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        ids_documentos: idsDocumentos,
        titulo_novo_processo: tituloNovoProcesso,
        justificativa,
      }),
    }
  );
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.detail || "Falha ao executar Desmembramento formal (EPROC8)");
  }
  return payload;
}

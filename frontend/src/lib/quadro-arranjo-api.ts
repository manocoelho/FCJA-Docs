import { API_BASE_URL } from "@/lib/api";
import { obterHeadersAuth } from "@/lib/auth";

export interface NoQuadroArranjoItem {
  id: string;
  parentId: string;
  unidadeInformacao: "ARQUIVO" | "BIBLIOTECA" | "MUSEU" | string;
  siglaSetor: string;
  nivelDescricao: "Fundo" | "Grupo" | "Subgrupo" | "Série" | "Subsérie" | string;
  siglaNivel: string;
  titulo: string;
  codearqCompleto: string;
  nomeTransferenciaSipSugerido: string;
  caminhoHierarquico: string;
  datasExtremas: string;
  ambitoConteudo: string;
  historiaArquivistica: string;
  sistemaArranjo: string;
  condicoesAcesso: string;
  proximoSequencialItem: number;
  ordem: number;
  ativo: boolean;
  totalDocumentos: number;
  criadoEm: string;
  criadoPor: string;
  filhos?: NoQuadroArranjoItem[];
}

export interface RespostaQuadroArranjo {
  totalNos: number;
  unidades: string[];
  niveisNobrade: string[];
  nos: NoQuadroArranjoItem[];
  arvore: NoQuadroArranjoItem[];
}

export interface CriterioQuadro5Cq {
  chave: string;
  titulo: string;
  definicao: string;
}

export const CRITERIOS_QUADRO5_PADRAO: CriterioQuadro5Cq[] = [
  { chave: "identificador", titulo: "Identificador do documento", definicao: "Código CODEARQ correto." },
  { chave: "tamanho_resolucao", titulo: "Tamanho / Resolução", definicao: "Bytes e DPI conforme Quadro 2." },
  { chave: "formato_digital", titulo: "Formato digital", definicao: "TIFF, PDF/A, JPEG etc." },
  { chave: "cor_variacao", titulo: "Cor / variação de cor", definicao: "Modo de cor e fidelidade tonal." },
  { chave: "integridade", titulo: "Integridade", definicao: "Sem recortes indevidos; margem ~0,2 cm." },
  { chave: "rotacao_inversao", titulo: "Rotação / Inversão", definicao: "Orientação fiel ao original." },
  { chave: "distorcoes_inclinacao", titulo: "Distorções / Inclinação", definicao: "Sem curvatura ou inclinação." },
  { chave: "nitidez", titulo: "Perda ou excesso de nitidez", definicao: "Sem embaçamento." },
  { chave: "legibilidade", titulo: "Legibilidade", definicao: "DPI e bits satisfatórios." },
  { chave: "interferencias", titulo: "Interferências", definicao: "Sem sujidades ou corpos estranhos." },
  { chave: "contraste_luminosidade", titulo: "Alto contraste / luminosidade", definicao: "Sem reflexos ou manchas de luz." },
];

export async function buscarQuadroArranjo(
  unidade?: string,
  apenasAtivos = false
): Promise<RespostaQuadroArranjo> {
  const params = new URLSearchParams();
  if (unidade && unidade !== "TODAS") params.set("unidade", unidade);
  if (apenasAtivos) params.set("apenas_ativos", "true");
  const qs = params.toString();
  const res = await fetch(`${API_BASE_URL}/api/arranjo/nos${qs ? `?${qs}` : ""}`, {
    headers: obterHeadersAuth(),
  });
  if (!res.ok) throw new Error("Falha ao carregar Quadro de Arranjo da FCJA.");
  return res.json();
}

export async function criarNoQuadroArranjo(dados: {
  parentId?: string;
  unidadeInformacao?: string;
  siglaSetor?: string;
  nivelDescricao: string;
  siglaNivel: string;
  titulo: string;
  datasExtremas?: string;
  ambitoConteudo?: string;
  historiaArquivistica?: string;
  sistemaArranjo?: string;
  condicoesAcesso?: string;
}): Promise<{ sucesso: boolean; no: NoQuadroArranjoItem }> {
  const res = await fetch(`${API_BASE_URL}/api/arranjo/nos`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...obterHeadersAuth(),
    },
    body: JSON.stringify(dados),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao cadastrar nível no Quadro de Arranjo.");
  }
  return res.json();
}

export async function editarNoQuadroArranjo(
  noId: string,
  dados: Partial<NoQuadroArranjoItem>
): Promise<{ sucesso: boolean; no: NoQuadroArranjoItem }> {
  const res = await fetch(`${API_BASE_URL}/api/arranjo/nos/${encodeURIComponent(noId)}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...obterHeadersAuth(),
    },
    body: JSON.stringify(dados),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao atualizar nível no Quadro de Arranjo.");
  }
  return res.json();
}

export async function excluirNoQuadroArranjo(noId: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/arranjo/nos/${encodeURIComponent(noId)}`, {
    method: "DELETE",
    headers: obterHeadersAuth(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Não foi possível remover este nível.");
  }
}

export async function sugerirNomesLoteCodearq(
  noId: string,
  arquivos: string[]
): Promise<{
  noId: string;
  codearqBase: string;
  sequencialInicial: number;
  sugestoes: Array<{ original: string; padronizadoCodearq: string }>;
}> {
  const res = await fetch(`${API_BASE_URL}/api/arranjo/sugerir-nomes-codearq`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...obterHeadersAuth(),
    },
    body: JSON.stringify({ noId, arquivos }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao gerar nomenclatura CODEARQ.");
  }
  return res.json();
}

export async function sugerirNomesLoteSiglaNucleo(
  siglaNucleo: string,
  arquivos: string[],
  nucleo = ""
): Promise<{
  nucleo: string;
  siglaBase: string;
  sequencialInicial: number;
  sugestoes: Array<{ original: string; padronizadoSiglaNucleo: string }>;
}> {
  const res = await fetch(`${API_BASE_URL}/api/arranjo/sugerir-nomes-sigla-nucleo`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...obterHeadersAuth(),
    },
    body: JSON.stringify({ siglaNucleo, nucleo, arquivos }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao gerar nomenclatura pela sigla do núcleo.");
  }
  return res.json();
}

export async function salvarControleQualidadeDocumento(
  docId: string,
  dados: {
    statusCq: "APROVADO_CQ" | "REPROVADO_RECAPTURA" | "PENDENTE_CQ" | string;
    checklist: Record<string, string>;
    observacoesCq?: string;
    resolucaoCq?: string;
  }
): Promise<{
  sucesso: boolean;
  statusCq: string;
  responsavelCq: string;
  dataCq: string;
  checklistCq: Record<string, string>;
  observacoesCq: string;
  resolucaoCq?: string;
}> {
  const res = await fetch(
    `${API_BASE_URL}/api/documentos/${encodeURIComponent(docId)}/controle-qualidade`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...obterHeadersAuth(),
      },
      body: JSON.stringify(dados),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Erro ao registrar Controle de Qualidade.");
  }
  return res.json();
}

export function urlExportarPlanilhaApendice1Cq(unidade?: string, arranjoNoId?: string): string {
  const params = new URLSearchParams();
  if (unidade && unidade !== "TODAS") params.set("unidade", unidade);
  if (arranjoNoId) params.set("arranjo_no_id", arranjoNoId);
  const qs = params.toString();
  return `${API_BASE_URL}/api/digitalizacao/controle-qualidade/exportar-apendice1${
    qs ? `?${qs}` : ""
  }`;
}

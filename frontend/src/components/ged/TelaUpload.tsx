import { useState, useRef, useMemo, useEffect } from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  Archive,
  Building2,
  CalendarClock,
  CheckCircle2,
  CloudUpload,
  FileSpreadsheet,
  FolderKanban,
  FolderTree,
  Hash,
  Layers,
  Lock,
  PencilLine,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FilterChips, type Chip } from "@/components/ged/FilterChips";
import { DocumentTable } from "@/components/ged/DocumentTable";
import { FiltroPastas } from "@/components/ged/FiltroPastas";
import {
  ModalConfirmacaoAcaoSigad,
  useConfirmacaoSigad,
} from "@/components/ged/ModalConfirmacaoAcaoSigad";
import { ModalCapturaFisicoHibrido } from "@/components/ged/ModalCapturaFisicoHibrido";
import { BandejaDigitalizadoras } from "@/components/ged/BandejaDigitalizadoras";
import {
  capturarLoteBandejaNoSigad,
  type ItemBandejaScanner,
} from "@/lib/digitalizacao-api";
import { adicionarComponenteDigital } from "@/lib/sigad-api";
import {
  NUCLEOS,
  ANOS,
  SIGLA_POR_NUCLEO,
  STATUS_DOCUMENTO_OPCOES,
  NIVEIS_ACESSO_OPCOES,
  CLASSES_FIM_PADRAO,
  type Doc,
} from "@/components/ged/data";
import { TIPOLOGIAS_MEIO } from "@/components/ged/codigos";
import { SeletorHierarquico } from "@/components/ged/SeletorHierarquico";
import { API_BASE_URL } from "@/lib/api";
import { obterHeadersAuth } from "@/lib/auth";
import { formatarTamanho } from "@/lib/formatters";
import {
  buscarClassesPcd,
  buscarDossies,
  type ClassePcdItem,
  type DossieItem,
} from "@/lib/pcd-dossie-api";
import {
  buscarQuadroArranjo,
  sugerirNomesLoteCodearq,
  urlExportarPlanilhaApendice1Cq,
  type NoQuadroArranjoItem,
} from "@/lib/quadro-arranjo-api";
import type { DadosEdicaoDoc } from "@/hooks/useAcervoSigad";

const EXT_POR_SUFIXO: Record<string, "pdf" | "xlsx" | "docx" | "tiff"> = {
  pdf: "pdf",
  xlsx: "xlsx",
  xls: "xlsx",
  csv: "xlsx",
  docx: "docx",
  doc: "docx",
  tiff: "tiff",
  tif: "tiff",
  jpg: "tiff",
  jpeg: "tiff",
  png: "tiff",
};

const TAMANHO_MAX = 250 * 1024 * 1024;
const ANO_MIN = 2022;
const ANO_MAX = 2027;

type Filtros = {
  tipos: string[];
  anoDe: number;
  anoAte: number;
  nucleo: string;
  prefixoPasta: string;
};
const INICIAL: Filtros = {
  tipos: [],
  anoDe: ANO_MIN,
  anoAte: ANO_MAX,
  nucleo: "Todos",
  prefixoPasta: "",
};

type Pendente = {
  id: string;
  file: File;
  sel: boolean;
  data: string;
  tipoAtividade: string;
  codigo: string;
  descricao: string;
  descricaoContextual: string;
  tipo: string;
  nucleo: string;
  sigla: string;
  autor: string;
  statusDocumento: string;
  nivelAcesso: string;
  hipoteseLegal: string;
  dossieId: string | null;
  progresso: number;
  status: "aguardando" | "enviando" | "concluido";
  editado?: boolean;
  nomeCustomizado: string;
};

interface TelaUploadProps {
  acervo: Doc[];
  usuarioLogado?: string | null;
  usuarioPapel?: string | null;
  onDocsUploaded: (novosDocs: Doc[]) => void;
  onView: (doc: Doc) => void;
  onDownload: (doc: Doc) => void;
  onDelete: (doc: Doc, motivoEliminacao?: string, justificativa?: string) => Promise<void> | void;
  onDeleteMany: (docs: Doc[], motivoEliminacao?: string, justificativa?: string) => Promise<void> | void;
  onEdit: (doc: Doc, dados: DadosEdicaoDoc) => void;
  onVerifyFixity?: ((doc: Doc) => Promise<unknown>) | undefined;
  onAbrirEditor?: (() => void) | undefined;
}

export function TelaUpload({
  acervo,
  usuarioLogado,
  usuarioPapel,
  onDocsUploaded,
  onView,
  onDownload,
  onDelete,
  onDeleteMany,
  onEdit,
  onVerifyFixity,
  onAbrirEditor,
}: TelaUploadProps) {
  const [pendentes, setPendentes] = useState<Pendente[]>([]);
  const [cadData, setCadData] = useState(() => new Date().toISOString().slice(0, 10));
  const [cadNucleo, setCadNucleo] = useState<string>(NUCLEOS[1]!);
  const [cadTipoAtividade, setCadTipoAtividade] = useState<string>("Atividade-Meio");
  const [cadCodigo, setCadCodigo] = useState<string>("");
  const [cadDescricao, setCadDescricao] = useState<string>("");
  const [cadSigla, setCadSigla] = useState<string>(SIGLA_POR_NUCLEO[NUCLEOS[1]!] || "");
  const [cadTipo, setCadTipo] = useState<string>(TIPOLOGIAS_MEIO[0] || "");

  // Metadados Intelectuais, Diplomáticos, Contextuais e de Acesso
  const [cadDescricaoContextual, setCadDescricaoContextual] = useState<string>("");
  const [cadAutor, setCadAutor] = useState<string>(
    "Fundação Casa de José Américo (FCJA)"
  );
  const [cadStatusDoc, setCadStatusDoc] = useState<string>("ORIGINAL");
  const [cadNivelAcesso, setCadNivelAcesso] = useState<string>("OSTENSIVO");
  const [cadHipoteseLegal, setCadHipoteseLegal] = useState<string>("");
  const [cadDossieId, setCadDossieId] = useState<string | null>(null);

  // Quadro de Arranjo Multinível NOBRADE (Unidades: Arquivo, Biblioteca, Museu) e Quadro 4 Diretrizes FCJA
  const [modoClassificacao, setModoClassificacao] = useState<"ARRANJO_FCJA" | "PCD_FIM" | "PCD_MEIO">(
    "ARRANJO_FCJA"
  );
  const [nosArranjo, setNosArranjo] = useState<NoQuadroArranjoItem[]>([]);
  const [filtroUnidadeArranjo, setFiltroUnidadeArranjo] = useState<string>("ARQUIVO");
  const [arranjoNoIdSel, setArranjoNoIdSel] = useState<string>("");
  const [padronizarNomesCodearq, setPadronizarNomesCodearq] = useState<boolean>(false);
  const [padronizandoNomes, setPadronizandoNomes] = useState<boolean>(false);

  const [cadDataDocOriginal, setCadDataDocOriginal] = useState<string>("");
  const [cadPontosAcesso, setCadPontosAcesso] = useState<string>("");
  const [cadEstadoConservacao, setCadEstadoConservacao] = useState<string>("Bom");
  const [cadHigienizado, setCadHigienizado] = useState<boolean>(true);

  // Classes de Atividade-Fim (PCD/TTD) e Dossiês Abertos
  const [classesFim, setClassesFim] = useState<
    ReadonlyArray<{
      codigo: string;
      titulo: string;
      destinacaoFinal: string;
      observacoesTtd?: string | undefined;
    }>
  >(CLASSES_FIM_PADRAO);
  const [dossiesAbertos, setDossiesAbertos] = useState<DossieItem[]>([]);

  // Busca rápida para a tabela de Gerenciamento do Acervo
  const [buscaAcervo, setBuscaAcervo] = useState("");

  useEffect(() => {
    buscarClassesPcd("Atividade-Fim")
      .then((lista: ClassePcdItem[]) => {
        if (lista && lista.length > 0) {
          setClassesFim(
            lista.map((c) => ({
              codigo: c.codigo,
              titulo: c.titulo,
              destinacaoFinal: c.destinacaoFinal,
              observacoesTtd: c.observacoesTtd,
            }))
          );
        }
      })
      .catch(() => {
        // Mantém CLASSES_FIM_PADRAO em caso de falha
      });

    buscarDossies()
      .then((lista: DossieItem[]) => {
        setDossiesAbertos(lista.filter((d) => d.statusDossie === "ABERTO"));
      })
      .catch(() => {
        setDossiesAbertos([]);
      });

    buscarQuadroArranjo()
      .then((resp) => {
        setNosArranjo(resp.nos);
        const primeiro = resp.nos.find((n) => n.unidadeInformacao === "ARQUIVO") || resp.nos[0];
        if (primeiro) {
          setArranjoNoIdSel(primeiro.id);
          setCadTipoAtividade("Atividade-Fim");
          setCadCodigo(primeiro.codearqCompleto);
          setCadDescricao(primeiro.caminhoHierarquico);
          setCadSigla(primeiro.codearqCompleto);
        }
      })
      .catch(() => {
        setNosArranjo([]);
      });
  }, []);

  const [erros, setErros] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const [filtrosUpload, setFiltrosUpload] = useState<Filtros>(INICIAL);
  const [modalFiltrosUpload, setModalFiltrosUpload] = useState(false);
  const [modalFisicoHibrido, setModalFisicoHibrido] = useState(false);
  const [agruparComoDocumentoComposto, setAgruparComoDocumentoComposto] = useState(false);

  // Estados da Bandeja Unificada das Digitalizadoras (OmniScan 12, BookTEK 5, CZUR)
  const [idsBandejaSel, setIdsBandejaSel] = useState<string[]>([]);
  const [nomesBandeja, setNomesBandeja] = useState<Record<string, string>>({});
  const [itensBandejaAtuais, setItensBandejaAtuais] = useState<ItemBandejaScanner[]>([]);
  const [capturandoBandeja, setCapturandoBandeja] = useState(false);
  const [sinalRecarregarBandeja, setSinalRecarregarBandeja] = useState(0);
  const {
    confirmacaoAtiva,
    processandoConfirmacao,
    solicitarConfirmacao,
    fecharConfirmacao,
    executarConfirmacao,
  } = useConfirmacaoSigad();

  const selecionados = pendentes.filter((p) => p.sel);
  const totalFilaUnificada = pendentes.length + itensBandejaAtuais.length;
  const totalMarcadosUnificados = selecionados.length + idsBandejaSel.length;
  const processandoCaptura = enviando || capturandoBandeja;

  const tamanhoTotalFila = useMemo(() => {
    const bytesPc = pendentes.reduce((acc, item) => acc + item.file.size, 0);
    const bytesScanners = itensBandejaAtuais.reduce(
      (acc, item) => acc + (item.tamanhoBytes || 0),
      0
    );
    return bytesPc + bytesScanners;
  }, [pendentes, itensBandejaAtuais]);

  const anoCapturaSelecionado = useMemo(
    () => new Date(`${cadData}T12:00:00`).getFullYear(),
    [cadData]
  );

  const sufixoProtocoloPreview = useMemo(() => {
    const partes = (cadSigla || "FCJA").split("_").filter(Boolean);
    return partes[partes.length - 1] || "FCJA";
  }, [cadSigla]);

  function alterarTipoAtividade(v: string) {
    setCadTipoAtividade(v);
    if (v === "Atividade-Meio") {
      setModoClassificacao("PCD_MEIO");
    } else if (modoClassificacao === "PCD_MEIO") {
      setModoClassificacao("ARRANJO_FCJA");
    }
    if (v === "Atividade-Fim" && classesFim.length > 0) {
      const primeira = classesFim[0]!;
      setCadCodigo(primeira.codigo);
      setCadDescricao(primeira.titulo);
      setPendentes((prev) =>
        prev.map((p) =>
          p.sel
            ? {
                ...p,
                tipoAtividade: v,
                codigo: primeira.codigo,
                descricao: primeira.titulo,
              }
            : p
        )
      );
    } else {
      setCadCodigo("");
      setCadDescricao("");
      setPendentes((prev) =>
        prev.map((p) =>
          p.sel ? { ...p, tipoAtividade: v, codigo: "", descricao: "" } : p
        )
      );
    }
  }

  const nosArranjoFiltrados = useMemo(
    () =>
      nosArranjo.filter(
        (n) => filtroUnidadeArranjo === "TODAS" || n.unidadeInformacao === filtroUnidadeArranjo
      ),
    [nosArranjo, filtroUnidadeArranjo]
  );

  const noArranjoAtual = useMemo(
    () => nosArranjo.find((n) => n.id === arranjoNoIdSel) || null,
    [nosArranjo, arranjoNoIdSel]
  );

  async function aplicarNomenclaturaCodearqNaFila() {
    if (!noArranjoAtual) {
      toast.error("Selecione primeiro um nível no Quadro de Arranjo FCJA.");
      return;
    }
    const alvosScanner = itensBandejaAtuais.filter((i) => idsBandejaSel.includes(i.itemId));
    const alvosPc = pendentes.filter((p) => p.sel);
    const listaNomes = [
      ...alvosScanner.map((i) => i.nomeArquivo),
      ...alvosPc.map((p) => p.file.name),
    ];
    if (listaNomes.length === 0) {
      toast.error("Marque ao menos um item na fila para padronizar o nome pelo CODEARQ.");
      return;
    }
    setPadronizandoNomes(true);
    try {
      const resp = await sugerirNomesLoteCodearq(noArranjoAtual.id, listaNomes);
      let cursor = 0;
      const novosNomesScanner = { ...nomesBandeja };
      for (const it of alvosScanner) {
        const sug = resp.sugestoes[cursor]?.padronizadoCodearq;
        if (sug) novosNomesScanner[it.itemId] = sug;
        cursor += 1;
      }
      setNomesBandeja(novosNomesScanner);

      const mapaPc = new Map<string, string>();
      for (const p of alvosPc) {
        const sug = resp.sugestoes[cursor]?.padronizadoCodearq;
        if (sug) mapaPc.set(p.id, sug);
        cursor += 1;
      }
      if (mapaPc.size > 0) {
        setPendentes((prev) =>
          prev.map((p) => (mapaPc.has(p.id) ? { ...p, nomeCustomizado: mapaPc.get(p.id)! } : p))
        );
      }
      toast.success(
        `${listaNomes.length} nome(s) padronizado(s) pelo CODEARQ (Apêndice 1 — sem espaços/acentos e com zeros à esquerda)!`
      );
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao gerar nomes CODEARQ.");
    } finally {
      setPadronizandoNomes(false);
    }
  }

  function receberArquivos(lista: FileList | null) {
    if (!lista || lista.length === 0) return;
    const novosErros: string[] = [];
    const aceitos: Pendente[] = [];

    for (const file of Array.from(lista)) {
      const sufixo = file.name.split(".").pop()?.toLowerCase() ?? "";
      if (!EXT_POR_SUFIXO[sufixo]) {
        novosErros.push(`${file.name}: formato não aceito (use PDF, DOCX, XLSX, CSV, TIFF, JPG ou PNG).`);
        continue;
      }
      if (file.size > TAMANHO_MAX) {
        novosErros.push(`${file.name}: ${formatarTamanho(file.size)} excede o limite de 250 MB.`);
        continue;
      }
      if (file.size === 0) {
        novosErros.push(`${file.name}: arquivo vazio.`);
        continue;
      }
      if (pendentes.some((p) => p.file.name === file.name && p.file.size === file.size)) {
        novosErros.push(`${file.name}: já está na fila de captura.`);
        continue;
      }

      aceitos.push({
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        nomeCustomizado: file.name,
        sel: true,
        data: cadData,
        tipoAtividade: cadTipoAtividade,
        codigo: cadCodigo,
        descricao: cadDescricao,
        descricaoContextual: cadDescricaoContextual,
        tipo: cadTipo,
        nucleo: cadNucleo,
        sigla: cadSigla,
        autor: cadAutor,
        statusDocumento: cadStatusDoc,
        nivelAcesso: cadNivelAcesso,
        hipoteseLegal: cadHipoteseLegal,
        dossieId: cadDossieId,
        progresso: 0,
        status: "aguardando",
      });
    }

    setErros(novosErros);
    if (novosErros.length > 0)
      toast.error(`${novosErros.length} arquivo(s) recusado(s)`, { description: novosErros[0] });
    if (aceitos.length > 0) {
      setPendentes((prev) => [...prev, ...aceitos]);
      toast.success(`${aceitos.length} arquivo(s) adicionado(s) à fila de captura`, {
        description: "Revise os metadados abaixo e clique em Capturar no SIGAD.",
      });
    }
  }

  function aplicarEmLote() {
    const alvos = pendentes.filter((p) => p.sel);
    if (alvos.length === 0) {
      toast.error("Marque ao menos um arquivo na fila.");
      return;
    }
    setPendentes((prev) =>
      prev.map((p) =>
        p.sel
          ? {
              ...p,
              data: cadData,
              tipoAtividade: cadTipoAtividade,
              codigo: cadCodigo,
              descricao: cadDescricao,
              descricaoContextual: cadDescricaoContextual,
              tipo: cadTipo,
              nucleo: cadNucleo,
              sigla: cadSigla,
              autor: cadAutor,
              statusDocumento: cadStatusDoc,
              nivelAcesso: cadNivelAcesso,
              hipoteseLegal: cadHipoteseLegal,
              dossieId: cadDossieId,
              editado: true,
            }
          : p
      )
    );
    toast.success(`Metadados sincronizados em ${alvos.length} arquivo(s) marcado(s)!`);
  }

  function confirmarCapturaUnificada() {
    const alvosPc = pendentes.filter((p) => p.sel);
    const alvosBandeja = itensBandejaAtuais.filter((i) =>
      idsBandejaSel.includes(i.itemId)
    );
    const totalSel = alvosPc.length + alvosBandeja.length;

    if (totalSel === 0) {
      toast.error("Marque ao menos um documento na fila acima para capturar.");
      return;
    }

    const nomesResumo = [
      ...alvosBandeja.map((a) => nomesBandeja[a.itemId] || a.nomeArquivo),
      ...alvosPc.map((a) => a.nomeCustomizado),
    ];
    const compostoAtivo = agruparComoDocumentoComposto && totalSel >= 2;

    solicitarConfirmacao({
      titulo: compostoAtivo
        ? `Capturar ${totalSel} páginas/arquivos como 1 único Documento Composto?`
        : totalSel > 1
        ? `Você deseja prosseguir com a captura dos ${totalSel} documentos?`
        : "Você deseja prosseguir com a captura do documento?",
      descricao:
        "Esta ação depositará oficialmente os itens selecionados (vindos das digitalizadoras e/ou do computador) no repositório do SIGAD FCJA, gerando Protocolo NUP, hash SHA-256, dimensões físicas reais (cm/mm) e registro imutável na Trilha de Auditoria.",
      categoriaNormativa: "Central Unificada de Captura · e-ARQ Brasil v2 & Metrologia 1:1",
      variante: "sucesso",
      rotuloConfirmar: compostoAtivo
        ? `Sim, Protocolar 1 Composto (${totalSel} itens)`
        : totalSel > 1
        ? `Sim, Capturar ${totalSel} Documentos`
        : "Sim, Prosseguir com a Captura",
      detalhesAlvo: [
        `Documento(s): ${nomesResumo.slice(0, 3).join(", ")}${
          nomesResumo.length > 3 ? ` (+${nomesResumo.length - 3})` : ""
        }`,
        `Origem na fila: ${alvosBandeja.length} das digitalizadoras · ${alvosPc.length} do computador`,
        `Núcleo Produtor: ${cadNucleo}`,
        `Classificação PCD: ${cadCodigo || "Padrão"} (${cadTipoAtividade}) · Tipologia: ${cadTipo}`,
        `Status & Acesso: ${cadStatusDoc} · ${cadNivelAcesso}`,
      ],
      onConfirmar: executarCapturaUnificada,
    });
  }

  function confirmarLimparFila() {
    if (pendentes.length === 0 && idsBandejaSel.length === 0) return;
    solicitarConfirmacao({
      titulo: "Você deseja limpar a seleção / arquivos locais da fila?",
      descricao:
        "Os arquivos carregados do computador que ainda não foram protocolados serão removidos da fila temporária e os itens das digitalizadoras serão desmarcados.",
      categoriaNormativa: "Fila Unificada · Confirmação",
      variante: "atencao",
      rotuloConfirmar: "Sim, Limpar Seleção",
      detalhesAlvo: [
        `${pendentes.length} arquivo(s) do computador · ${idsBandejaSel.length} marcado(s) das digitalizadoras`,
      ],
      onConfirmar: () => {
        setPendentes([]);
        setIdsBandejaSel([]);
        setErros([]);
      },
    });
  }

  async function executarCapturaUnificada() {
    const alvosPc = pendentes.filter((p) => p.sel);
    const idsScanner = [...idsBandejaSel];
    const totalSel = alvosPc.length + idsScanner.length;
    if (totalSel === 0) return;

    const compostoAtivo = agruparComoDocumentoComposto && totalSel >= 2;
    const todosCriados: Doc[] = [];
    let docCompostoPrincipal: Doc | null = null;

    setEnviando(true);
    if (idsScanner.length > 0) setCapturandoBandeja(true);

    try {
      // 1. Processa primeiro os itens marcados das Digitalizadoras diretamente no servidor
      if (idsScanner.length > 0) {
        const respScanner = await capturarLoteBandejaNoSigad({
          itemIds: idsScanner,
          agruparComoComposto: compostoAtivo,
          nucleo: cadNucleo,
          sigla: cadSigla,
          ano: anoCapturaSelecionado,
          categoria: cadTipo,
          tipoAtividade: cadTipoAtividade,
          codigoClassificacao: cadCodigo,
          descricaoCodigo: cadDescricao,
          descricao: cadDescricaoContextual,
          autor: cadAutor,
          statusDocumento: cadStatusDoc,
          nivelAcesso: cadNivelAcesso,
          hipoteseLegal: cadNivelAcesso !== "OSTENSIVO" ? cadHipoteseLegal : "",
          dossieId: cadDossieId !== null ? String(cadDossieId) : "",
          nomesCustomizados: nomesBandeja,
          unidadeInformacao:
            modoClassificacao === "ARRANJO_FCJA" && noArranjoAtual
              ? noArranjoAtual.unidadeInformacao
              : modoClassificacao === "PCD_MEIO"
              ? "ADMINISTRATIVO_APEPB"
              : "ARQUIVO",
          arranjoNoId: modoClassificacao === "ARRANJO_FCJA" ? arranjoNoIdSel : "",
          nivelDescricao: "Item",
          dataDocumentoOriginal: cadDataDocOriginal.trim() || String(anoCapturaSelecionado),
          pontosAcesso: cadPontosAcesso.trim() || "000",
          estadoConservacao: cadEstadoConservacao,
          higienizadoDesmetalizado: cadHigienizado,
          padronizarNomesCodearq,
        });
        todosCriados.push(...respScanner.documentos);
        if (compostoAtivo && respScanner.documentos[0]) {
          docCompostoPrincipal = respScanner.documentos[0];
        }
        setIdsBandejaSel([]);
        setSinalRecarregarBandeja((s) => s + 1);
      }

      // 2. Processa os arquivos marcados do Computador Local (se houver)
      if (alvosPc.length > 0) {
        if (compostoAtivo && docCompostoPrincipal) {
          // Anexa os arquivos locais ao mesmo NUP Composto já iniciado pela digitalizadora
          let tamanhoAcum = Number(docCompostoPrincipal.tamanho || 0);
          for (const anx of alvosPc) {
            setPendentes((prev) =>
              prev.map((x) => (x.id === anx.id ? { ...x, status: "enviando", progresso: 65 } : x))
            );
            const resAnx = await adicionarComponenteDigital(
              docCompostoPrincipal.id,
              anx.file,
              anx.nomeCustomizado,
              "ANEXO",
              `Anexado em captura unificada ao protocolo ${docCompostoPrincipal.numeroProtocolo}`
            );
            tamanhoAcum = resAnx.tamanhoTotalDocumento;
            setPendentes((prev) =>
              prev.map((x) => (x.id === anx.id ? { ...x, status: "concluido", progresso: 100 } : x))
            );
          }
          docCompostoPrincipal.tamanho = tamanhoAcum;
          window.dispatchEvent(new CustomEvent("fcja-acervo-atualizado"));
        } else if (compostoAtivo && alvosPc.length >= 2) {
          const principal = alvosPc[0]!;
          const anexos = alvosPc.slice(1);
          setPendentes((prev) =>
            prev.map((x) =>
              x.id === principal.id ? { ...x, status: "enviando", progresso: 50 } : x
            )
          );
          const ano = new Date(`${principal.data}T12:00:00`).getFullYear();
          const sufixo = principal.file.name.split(".").pop()?.toLowerCase() ?? "";
          const ext = EXT_POR_SUFIXO[sufixo] ?? "pdf";
          const categoria = principal.tipo || "Relatório";

          const formData = new FormData();
          formData.append("file", principal.file);
          formData.append("nome", principal.nomeCustomizado);
          formData.append("ext", ext);
          formData.append("tipo_atividade", principal.tipoAtividade);
          formData.append("codigo_classificacao", principal.codigo);
          formData.append("descricao_codigo", principal.descricao);
          formData.append("descricao", principal.descricaoContextual || "");
          formData.append("categoria", categoria);
          formData.append("ano", String(ano));
          formData.append("nucleo", principal.nucleo);
          formData.append("sigla", principal.sigla);
          formData.append("autor", principal.autor || "Fundação Casa de José Américo (FCJA)");
          formData.append("status_documento", principal.statusDocumento || "ORIGINAL");
          formData.append("nivel_acesso", principal.nivelAcesso || "OSTENSIVO");
          formData.append("hipotese_legal", principal.hipoteseLegal || "");
          if (principal.dossieId !== null && principal.dossieId !== undefined) {
            formData.append("dossie_id", String(principal.dossieId));
          }
          formData.append(
            "unidade_informacao",
            modoClassificacao === "ARRANJO_FCJA" && noArranjoAtual
              ? noArranjoAtual.unidadeInformacao
              : modoClassificacao === "PCD_MEIO"
              ? "ADMINISTRATIVO_APEPB"
              : "ARQUIVO"
          );
          formData.append(
            "arranjo_no_id",
            modoClassificacao === "ARRANJO_FCJA" ? arranjoNoIdSel : ""
          );
          formData.append(
            "data_documento_original",
            cadDataDocOriginal.trim() || String(ano)
          );
          formData.append("pontos_acesso", cadPontosAcesso.trim() || "000");
          formData.append("estado_conservacao", cadEstadoConservacao);
          formData.append("higienizado_desmetalizado", cadHigienizado ? "1" : "0");
          formData.append("usuario_responsavel", usuarioLogado || "sistema");
          formData.append("papel_usuario", usuarioPapel || "");

          const res = await fetch(`${API_BASE_URL}/api/upload`, {
            method: "POST",
            headers: obterHeadersAuth(),
            body: formData,
          });
          if (!res.ok) {
            const errBody = await res.json().catch(() => null);
            throw new Error(errBody?.detail || "Erro ao protocolar componente principal.");
          }
          const resp = await res.json();

          let tamanhoAcumulado = Number(resp.tamanho || principal.file.size);
          for (const anx of anexos) {
            setPendentes((prev) =>
              prev.map((x) => (x.id === anx.id ? { ...x, status: "enviando", progresso: 65 } : x))
            );
            const resAnx = await adicionarComponenteDigital(
              resp.id,
              anx.file,
              anx.nomeCustomizado,
              "ANEXO",
              `Capturado em lote composto junto ao protocolo ${resp.numeroProtocolo}`
            );
            tamanhoAcumulado = resAnx.tamanhoTotalDocumento;
            setPendentes((prev) =>
              prev.map((x) => (x.id === anx.id ? { ...x, status: "concluido", progresso: 100 } : x))
            );
          }

          todosCriados.push({
            ...resp,
            id: resp.id,
            numeroProtocolo: resp.numeroProtocolo,
            tipoAtividade: principal.tipoAtividade,
            codigoClassificacao: principal.codigo,
            descricaoCodigo: principal.descricao,
            descricao: resp.descricao ?? principal.descricaoContextual,
            nome: principal.nomeCustomizado,
            ext: ext as Doc["ext"],
            categoria,
            ano,
            nucleo: principal.nucleo,
            sigla: principal.sigla,
            tamanho: tamanhoAcumulado,
            usuarioCaptura: usuarioLogado || "sistema",
            totalComponentes: alvosPc.length,
          });
          window.dispatchEvent(new CustomEvent("fcja-acervo-atualizado"));
        } else {
          for (const p of alvosPc) {
            setPendentes((prev) =>
              prev.map((x) => (x.id === p.id ? { ...x, status: "enviando", progresso: 50 } : x))
            );
            const ano = new Date(`${p.data}T12:00:00`).getFullYear();
            const sufixo = p.file.name.split(".").pop()?.toLowerCase() ?? "";
            const ext = EXT_POR_SUFIXO[sufixo] ?? "pdf";
            const categoria = p.tipo || "Relatório";

            const formData = new FormData();
            formData.append("file", p.file);
            formData.append("nome", p.nomeCustomizado);
            formData.append("ext", ext);
            formData.append("tipo_atividade", p.tipoAtividade);
            formData.append("codigo_classificacao", p.codigo);
            formData.append("descricao_codigo", p.descricao);
            formData.append("descricao", p.descricaoContextual || "");
            formData.append("categoria", categoria);
            formData.append("ano", String(ano));
            formData.append("nucleo", p.nucleo);
            formData.append("sigla", p.sigla);
            formData.append("autor", p.autor || "Fundação Casa de José Américo (FCJA)");
            formData.append("status_documento", p.statusDocumento || "ORIGINAL");
            formData.append("nivel_acesso", p.nivelAcesso || "OSTENSIVO");
            formData.append("hipotese_legal", p.hipoteseLegal || "");
            if (p.dossieId !== null && p.dossieId !== undefined) {
              formData.append("dossie_id", String(p.dossieId));
            }
            formData.append(
              "unidade_informacao",
              modoClassificacao === "ARRANJO_FCJA" && noArranjoAtual
                ? noArranjoAtual.unidadeInformacao
                : modoClassificacao === "PCD_MEIO"
                ? "ADMINISTRATIVO_APEPB"
                : "ARQUIVO"
            );
            formData.append(
              "arranjo_no_id",
              modoClassificacao === "ARRANJO_FCJA" ? arranjoNoIdSel : ""
            );
            formData.append(
              "data_documento_original",
              cadDataDocOriginal.trim() || String(ano)
            );
            formData.append("pontos_acesso", cadPontosAcesso.trim() || "000");
            formData.append("estado_conservacao", cadEstadoConservacao);
            formData.append("higienizado_desmetalizado", cadHigienizado ? "1" : "0");
            formData.append("usuario_responsavel", usuarioLogado || "sistema");
            formData.append("papel_usuario", usuarioPapel || "");

            const res = await fetch(`${API_BASE_URL}/api/upload`, {
              method: "POST",
              headers: obterHeadersAuth(),
              body: formData,
            });
            if (!res.ok) {
              const errBody = await res.json().catch(() => null);
              throw new Error(errBody?.detail || `Falha ao enviar: ${p.file.name}`);
            }
            const resp = await res.json();

            todosCriados.push({
              ...resp,
              id: resp.id,
              numeroProtocolo: resp.numeroProtocolo,
              tipoAtividade: p.tipoAtividade,
              codigoClassificacao: p.codigo,
              descricaoCodigo: p.descricao,
              descricao: resp.descricao ?? p.descricaoContextual,
              nome: p.nomeCustomizado,
              ext: ext as Doc["ext"],
              categoria,
              ano,
              nucleo: p.nucleo,
              sigla: p.sigla,
              usuarioCaptura: usuarioLogado || "sistema",
            });
            setPendentes((prev) =>
              prev.map((x) => (x.id === p.id ? { ...x, status: "concluido", progresso: 100 } : x))
            );
          }
        }
        setPendentes((prev) => prev.filter((p) => !p.sel));
      }

      if (todosCriados.length > 0) {
        onDocsUploaded(todosCriados);
        const anos = todosCriados.map((n) => n.ano);
        setFiltrosUpload((f) => ({
          ...f,
          tipos: [],
          anoDe: Math.min(ANO_MIN, ...anos, f.anoDe),
          anoAte: Math.max(ANO_MAX, ...anos, f.anoAte),
          nucleo: "Todos",
        }));
        toast.success(`${todosCriados.length} documento(s) capturado(s) no SIGAD!`, {
          description: `Protocolo NUP, Hash SHA-256 e Metrologia registrados (${
            todosCriados[0]?.numeroProtocolo || ""
          }).`,
        });
      }
      setAgruparComoDocumentoComposto(false);
      setErros([]);
    } catch (e: unknown) {
      setPendentes((prev) =>
        prev.map((x) =>
          x.status === "enviando" ? { ...x, status: "aguardando", progresso: 0 } : x
        )
      );
      toast.error(
        e instanceof Error ? e.message : "Falha durante a captura unificada no SIGAD."
      );
    } finally {
      setEnviando(false);
      setCapturandoBandeja(false);
    }
  }

  const documentosUpload = useMemo(
    () =>
      acervo.filter((d) => {
        const tipoOk = filtrosUpload.tipos.length === 0 || filtrosUpload.tipos.includes(d.categoria);
        const anoOk = d.ano >= filtrosUpload.anoDe && d.ano <= filtrosUpload.anoAte;
        const nucleoOk = filtrosUpload.nucleo === "Todos" || d.nucleo === filtrosUpload.nucleo;
        const pastaOk =
          !filtrosUpload.prefixoPasta ||
          d.codigoClassificacao?.startsWith(filtrosUpload.prefixoPasta);

        if (!tipoOk || !anoOk || !nucleoOk || !pastaOk) return false;

        if (!buscaAcervo.trim()) return true;
        const q = buscaAcervo.toLowerCase();
        return (
          d.nome.toLowerCase().includes(q) ||
          (d.numeroProtocolo || "").toLowerCase().includes(q) ||
          (d.codigoClassificacao || "").toLowerCase().includes(q) ||
          (d.descricaoCodigo || "").toLowerCase().includes(q) ||
          (d.descricao || "").toLowerCase().includes(q) ||
          (d.nucleo || "").toLowerCase().includes(q) ||
          (d.autor || "").toLowerCase().includes(q) ||
          (d.hashSha256 || "").toLowerCase().includes(q)
        );
      }),
    [filtrosUpload, acervo, buscaAcervo]
  );

  const chipsUpload: Chip[] = [
    ...filtrosUpload.tipos.map((t) => ({
      id: `tipo-${t}`,
      label: `Tipo: ${t}`,
      onRemove: () =>
        setFiltrosUpload((f) => ({ ...f, tipos: f.tipos.filter((x) => x !== t) })),
    })),
    ...(filtrosUpload.anoDe !== ANO_MIN || filtrosUpload.anoAte !== ANO_MAX
      ? [
          {
            id: "periodo",
            label:
              filtrosUpload.anoDe === filtrosUpload.anoAte
                ? `Ano: ${filtrosUpload.anoDe}`
                : `Período: ${filtrosUpload.anoDe}–${filtrosUpload.anoAte}`,
            onRemove: () =>
              setFiltrosUpload((f) => ({ ...f, anoDe: ANO_MIN, anoAte: ANO_MAX })),
          },
        ]
      : []),
    ...(filtrosUpload.nucleo !== "Todos"
      ? [
          {
            id: "nucleo",
            label: `Núcleo: ${filtrosUpload.nucleo}`,
            onRemove: () => setFiltrosUpload((f) => ({ ...f, nucleo: "Todos" })),
          },
        ]
      : []),
    ...(filtrosUpload.prefixoPasta
      ? [
          {
            id: "pasta",
            label: `Pasta: ${filtrosUpload.prefixoPasta}`,
            onRemove: () => setFiltrosUpload((f) => ({ ...f, prefixoPasta: "" })),
          },
        ]
      : []),
  ];

  return (
    <div className="mx-auto max-w-7xl animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-6">
      {/* Input oculto global de arquivos */}
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.tif,.tiff,.jpg,.jpeg,.png"
        onChange={(e) => {
          receberArquivos(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Cabeçalho Principal */}
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-6">
        <div>
          <h2 className="mt-1 text-3xl font-semibold tracking-tight">
            Estação de Captura & Indexação Arquivística
          </h2>
          <p className="mt-1 text-sm text-muted-foreground max-w-3xl">

          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={urlExportarPlanilhaApendice1Cq()}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50/80 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors"
            title="Baixar Planilha Oficial de Controle de Qualidade (Apêndice 1 das Diretrizes FCJA)"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
            Planilha CQ — Apêndice 1 (.xlsx)
          </a>
          <Button
            variant="outline"
            onClick={() => setModalFisicoHibrido(true)}
            className="gap-2 border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100"
          >
            <Archive className="h-4 w-4 text-amber-700" />
            Registrar Documento Físico / Híbrido
          </Button>
          {onAbrirEditor && (
            <Button
              variant="outline"
              onClick={onAbrirEditor}
              className="gap-2 border-blue-300 bg-blue-50/70 text-blue-800 hover:bg-blue-100"
            >
              <PencilLine className="h-4 w-4 text-blue-600" />
              Criar Documento no Editor
            </Button>
          )}
          <Button
            variant="brand"
            onClick={() => inputRef.current?.click()}
            className="gap-2 shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Selecionar Arquivos no PC
          </Button>
        </div>
      </header>

      {/* Strip de Indicadores Rápidos da Estação de Captura */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Fila de Captura Atual
            </span>
            <CloudUpload className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">
            {totalFilaUnificada}{" "}
            <span className="text-sm font-normal text-slate-500">arq.</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {totalMarcadosUnificados} marcado(s) · {formatarTamanho(tamanhoTotalFila)}
          </p>
        </div>

        <div className="rounded-2xl border bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Padrão de Protocolo NUP
            </span>
            <Hash className="h-4 w-4 text-purple-600" />
          </div>
          <p className="mt-1.5 font-mono text-base font-bold text-purple-700 truncate">
            FCJA.{sufixoProtocoloPreview}.{anoCapturaSelecionado}.XXXX
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Sequencial único + Hash SHA-256
          </p>
        </div>

        <div className="rounded-2xl border bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Regime TTD Selecionado
            </span>
            <Sparkles className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-sm font-bold text-emerald-800 truncate">
            {cadTipoAtividade === "Atividade-Fim"
              ? "Guarda Permanente (RDC-Arq)"
              : "Tabela de Temporalidade (Meio)"}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 truncate">
            {cadCodigo
              ? `Classe ativa: ${cadCodigo}`
              : "Selecione a classe PCD abaixo"}
          </p>
        </div>

        <div className="rounded-2xl border bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total no Acervo SIGAD
            </span>
            <Layers className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">{acervo.length}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {dossiesAbertos.length} dossiê(s) aberto(s) para juntada
          </p>
        </div>
      </div>

      {/* PASSO 1: CENTRAL UNIFICADA DE ENTRADA & FILA (COMPUTADOR + DIGITALIZADORAS EM UM SÓ LUGAR) */}
      <BandejaDigitalizadoras
        itensLocais={pendentes.map((p) => {
          const anoItem = new Date(`${p.data}T12:00:00`).getFullYear();
          const dossieVinculado =
            p.dossieId !== null
              ? dossiesAbertos.find((d) => String(d.id) === String(p.dossieId))
              : undefined;
          return {
            id: p.id,
            file: p.file,
            sel: p.sel,
            nomeCustomizado: p.nomeCustomizado,
            tipoAtividade: p.tipoAtividade,
            codigo: p.codigo,
            tipo: p.tipo,
            ano: anoItem,
            nucleo: p.nucleo,
            statusDocumento: p.statusDocumento,
            nivelAcesso: p.nivelAcesso,
            codigoDossie: dossieVinculado?.codigoDossie,
            progresso: p.progresso,
            status: p.status,
          };
        })}
        onAbrirSeletorArquivosPc={() => inputRef.current?.click()}
        onReceberArquivosDrop={receberArquivos}
        onAlternarItemLocal={(id) =>
          setPendentes((prev) =>
            prev.map((x) => (x.id === id ? { ...x, sel: !x.sel } : x))
          )
        }
        onRenomearItemLocal={(id, novoNome) =>
          setPendentes((prev) =>
            prev.map((x) => (x.id === id ? { ...x, nomeCustomizado: novoNome } : x))
          )
        }
        onRemoverItemLocal={(id) =>
          setPendentes((prev) => prev.filter((x) => x.id !== id))
        }
        onSelecionarTodosUnificado={(marcar) => {
          setPendentes((prev) => prev.map((x) => ({ ...x, sel: marcar })));
          setIdsBandejaSel(marcar ? itensBandejaAtuais.map((i) => i.itemId) : []);
        }}
        idsSelecionados={idsBandejaSel}
        onIdsSelecionadosChange={setIdsBandejaSel}
        nomesCustomizados={nomesBandeja}
        onNomeCustomizadoChange={(itemId, novoNome) =>
          setNomesBandeja((prev) => ({ ...prev, [itemId]: novoNome }))
        }
        agruparComposto={agruparComoDocumentoComposto}
        onAgruparCompostoChange={setAgruparComoDocumentoComposto}
        onItensCarregados={setItensBandejaAtuais}
        processandoCaptura={processandoCaptura}
        recarregarSignal={sinalRecarregarBandeja}
      />

      {/* Alertas de Erro de Validação de Arquivo */}
      {erros.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-1">
          {erros.map((e) => (
            <p key={e} className="flex items-center gap-2 text-sm text-red-700 font-medium">
              <AlertCircle className="h-4 w-4 shrink-0" /> {e}
            </p>
          ))}
        </div>
      )}

      {/* PASSO 2: METADADOS UNIFICADOS DE CAPTURA (ABRE ASSIM QUE HOUVER ARQUIVO DO PC OU DE DIGITALIZADORA) */}
      {totalFilaUnificada > 0 && (
        <div className="space-y-6">
          <div className="rounded-2xl border bg-white p-6 shadow-sm space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white mt-0.5">
                  2
                </span>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Metadados Unificados de Captura (Proveniência, Acesso e Classificação PCD)
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Preenchimento único aplicado aos{" "}
                    <strong>{totalMarcadosUnificados} item(ns) marcado(s) acima</strong> — exportado
                    automaticamente em <code>metadata.csv</code> (com <code>dcterms.extent</code>) e{" "}
                    <code>rights.csv</code> para o Archivematica.
                  </p>
                </div>
              </div>

              <span className="rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-semibold text-blue-800">
                {totalMarcadosUnificados} de {totalFilaUnificada} marcado(s) para captura
              </span>
            </div>

            {/* SEÇÃO A: PROVENIÊNCIA, CRONOLOGIA E IDENTIFICAÇÃO NOBRADE */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                <CalendarClock className="h-3.5 w-3.5 text-blue-600" />
                A. Cronologia de Captura & Proveniência Orgânica (NOBRADE)
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="space-y-1.5 md:col-span-3">
                  <Label>Data e Hora de Captura</Label>
                  <div className="flex h-9 w-full items-center justify-between rounded-md border border-input bg-white px-3 py-1 shadow-xs gap-2">
                    <input
                      type="date"
                      value={cadData}
                      onChange={(e) => {
                        setCadData(e.target.value);
                        setPendentes((prev) =>
                          prev.map((p) => (p.sel ? { ...p, data: e.target.value } : p))
                        );
                      }}
                      className="bg-transparent border-0 outline-none text-sm cursor-pointer w-full"
                    />
                    <span className="text-xs text-slate-500 select-none font-mono border-l border-input pl-2 shrink-0">
                      {new Date().toLocaleTimeString("pt-BR", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <Label>Ano</Label>
                  <Select
                    value={String(anoCapturaSelecionado)}
                    onValueChange={(v) => {
                      const nova = `${v}${cadData.slice(4)}`;
                      setCadData(nova);
                      setPendentes((prev) =>
                        prev.map((p) => (p.sel ? { ...p, data: nova } : p))
                      );
                    }}
                  >
                    <SelectTrigger className="bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ANOS.map((a) => (
                        <SelectItem key={a} value={String(a)}>
                          {a}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 md:col-span-4 min-w-0">
                  <Label>Núcleo Produtor</Label>
                  <Select
                    value={cadNucleo}
                    onValueChange={(v) => {
                      setCadNucleo(v);
                      const novaSigla = SIGLA_POR_NUCLEO[v] || "";
                      setCadSigla(novaSigla);
                      setPendentes((prev) =>
                        prev.map((p) => (p.sel ? { ...p, nucleo: v, sigla: novaSigla } : p))
                      );
                    }}
                  >
                    <SelectTrigger className="bg-white [&>span]:truncate" title={cadNucleo}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-80 w-[min(44rem,95vw)] min-w-[var(--radix-select-trigger-width)] overflow-y-auto p-2">
                      {NUCLEOS.filter((n) => n !== "Todos").map((n) => (
                        <SelectItem
                          key={n}
                          value={n}
                          className="items-start whitespace-normal py-2.5 px-3"
                        >
                          <span className="block leading-snug">{n}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 md:col-span-3">
                  <Label>Sigla NOBRADE</Label>
                  <Input
                    list="siglas-list"
                    value={cadSigla}
                    onChange={(e) => {
                      setCadSigla(e.target.value);
                      setPendentes((prev) =>
                        prev.map((p) => (p.sel ? { ...p, sigla: e.target.value } : p))
                      );
                    }}
                    placeholder="Ex: BR_PB_FCJA..."
                    className="bg-white font-mono text-xs"
                  />
                  <datalist id="siglas-list">
                    {Object.values(SIGLA_POR_NUCLEO).map((sigla) => (
                      <option key={sigla} value={sigla} />
                    ))}
                  </datalist>
                </div>
              </div>
            </div>

            {/* SEÇÃO B: CONTEXTO DIPLOMÁTICO, AUTORIA, ACESSO (LAI/LGPD) E DOSSIÊ */}
            <div className="space-y-3 border-t pt-5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                <Building2 className="h-3.5 w-3.5 text-purple-600" />
                B. Autoria, Status Diplomático, Direitos de Acesso (LAI/LGPD) & Juntada em Dossiê
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="space-y-1.5 md:col-span-3">
                  <Label>Autor / Entidade Produtora</Label>
                  <Input
                    value={cadAutor}
                    onChange={(e) => {
                      setCadAutor(e.target.value);
                      setPendentes((prev) =>
                        prev.map((p) => (p.sel ? { ...p, autor: e.target.value } : p))
                      );
                    }}
                    placeholder="Fundação Casa de José Américo (FCJA)"
                    className="bg-white"
                  />
                </div>

                <div className="space-y-1.5 md:col-span-3">
                  <Label>Status do Documento</Label>
                  <Select
                    value={cadStatusDoc}
                    onValueChange={(v) => {
                      setCadStatusDoc(v);
                      setPendentes((prev) =>
                        prev.map((p) => (p.sel ? { ...p, statusDocumento: v } : p))
                      );
                    }}
                  >
                    <SelectTrigger className="bg-white [&>span]:truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUS_DOCUMENTO_OPCOES.map((op) => (
                        <SelectItem key={op.valor} value={op.valor}>
                          {op.rotulo}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 md:col-span-3">
                  <Label className="flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-emerald-600" />
                    Nível de Acesso (LAI / LGPD)
                  </Label>
                  <Select
                    value={cadNivelAcesso}
                    onValueChange={(v) => {
                      setCadNivelAcesso(v);
                      setPendentes((prev) =>
                        prev.map((p) => (p.sel ? { ...p, nivelAcesso: v } : p))
                      );
                    }}
                  >
                    <SelectTrigger className="bg-white [&>span]:truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {NIVEIS_ACESSO_OPCOES.map((op) => (
                        <SelectItem key={op.valor} value={op.valor}>
                          {op.rotulo}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 md:col-span-3 min-w-0">
                  <Label className="flex items-center gap-1.5">
                    <FolderKanban className="h-3.5 w-3.5 text-purple-600" />
                    Dossiê / Processo (Unidade de Arquivamento)
                  </Label>
                  <Select
                    value={cadDossieId !== null ? String(cadDossieId) : "AVULSO"}
                    onValueChange={(v) => {
                      const novoId = v === "AVULSO" ? null : v;
                      setCadDossieId(novoId);
                      setPendentes((prev) =>
                        prev.map((p) => (p.sel ? { ...p, dossieId: novoId } : p))
                      );
                    }}
                  >
                    <SelectTrigger className="bg-white [&>span]:truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-72 w-[min(36rem,95vw)]">
                      <SelectItem value="AVULSO">
                        Documento Avulso (Sem juntada imediata a Dossiê)
                      </SelectItem>
                      {dossiesAbertos.map((d) => (
                        <SelectItem key={d.id} value={String(d.id)}>
                          {d.codigoDossie} — {d.titulo}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {cadNivelAcesso !== "OSTENSIVO" && (
                  <div className="space-y-1.5 md:col-span-12 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
                    <Label className="text-amber-900 font-semibold">
                      Hipótese Legal de Restrição (Obrigatória para <code>rights.csv</code> no Archivematica — LAI / LGPD)
                    </Label>
                    <Input
                      value={cadHipoteseLegal}
                      onChange={(e) => {
                        setCadHipoteseLegal(e.target.value);
                        setPendentes((prev) =>
                          prev.map((p) => (p.sel ? { ...p, hipoteseLegal: e.target.value } : p))
                        );
                      }}
                      placeholder="Ex: Art. 31 da Lei Federal nº 12.527/2011 (LAI) — Informações Pessoais / LGPD"
                      className="bg-white border-amber-300"
                    />
                  </div>
                )}

                {/* Campos Normativos das Diretrizes FCJA (Quadro 1 & Quadro 4): Data do Original, Pontos de Acesso e Preparo Digitalih */}
                <div className="space-y-1.5 md:col-span-3">
                  <Label>Data(s) do Original (Quadro 4)</Label>
                  <Input
                    value={cadDataDocOriginal}
                    onChange={(e) => setCadDataDocOriginal(e.target.value)}
                    placeholder="Ex: 1930, [1900?], 1921-1926"
                    className="bg-white text-xs"
                    title="Aceita datas históricas do documento original (séculos XIX-XXI), independente da data da digitalização"
                  />
                </div>

                <div className="space-y-1.5 md:col-span-5">
                  <Label>Pontos de Acesso / Palavras-chave (3 a 5 termos — Quadro 4)</Label>
                  <Input
                    value={cadPontosAcesso}
                    onChange={(e) => setCadPontosAcesso(e.target.value)}
                    placeholder="Ex: Revolução de 1930; João Pessoa; Correspondência política"
                    className="bg-white text-xs"
                  />
                </div>

                <div className="space-y-1.5 md:col-span-4">
                  <Label>Conservação &amp; Preparo Físico (Quadro 1)</Label>
                  <div className="flex items-center gap-2">
                    <Select value={cadEstadoConservacao} onValueChange={setCadEstadoConservacao}>
                      <SelectTrigger className="bg-white text-xs flex-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Bom">Conservação: Bom</SelectItem>
                        <SelectItem value="Regular (Com manchas/dobras)">Regular (Manchas/Dobras)</SelectItem>
                        <SelectItem value="Frágil (Suporte delicado)">Frágil (Manuseio restrito)</SelectItem>
                        <SelectItem value="Em Restauração">Em Restauração</SelectItem>
                      </SelectContent>
                    </Select>
                    <label
                      className="flex cursor-pointer items-center gap-1.5 rounded-md border bg-slate-50 px-2.5 py-2 text-[11px] font-medium text-slate-700 shrink-0"
                      title="Quadro 1 Diretrizes FCJA: documento higienizado e desmetalizado antes da digitalização"
                    >
                      <Checkbox
                        checked={cadHigienizado}
                        onCheckedChange={(v) => setCadHigienizado(v === true)}
                      />
                      Higienizado
                    </label>
                  </div>
                </div>

                {/* Campo de Descrição Contextual / Âmbito e Conteúdo */}
                <div className="space-y-1.5 md:col-span-12">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="cad-descricao-contextual" className="font-semibold text-slate-800">
                      Descrição / Âmbito e Conteúdo (NOBRADE · Quadro 4)
                    </Label>
                    <span className="text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md px-2 py-0.5">
                      Exportado como <code>dc.description</code> no Archivematica
                    </span>
                  </div>
                  <Textarea
                    id="cad-descricao-contextual"
                    rows={3}
                    value={cadDescricaoContextual}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCadDescricaoContextual(val);
                      setPendentes((prev) =>
                        prev.map((p) => (p.sel ? { ...p, descricaoContextual: val } : p))
                      );
                    }}
                    placeholder="Registre informações detalhadas sobre o documento (ex: contexto histórico de uma fotografia, pessoas identificadas, local, evento, assunto ou observações técnicas) para garantir que a informação possa ser compreendida e interpretada no futuro..."
                    className="bg-white resize-y text-sm"
                  />
                </div>
              </div>
            </div>

            {/* SEÇÃO C: PLANO DE CLASSIFICAÇÃO / QUADRO DE ARRANJO MULTINÍVEL FCJA, PCD & TTD */}
            <div className="space-y-4 border-t pt-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <Layers className="h-3.5 w-3.5 text-blue-600" />
                    C. Plano de Classificação Documental / Quadro de Arranjo FCJA
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Classifique pelo Quadro de Arranjo Multinível (Fundo, Grupo, Subgrupo, Série, Subsérie) ou pelas tabelas de Atividade-Fim / Atividade-Meio (APEPB).
                  </p>
                </div>

                {/* Seletor de Regime de Classificação da Realidade FCJA */}
                <div className="inline-flex flex-wrap rounded-xl border bg-slate-100 p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setModoClassificacao("ARRANJO_FCJA");
                      setCadTipoAtividade("Atividade-Fim");
                      if (noArranjoAtual) {
                        setCadCodigo(noArranjoAtual.codearqCompleto);
                        setCadDescricao(noArranjoAtual.caminhoHierarquico);
                        setCadSigla(noArranjoAtual.codearqCompleto);
                      }
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                      modoClassificacao === "ARRANJO_FCJA"
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Quadro de Arranjo FCJA (Fundo → Subsérie)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModoClassificacao("PCD_FIM");
                      alterarTipoAtividade("Atividade-Fim");
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                      modoClassificacao === "PCD_FIM"
                        ? "bg-purple-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Atividade-Fim (Núcleos)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModoClassificacao("PCD_MEIO");
                      alterarTipoAtividade("Atividade-Meio");
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                      modoClassificacao === "PCD_MEIO"
                        ? "bg-white text-blue-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Atividade-Meio (APEPB)
                  </button>
                </div>
              </div>

              {modoClassificacao === "ARRANJO_FCJA" ? (
                <div className="w-full rounded-2xl border border-indigo-200 bg-gradient-to-b from-indigo-50/60 to-slate-50/60 p-5 space-y-4">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                    <div className="space-y-1.5 md:col-span-3">
                      <Label className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                        Unidade de Informação FCJA
                      </Label>
                      <Select
                        value={filtroUnidadeArranjo}
                        onValueChange={(u) => {
                          setFiltroUnidadeArranjo(u);
                          const candidato = nosArranjo.find(
                            (n) => u === "TODAS" || n.unidadeInformacao === u
                          );
                          if (candidato) {
                            setArranjoNoIdSel(candidato.id);
                            setCadCodigo(candidato.codearqCompleto);
                            setCadDescricao(candidato.caminhoHierarquico);
                            setCadSigla(candidato.codearqCompleto);
                          }
                        }}
                      >
                        <SelectTrigger className="bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ARQUIVO">Arquivo (GEDA / Governadores / MDPB)</SelectItem>
                          <SelectItem value="BIBLIOTECA">Biblioteca &amp; Hemeroteca</SelectItem>
                          <SelectItem value="MUSEU">Museu Casa de José Américo</SelectItem>
                          <SelectItem value="TODAS">Todas as Unidades</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5 md:col-span-6">
                      <Label className="text-xs font-bold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
                        <FolderTree className="h-3.5 w-3.5 text-indigo-600" />
                        Nível do Plano de Classificação (Fundo / Grupo / Subgrupo / Série / Subsérie)
                      </Label>
                      <Select
                        value={arranjoNoIdSel}
                        onValueChange={(idNo) => {
                          setArranjoNoIdSel(idNo);
                          const obj = nosArranjo.find((n) => n.id === idNo);
                          if (obj) {
                            setCadCodigo(obj.codearqCompleto);
                            setCadDescricao(obj.caminhoHierarquico);
                            setCadSigla(obj.codearqCompleto);
                            setPendentes((prev) =>
                              prev.map((p) =>
                                p.sel
                                  ? {
                                      ...p,
                                      tipoAtividade: "Atividade-Fim",
                                      codigo: obj.codearqCompleto,
                                      descricao: obj.caminhoHierarquico,
                                      sigla: obj.codearqCompleto,
                                    }
                                  : p
                              )
                            );
                          }
                        }}
                      >
                        <SelectTrigger className="[&>span]:truncate bg-white">
                          <SelectValue placeholder="Selecione o Fundo, Grupo, Subgrupo, Série ou Subsérie..." />
                        </SelectTrigger>
                        <SelectContent className="max-h-80 w-[min(46rem,95vw)] overflow-y-auto p-2">
                          {nosArranjoFiltrados.map((n) => (
                            <SelectItem
                              key={n.id}
                              value={n.id}
                              className="items-start whitespace-normal py-2 px-3"
                            >
                              <span className="block font-mono text-xs font-bold text-indigo-800">
                                [{n.nivelDescricao}] {n.codearqCompleto} — {n.titulo}
                              </span>
                              <span className="block text-[11px] text-slate-500">
                                {n.caminhoHierarquico}
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5 md:col-span-3">
                      <Label className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                        Gênero / Tipologia Documental
                      </Label>
                      <Select
                        value={cadTipo}
                        onValueChange={(v) => {
                          setCadTipo(v);
                          setPendentes((prev) =>
                            prev.map((p) => (p.sel ? { ...p, tipo: v } : p))
                          );
                        }}
                      >
                        <SelectTrigger className="[&>span]:truncate bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="max-h-80 w-[min(30rem,95vw)] overflow-y-auto p-2">
                          {[
                            "Manuscrito",
                            "Correspondência / Carta",
                            "Fotografia",
                            "Negativo Fotográfico / Diapositivo",
                            "Planta / Mapa Cartográfico",
                            "Gravura / Cartaz / Desenho",
                            "Microfilme / Microficha",
                            ...TIPOLOGIAS_MEIO,
                          ].map((t) => (
                            <SelectItem key={t} value={t} className="text-xs">
                              {t}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Barra de Nomenclatura Padronizada CODEARQ (Apêndice 1, pág. 36) */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-900">
                        CODEARQ Selecionado:{" "}
                        <code className="text-indigo-700 font-bold">
                          {noArranjoAtual?.codearqCompleto || "BR_PB_FCJA"}
                        </code>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Apêndice 1 FCJA: sem espaços, acentos ou cedilha, separado por{" "}
                        <code>_</code> e com zeros à esquerda (ex.:{" "}
                        <code>{noArranjoAtual?.codearqCompleto || "BR_PB_FCJA"}_0001.tif</code>).
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
                        <Checkbox
                          checked={padronizarNomesCodearq}
                          onCheckedChange={(v) => setPadronizarNomesCodearq(v === true)}
                        />
                        Auto-nomear da bandeja pelo CODEARQ
                      </label>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={padronizandoNomes || totalMarcadosUnificados === 0}
                        onClick={aplicarNomenclaturaCodearqNaFila}
                        className="h-8 gap-1.5 border-indigo-300 bg-indigo-50 text-indigo-900 hover:bg-indigo-100 text-xs"
                      >
                        <Wand2 className="h-3.5 w-3.5 text-indigo-700" />
                        {padronizandoNomes
                          ? "Padronizando..."
                          : "Padronizar Nomes da Fila pelo CODEARQ"}
                      </Button>
                    </div>
                  </div>
                </div>
              ) : modoClassificacao === "PCD_MEIO" ? (
                <SeletorHierarquico
                  onSelecionar={(codigo, descricao) => {
                    setCadCodigo(codigo);
                    setCadDescricao(descricao);

                    let sugestao: string = cadTipo;
                    if (descricao) {
                      const descNormal = descricao
                        .toLowerCase()
                        .normalize("NFD")
                        .replace(/[\u0300-\u036f]/g, "");
                      const matches = TIPOLOGIAS_MEIO.filter((t) =>
                        descNormal.includes(
                          t
                            .toLowerCase()
                            .normalize("NFD")
                            .replace(/[\u0300-\u036f]/g, "")
                        )
                      );

                      const melhorMatch = matches.sort((a, b) => b.length - a.length)[0];
                      if (melhorMatch) {
                        sugestao = melhorMatch;
                        setCadTipo(melhorMatch);
                      }
                    }

                    setPendentes((prev) =>
                      prev.map((p) =>
                        p.sel ? { ...p, codigo, descricao, tipo: sugestao } : p
                      )
                    );
                  }}
                >
                  <div className="space-y-1.5 w-full">
                    <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
                        5
                      </span>
                      Tipologia / Espécie Documental
                    </Label>
                    <Select
                      value={cadTipo}
                      onValueChange={(v) => {
                        setCadTipo(v);
                        setPendentes((prev) =>
                          prev.map((p) => (p.sel ? { ...p, tipo: v } : p))
                        );
                      }}
                    >
                      <SelectTrigger className="[&>span]:truncate bg-white" title={cadTipo}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="max-h-80 w-[min(30rem,95vw)] overflow-y-auto p-2">
                        {TIPOLOGIAS_MEIO.map((t) => (
                          <SelectItem
                            key={t}
                            value={t}
                            className="items-start whitespace-normal py-2 px-3 text-xs"
                          >
                            <span className="block leading-snug">{t}</span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </SeletorHierarquico>
              ) : (
                <div className="w-full grid grid-cols-1 md:grid-cols-3 gap-4 p-5 bg-gradient-to-b from-purple-50/60 to-slate-50/60 rounded-2xl border border-purple-200 shadow-xs">
                  <div className="space-y-2 md:col-span-2">
                    <Label className="text-xs font-bold uppercase tracking-wider text-purple-800">
                      Classe de Atividade-Fim da FCJA (PCD / TTD — Guarda Permanente)
                    </Label>
                    <Select
                      value={cadCodigo || classesFim[0]?.codigo || "FIM.100.01"}
                      onValueChange={(cod) => {
                        const cl = classesFim.find((c) => c.codigo === cod);
                        const desc = cl?.titulo || "";
                        setCadCodigo(cod);
                        setCadDescricao(desc);
                        setPendentes((prev) =>
                          prev.map((p) =>
                            p.sel ? { ...p, codigo: cod, descricao: desc } : p
                          )
                        );
                      }}
                    >
                      <SelectTrigger className="[&>span]:truncate bg-white">
                        <SelectValue placeholder="Selecione a classe finalística da FCJA..." />
                      </SelectTrigger>
                      <SelectContent className="max-h-80 w-[min(42rem,95vw)] overflow-y-auto p-2">
                        {classesFim.map((c) => (
                          <SelectItem
                            key={c.codigo}
                            value={c.codigo}
                            className="items-start whitespace-normal py-2.5 px-3"
                          >
                            <span className="block font-mono text-xs font-bold text-purple-700">
                              {c.codigo} — {c.titulo}
                            </span>
                            <span className="block text-[11px] text-slate-500">
                              Destinação TTD: {c.destinacaoFinal} (
                              {c.observacoesTtd || "Guarda Permanente — RDC-Arq / Archivematica"})
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-purple-700 font-medium flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-purple-600 shrink-0" />
                      Regra TTD Atividade-Fim FCJA: <strong>Guarda Permanente Automática</strong>{" "}
                      (Apto para recolhimento SIP ao Archivematica).
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-bold uppercase tracking-wider text-purple-800">
                      Tipologia Finalística
                    </Label>
                    <Select
                      value={cadTipo}
                      onValueChange={(v) => {
                        setCadTipo(v);
                        setPendentes((prev) =>
                          prev.map((p) => (p.sel ? { ...p, tipo: v } : p))
                        );
                      }}
                    >
                      <SelectTrigger className="[&>span]:truncate bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="max-h-80 w-[min(30rem,95vw)] overflow-y-auto p-2">
                        {TIPOLOGIAS_MEIO.map((t) => (
                          <SelectItem
                            key={t}
                            value={t}
                            className="items-start whitespace-normal py-2.5 px-3"
                          >
                            <span className="block leading-snug">{t}</span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
            </div>

            {/* BARRA DE AÇÃO FINAL DE CAPTURA UNIFICADA */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-slate-50 border border-slate-200 p-4">
              <div className="flex flex-wrap items-center gap-3">
                {selecionados.length > 0 && (
                  <Button
                    variant="outline"
                    onClick={aplicarEmLote}
                    disabled={processandoCaptura}
                    className="bg-white gap-2"
                  >
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Sincronizar nos {selecionados.length} do PC
                  </Button>
                )}
                <span className="text-xs text-slate-600">
                  Os metadados preenchidos acima serão gravados em todos os{" "}
                  <strong>{totalMarcadosUnificados} item(ns) marcado(s)</strong> (digitalizadoras e/ou computador).
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {(pendentes.length > 0 || idsBandejaSel.length > 0) && (
                  <Button
                    variant="ghost"
                    onClick={confirmarLimparFila}
                    disabled={processandoCaptura}
                    className="text-slate-600 hover:text-red-600"
                  >
                    Limpar Seleção
                  </Button>
                )}
                <Button
                  size="lg"
                  variant="brand"
                  onClick={confirmarCapturaUnificada}
                  disabled={processandoCaptura || totalMarcadosUnificados === 0}
                  className="gap-2 shadow-sm"
                >
                  <CloudUpload className="h-4 w-4" />
                  {processandoCaptura
                    ? "Calculando SHA-256 e Indexando…"
                    : agruparComoDocumentoComposto && totalMarcadosUnificados >= 2
                    ? `Capturar 1 Composto (${totalMarcadosUnificados} páginas) no SIGAD`
                    : `Capturar ${totalMarcadosUnificados} no SIGAD`}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TABELA DE GERENCIAMENTO DO ACERVO SIGAD */}
      <div className="pt-4 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
          <div>
            <h3 className="text-xl font-semibold tracking-tight">
              Gerenciamento do Acervo Capturado ({documentosUpload.length})
            </h3>
            <p className="text-sm text-muted-foreground">

            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={buscaAcervo}
                onChange={(e) => setBuscaAcervo(e.target.value)}
                placeholder="Buscar por protocolo, título, classe..."
                className="h-9 bg-white pl-8 pr-7 text-xs"
              />
              {buscaAcervo && (
                <button
                  type="button"
                  onClick={() => setBuscaAcervo("")}
                  className="absolute right-2 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <Button
              variant="outline"
              onClick={() => setModalFiltrosUpload(true)}
              className="gap-2 bg-white"
            >
              <SlidersHorizontal className="h-4 w-4" /> Filtrar Tabela
            </Button>
          </div>
        </div>

        <FilterChips chips={chipsUpload} onLimpar={() => setFiltrosUpload(INICIAL)} />

        <DocumentTable
          docs={documentosUpload}
          usuarioPapel={usuarioPapel}
          onView={onView}
          onDownload={onDownload}
          onDelete={onDelete}
          onDeleteMany={onDeleteMany}
          onEdit={onEdit}
          onVerifyFixity={onVerifyFixity}
        />
      </div>

      {/* Modal de Filtros Avançados da Tabela */}
      <Dialog open={modalFiltrosUpload} onOpenChange={setModalFiltrosUpload}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Filtros da Tabela</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <FiltroPastas
              onFiltroChange={(prefixo: string) =>
                setFiltrosUpload((f) => ({ ...f, prefixoPasta: prefixo }))
              }
            />

            <div className="space-y-2 grid min-w-0">
              <Label>Tipologias</Label>
              <div className="max-h-36 overflow-y-auto rounded-md border border-border bg-slate-50/50 p-3 space-y-3">
                {TIPOLOGIAS_MEIO.map((t) => (
                  <label
                    key={t}
                    className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 hover:text-primary"
                  >
                    <Checkbox
                      checked={filtrosUpload.tipos.includes(t)}
                      onCheckedChange={(checked) => {
                        setFiltrosUpload((f) => ({
                          ...f,
                          tipos: checked
                            ? [...f.tipos, t]
                            : f.tipos.filter((x) => x !== t),
                        }));
                      }}
                    />
                    <span className="truncate">{t}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-2 grid min-w-0">
              <Label>Núcleo de Pesquisa</Label>
              <Select
                value={filtrosUpload.nucleo}
                onValueChange={(v) => setFiltrosUpload((f) => ({ ...f, nucleo: v }))}
              >
                <SelectTrigger className="w-full max-w-full overflow-hidden [&>span]:truncate [&>span]:min-w-0 text-left">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-w-[min(90vw,30rem)]">
                  {NUCLEOS.map((n) => (
                    <SelectItem key={n} value={n}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Ano Inicial</Label>
                <Select
                  value={String(filtrosUpload.anoDe)}
                  onValueChange={(v) =>
                    setFiltrosUpload((f) => ({
                      ...f,
                      anoDe: Number(v),
                      anoAte: Math.max(Number(v), f.anoAte),
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ANOS.map((a) => (
                      <SelectItem key={a} value={String(a)}>
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Ano Final</Label>
                <Select
                  value={String(filtrosUpload.anoAte)}
                  onValueChange={(v) =>
                    setFiltrosUpload((f) => ({
                      ...f,
                      anoAte: Number(v),
                      anoDe: Math.min(Number(v), f.anoDe),
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ANOS.map((a) => (
                      <SelectItem key={a} value={String(a)}>
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <Button className="w-full" onClick={() => setModalFiltrosUpload(false)}>
            Aplicar e Fechar
          </Button>
        </DialogContent>
      </Dialog>

      <ModalCapturaFisicoHibrido
        aberto={modalFisicoHibrido}
        onFechar={() => setModalFisicoHibrido(false)}
        dossiesAbertos={dossiesAbertos}
        onCapturado={(novoDoc) => onDocsUploaded([novoDoc])}
      />

      <ModalConfirmacaoAcaoSigad
        dados={confirmacaoAtiva}
        processando={processandoConfirmacao}
        onFechar={fecharConfirmacao}
        onConfirmar={executarConfirmacao}
      />
    </div>
  );
}

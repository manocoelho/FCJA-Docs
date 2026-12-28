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
  FileText,
  FolderKanban,
  FolderTree,
  GitBranch,
  Hash,
  Layers,
  Lock,
  PencilLine,
  Plus,
  Search,
  Sliders,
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
import { PainelDigitalihWorkflowCq } from "@/components/ged/PainelDigitalihWorkflowCq";
import {
  BarraAutomacaoMetadadosIa,
  type AlvoAnaliseAutomacao,
} from "@/components/ged/BarraAutomacaoMetadadosIa";
import { BandejaDigitalizadoras } from "@/components/ged/BandejaDigitalizadoras";
import {
  ACESSO_FISICO_OPCOES,
  PERFIS_QUADRO2_FALLBACK,
  SISTEMAS_ILUMINACAO_OPCOES,
} from "@/lib/digitalih-workflow-api";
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
  SUPORTES_FISICOS_OPCOES,
  derivarAnoProtocoloSigad,
  obterTipologiasDocumentaisUnificadas,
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
  sugerirNomesLoteSiglaNucleo,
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
  ano: number;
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
  const tipologiasDocumentais = useMemo(
    () => obterTipologiasDocumentaisUnificadas(TIPOLOGIAS_MEIO),
    []
  );
  const [pendentes, setPendentes] = useState<Pendente[]>([]);
  const [cadNucleo, setCadNucleo] = useState<string>(NUCLEOS[1]!);
  const [cadTipoAtividade, setCadTipoAtividade] = useState<string>("Atividade-Meio");
  const [cadCodigo, setCadCodigo] = useState<string>("");
  const [cadDescricao, setCadDescricao] = useState<string>("");
  const [cadSigla, setCadSigla] = useState<string>(SIGLA_POR_NUCLEO[NUCLEOS[1]!] || "");
  const [cadTipo, setCadTipo] = useState<string>(tipologiasDocumentais[0] || "Manuscrito");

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
  const [modoAutoNomearBandeja, setModoAutoNomearBandeja] = useState<
    "NENHUM" | "CODEARQ" | "SIGLA_NUCLEO"
  >("NENHUM");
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
  const [modalDigitalih, setModalDigitalih] = useState(false);
  const [abaCaptura, setAbaCaptura] = useState<"identificacao" | "arranjo" | "acesso" | "digitalih">(
    "identificacao"
  );
  // Campos unificados espelhados com ModalEditarMetadadosDoc (4 Abas)
  const [cadRedator, setCadRedator] = useState("");
  const [cadOriginador, setCadOriginador] = useState("");
  const [cadDestinatario, setCadDestinatario] = useState("");
  const [cadGenero, setCadGenero] = useState("Textual");
  const [cadMeio, setCadMeio] = useState("DIGITAL");
  const [cadNivelDescricao, setCadNivelDescricao] = useState("Item");
  const [cadPrevisaoDesclassificacao, setCadPrevisaoDesclassificacao] = useState("");
  const [cadDireitosAutorais, setCadDireitosAutorais] = useState("Custódia FCJA — Lei nº 9.610/1998");
  const [cadSuporteFisico, setCadSuporteFisico] = useState("");
  const [cadQuantidadeItensFisicos, setCadQuantidadeItensFisicos] = useState("");
  const [cadObservacaoDescritiva, setCadObservacaoDescritiva] = useState("");
  const [cadSetorOrigem, setCadSetorOrigem] = useState("");
  const [cadLocalDigitalizacao, setCadLocalDigitalizacao] = useState(
    "Laboratório Digitalih / GONGD / GEDA — FCJA"
  );
  const [cadPerfilQuadro2, setCadPerfilQuadro2] = useState("TEXTO_IMPRESSO_COR");
  const [cadSistemaIluminacao, setCadSistemaIluminacao] = useState<string>(
    SISTEMAS_ILUMINACAO_OPCOES[0]
  );
  const [cadLocalizacaoFisica, setCadLocalizacaoFisica] = useState("");
  const [cadAcessoFisico, setCadAcessoFisico] = useState("LIVRE_COM_SUPERVISAO");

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
    () => derivarAnoProtocoloSigad(cadDataDocOriginal),
    [cadDataDocOriginal]
  );

  // Quando há itens provenientes das digitalizadoras na bandeja, ativa automaticamente o modo Híbrido (com original físico)
  useEffect(() => {
    if (itensBandejaAtuais.length > 0 && cadMeio === "DIGITAL") {
      setCadMeio("HIBRIDO");
      if (!cadSuporteFisico) {
        setCadSuporteFisico(SUPORTES_FISICOS_OPCOES[0]);
      }
    }
  }, [itensBandejaAtuais.length, cadMeio, cadSuporteFisico]);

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

  const alvoAnaliseIa = useMemo<AlvoAnaliseAutomacao | null>(() => {
    if (selecionados[0]) {
      return {
        tipo: "upload_pc",
        file: selecionados[0].file,
        rotuloArquivo: selecionados[0].nomeCustomizado || selecionados[0].file.name,
      };
    }
    const itemBand = itensBandejaAtuais.find((it) => idsBandejaSel.includes(it.itemId));
    if (itemBand) {
      return {
        tipo: "bandeja_scanner",
        itemId: itemBand.itemId,
        rotuloArquivo: nomesBandeja[itemBand.itemId] || itemBand.nomeArquivo,
      };
    }
    return null;
  }, [selecionados, itensBandejaAtuais, idsBandejaSel, nomesBandeja]);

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

  async function aplicarNomenclaturaSiglaNucleoNaFila() {
    const siglaNuc = SIGLA_POR_NUCLEO[cadNucleo] || "";
    if (!siglaNuc) {
      toast.error("Selecione um Núcleo Produtor com sigla válida para renomear.");
      return;
    }
    const alvosScanner = itensBandejaAtuais.filter((i) => idsBandejaSel.includes(i.itemId));
    const alvosPc = pendentes.filter((p) => p.sel);
    const listaNomes = [
      ...alvosScanner.map((i) => i.nomeArquivo),
      ...alvosPc.map((p) => p.file.name),
    ];
    if (listaNomes.length === 0) {
      toast.error("Marque ao menos um item na fila para renomear pela sigla do núcleo.");
      return;
    }
    setPadronizandoNomes(true);
    try {
      const resp = await sugerirNomesLoteSiglaNucleo(siglaNuc, listaNomes, cadNucleo);
      let cursor = 0;
      const novosNomesScanner = { ...nomesBandeja };
      for (const it of alvosScanner) {
        const sug = resp.sugestoes[cursor]?.padronizadoSiglaNucleo;
        if (sug) novosNomesScanner[it.itemId] = sug;
        cursor += 1;
      }
      setNomesBandeja(novosNomesScanner);

      const mapaPc = new Map<string, string>();
      for (const p of alvosPc) {
        const sug = resp.sugestoes[cursor]?.padronizadoSiglaNucleo;
        if (sug) mapaPc.set(p.id, sug);
        cursor += 1;
      }
      if (mapaPc.size > 0) {
        setPendentes((prev) =>
          prev.map((p) => (mapaPc.has(p.id) ? { ...p, nomeCustomizado: mapaPc.get(p.id)! } : p))
        );
      }
      toast.success(
        `${listaNomes.length} documento(s) renomeado(s) pela Sigla do Núcleo (${resp.siglaBase})!`
      );
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao renomear pela sigla do núcleo.");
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
        ano: anoCapturaSelecionado,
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
      // Se entrou matriz de imagem digitalizada (.tif/.tiff/.jpg/.png), habilita automaticamente suporte físico (Híbrido)
      const temMatrizRaster = aceitos.some((a) =>
        /\.(tif|tiff|jpg|jpeg|png)$/i.test(a.file.name)
      );
      if (temMatrizRaster && cadMeio === "DIGITAL") {
        setCadMeio("HIBRIDO");
        if (!cadSuporteFisico) setCadSuporteFisico(SUPORTES_FISICOS_OPCOES[0]);
      }
      // Auto-detecção instantânea de prefixo CODEARQ no nome do arquivo (Opção 2 — Zero Clique)
      const primeiroNome = aceitos[0]!.file.name.toUpperCase().replace(/\.[^.]+$/, "");
      if (primeiroNome.startsWith("BR_PB_FCJA") && nosArranjo.length > 0) {
        const matchCodearq = [...nosArranjo]
          .filter(
            (n) =>
              primeiroNome === n.codearqCompleto.toUpperCase() ||
              primeiroNome.startsWith(n.codearqCompleto.toUpperCase() + "_")
          )
          .sort((a, b) => b.codearqCompleto.length - a.codearqCompleto.length)[0];
        if (matchCodearq) {
          setModoClassificacao("ARRANJO_FCJA");
          setFiltroUnidadeArranjo(matchCodearq.unidadeInformacao);
          setArranjoNoIdSel(matchCodearq.id);
          setCadTipoAtividade("Atividade-Fim");
          setCadCodigo(matchCodearq.codearqCompleto);
          setCadDescricao(matchCodearq.caminhoHierarquico);
          setCadSigla(matchCodearq.codearqCompleto);
          for (const item of aceitos) {
            item.tipoAtividade = "Atividade-Fim";
            item.codigo = matchCodearq.codearqCompleto;
            item.descricao = matchCodearq.caminhoHierarquico;
            item.sigla = matchCodearq.codearqCompleto;
          }
          toast.info(`Classificação CODEARQ reconhecida automaticamente: ${matchCodearq.codearqCompleto}`);
        }
      }

      setPendentes((prev) => [...prev, ...aceitos]);
      toast.success(`${aceitos.length} arquivo(s) adicionado(s) à fila de captura`, {
        description: "Revise os metadados abaixo ou clique em 'Sugerir Metadados' e confirme em Capturar no SIGAD.",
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
              ano: anoCapturaSelecionado,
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
          nivelDescricao: cadNivelDescricao,
          dataDocumentoOriginal: cadDataDocOriginal.trim() || String(anoCapturaSelecionado),
          pontosAcesso: cadPontosAcesso.trim() || "000",
          estadoConservacao: cadEstadoConservacao,
          higienizadoDesmetalizado: cadHigienizado,
          padronizarNomesCodearq: modoAutoNomearBandeja === "CODEARQ",
          padronizarPelaSiglaNucleo: modoAutoNomearBandeja === "SIGLA_NUCLEO",
          siglaNucleoPadronizacao: SIGLA_POR_NUCLEO[cadNucleo] || "",
          redator: cadRedator.trim(),
          originador: cadOriginador.trim(),
          destinatario: cadDestinatario.trim(),
          genero: cadGenero,
          meio: cadMeio,
          previsaoDesclassificacao: cadNivelAcesso !== "OSTENSIVO" ? cadPrevisaoDesclassificacao.trim() : "",
          direitosAutorais: cadDireitosAutorais.trim(),
          localDigitalizacao: cadLocalDigitalizacao.trim(),
          setorOrigem: cadSetorOrigem.trim(),
          localizacaoFisica: cadMeio !== "DIGITAL" ? cadLocalizacaoFisica.trim() : "",
          suporteFisico: cadMeio !== "DIGITAL" ? cadSuporteFisico.trim() : "",
          quantidadeItensFisicos: cadMeio !== "DIGITAL" ? cadQuantidadeItensFisicos.trim() : "",
          acessoFisicoPermitido: cadAcessoFisico,
          observacaoDescritiva: cadObservacaoDescritiva.trim(),
          perfilQuadro2: cadPerfilQuadro2,
          sistemaIluminacao: cadSistemaIluminacao,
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
          const ano = derivarAnoProtocoloSigad(cadDataDocOriginal, principal.ano);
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
          formData.append("redator", cadRedator.trim());
          formData.append("originador", cadOriginador.trim());
          formData.append("destinatario", cadDestinatario.trim());
          formData.append("genero", cadGenero);
          formData.append("meio", cadMeio);
          formData.append("nivel_descricao", cadNivelDescricao);
          formData.append(
            "previsao_desclassificacao",
            principal.nivelAcesso !== "OSTENSIVO" ? cadPrevisaoDesclassificacao.trim() : ""
          );
          formData.append("direitos_autorais", cadDireitosAutorais.trim());
          formData.append("local_digitalizacao", cadLocalDigitalizacao.trim());
          formData.append("setor_origem", cadSetorOrigem.trim());
          formData.append("perfil_quadro2", cadPerfilQuadro2);
          formData.append("sistema_iluminacao", cadSistemaIluminacao);
          formData.append(
            "localizacao_fisica",
            cadMeio !== "DIGITAL" ? cadLocalizacaoFisica.trim() : ""
          );
          formData.append(
            "suporte_fisico",
            cadMeio !== "DIGITAL" ? cadSuporteFisico.trim() : ""
          );
          formData.append(
            "quantidade_itens_fisicos",
            cadMeio !== "DIGITAL" ? cadQuantidadeItensFisicos.trim() : ""
          );
          formData.append("acesso_fisico_permitido", cadAcessoFisico);
          formData.append("observacao_descritiva", cadObservacaoDescritiva.trim());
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
            const ano = derivarAnoProtocoloSigad(cadDataDocOriginal, p.ano);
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
            formData.append("redator", cadRedator.trim());
            formData.append("originador", cadOriginador.trim());
            formData.append("destinatario", cadDestinatario.trim());
            formData.append("genero", cadGenero);
            formData.append("meio", cadMeio);
            formData.append("nivel_descricao", cadNivelDescricao);
            formData.append(
              "previsao_desclassificacao",
              p.nivelAcesso !== "OSTENSIVO" ? cadPrevisaoDesclassificacao.trim() : ""
            );
            formData.append("direitos_autorais", cadDireitosAutorais.trim());
            formData.append("local_digitalizacao", cadLocalDigitalizacao.trim());
            formData.append("setor_origem", cadSetorOrigem.trim());
            formData.append("perfil_quadro2", cadPerfilQuadro2);
            formData.append("sistema_iluminacao", cadSistemaIluminacao);
            formData.append(
              "localizacao_fisica",
              cadMeio !== "DIGITAL" ? cadLocalizacaoFisica.trim() : ""
            );
            formData.append(
              "suporte_fisico",
              cadMeio !== "DIGITAL" ? cadSuporteFisico.trim() : ""
            );
            formData.append(
              "quantidade_itens_fisicos",
              cadMeio !== "DIGITAL" ? cadQuantidadeItensFisicos.trim() : ""
            );
            formData.append("acesso_fisico_permitido", cadAcessoFisico);
            formData.append("observacao_descritiva", cadObservacaoDescritiva.trim());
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
          <Button
            variant="outline"
            onClick={() => setModalDigitalih(true)}
            className="gap-1.5 border-indigo-300 bg-indigo-50/80 text-indigo-900 hover:bg-indigo-100 text-xs font-semibold"
            title="Ordens de Digitalização (Quadro 1 / Figura 1) e Central de Controle de Qualidade em Lote/Amostragem (Quadro 5)"
          >
            <GitBranch className="h-4 w-4 text-indigo-700" />
            Fluxo Digitalih &amp; CQ (Quadros 1–5)
          </Button>
          <a
            href={urlExportarPlanilhaApendice1Cq()}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50/80 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors"
            title="Baixar Planilha Oficial de Controle de Qualidade (Apêndice 1 + Quadro 3 das Diretrizes FCJA)"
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
          const anoItem = p.sel ? anoCapturaSelecionado : p.ano;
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
                    Preenchimento único aplicado ao(s){" "}
                    <strong>{totalMarcadosUnificados} item(ns) marcado(s) acima</strong>
                  </p>
                </div>
              </div>

              <span className="rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-semibold text-blue-800">
                {totalMarcadosUnificados} de {totalFilaUnificada} marcado(s) para captura
              </span>
            </div>

            {/* BARRA DE AUTOMAÇÃO HÍBRIDA (HERANÇA ARRANJO/DIGITALIH + OCR/LGPD + OLLAMA LOCAL COM REVISÃO HUMANA) */}
            <BarraAutomacaoMetadadosIa
              alvo={alvoAnaliseIa}
              arranjoNoIdAtual={modoClassificacao === "ARRANJO_FCJA" ? arranjoNoIdSel : ""}
              onAplicarSugestoes={(s) => {
                // Aba 1
                if (s.dataDocumentoOriginal) {
                  setCadDataDocOriginal(s.dataDocumentoOriginal);
                  const novoAno = derivarAnoProtocoloSigad(s.dataDocumentoOriginal);
                  setPendentes((prev) => prev.map((p) => (p.sel ? { ...p, ano: novoAno } : p)));
                } else if (s.anoProducao && s.anoProducao > 1800) {
                  const dataStr = String(s.anoProducao);
                  setCadDataDocOriginal(dataStr);
                  const novoAno = derivarAnoProtocoloSigad(dataStr);
                  setPendentes((prev) => prev.map((p) => (p.sel ? { ...p, ano: novoAno } : p)));
                }
                if (s.tipologia) {
                  setCadTipo(s.tipologia);
                  setPendentes((prev) => prev.map((p) => (p.sel ? { ...p, tipo: s.tipologia! } : p)));
                }
                if (s.genero) setCadGenero(s.genero);
                if (s.autor) {
                  setCadAutor(s.autor);
                  setPendentes((prev) => prev.map((p) => (p.sel ? { ...p, autor: s.autor! } : p)));
                }
                if (s.redator) setCadRedator(s.redator);
                if (s.originador) setCadOriginador(s.originador);
                if (s.destinatario) setCadDestinatario(s.destinatario);
                if (s.descricao) {
                  setCadDescricaoContextual(s.descricao);
                  setPendentes((prev) =>
                    prev.map((p) => (p.sel ? { ...p, descricaoContextual: s.descricao! } : p))
                  );
                }

                // Aba 2
                if (s.nucleo) {
                  const novaSiglaNuc =
                    modoClassificacao === "ARRANJO_FCJA" && noArranjoAtual
                      ? noArranjoAtual.codearqCompleto
                      : s.sigla || SIGLA_POR_NUCLEO[s.nucleo] || cadSigla;
                  setCadNucleo(s.nucleo);
                  setCadSigla(novaSiglaNuc);
                  setPendentes((prev) =>
                    prev.map((p) => (p.sel ? { ...p, nucleo: s.nucleo!, sigla: novaSiglaNuc } : p))
                  );
                }
                if (s.nivelDescricao) setCadNivelDescricao(s.nivelDescricao);
                if (s.dossieId) {
                  setCadDossieId(s.dossieId);
                  setPendentes((prev) => prev.map((p) => (p.sel ? { ...p, dossieId: s.dossieId! } : p)));
                }
                if (s.arranjoNoId) {
                  const noObj = nosArranjo.find((n) => n.id === s.arranjoNoId);
                  if (noObj) {
                    setModoClassificacao("ARRANJO_FCJA");
                    setFiltroUnidadeArranjo(noObj.unidadeInformacao);
                    setArranjoNoIdSel(noObj.id);
                    setCadTipoAtividade("Atividade-Fim");
                    setCadCodigo(noObj.codearqCompleto);
                    setCadDescricao(noObj.caminhoHierarquico);
                    setCadSigla(noObj.codearqCompleto);
                    setPendentes((prev) =>
                      prev.map((p) =>
                        p.sel
                          ? {
                              ...p,
                              tipoAtividade: "Atividade-Fim",
                              codigo: noObj.codearqCompleto,
                              descricao: noObj.caminhoHierarquico,
                              sigla: noObj.codearqCompleto,
                            }
                          : p
                      )
                    );
                  }
                } else if (s.codigoClassificacaoPcd) {
                  const tpAtiv = s.tipoAtividade || "Atividade-Fim";
                  const novaSiglaPcd = SIGLA_POR_NUCLEO[s.nucleo || cadNucleo] || cadSigla;
                  setCadTipoAtividade(tpAtiv);
                  setModoClassificacao(tpAtiv === "Atividade-Meio" ? "PCD_MEIO" : "PCD_FIM");
                  setCadCodigo(s.codigoClassificacaoPcd);
                  setCadDescricao(s.descricaoCodigoPcd || "");
                  setCadSigla(novaSiglaPcd);
                  setPendentes((prev) =>
                    prev.map((p) =>
                      p.sel
                        ? {
                            ...p,
                            tipoAtividade: tpAtiv,
                            codigo: s.codigoClassificacaoPcd!,
                            descricao: s.descricaoCodigoPcd || "",
                            sigla: novaSiglaPcd,
                          }
                        : p
                    )
                  );
                }

                // Aba 3
                if (s.statusDocumento) {
                  setCadStatusDoc(s.statusDocumento);
                  setPendentes((prev) =>
                    prev.map((p) => (p.sel ? { ...p, statusDocumento: s.statusDocumento! } : p))
                  );
                }
                if (s.meio) {
                  setCadMeio(s.meio);
                } else if (s.localizacaoFisica || s.suporteFisico) {
                  setCadMeio("HIBRIDO");
                }
                if (s.pontosAcesso) setCadPontosAcesso(s.pontosAcesso);
                if (s.nivelAcesso) {
                  setCadNivelAcesso(s.nivelAcesso);
                  setPendentes((prev) =>
                    prev.map((p) => (p.sel ? { ...p, nivelAcesso: s.nivelAcesso! } : p))
                  );
                }
                if (s.hipoteseLegal) {
                  setCadHipoteseLegal(s.hipoteseLegal);
                  setPendentes((prev) =>
                    prev.map((p) => (p.sel ? { ...p, hipoteseLegal: s.hipoteseLegal! } : p))
                  );
                }
                if (s.previsaoDesclassificacao) setCadPrevisaoDesclassificacao(s.previsaoDesclassificacao);
                if (s.localizacaoFisica) setCadLocalizacaoFisica(s.localizacaoFisica);
                if (s.suporteFisico) setCadSuporteFisico(s.suporteFisico);
                if (s.quantidadeItensFisicos) setCadQuantidadeItensFisicos(s.quantidadeItensFisicos);
                if (s.observacaoDescritiva) setCadObservacaoDescritiva(s.observacaoDescritiva);

                // Aba 4
                if (s.estadoConservacao) setCadEstadoConservacao(s.estadoConservacao);
                if (s.perfilQuadro2) setCadPerfilQuadro2(s.perfilQuadro2);
                if (s.setorOrigem) setCadSetorOrigem(s.setorOrigem);
                if (s.sistemaIluminacao) setCadSistemaIluminacao(s.sistemaIluminacao);
                if (typeof s.higienizadoDesmetalizado === "boolean") {
                  setCadHigienizado(s.higienizadoDesmetalizado);
                }
              }}
            />

            {/* NAVEGAÇÃO EM 4 ABAS ESPELHADAS COM A EDIÇÃO DE METADADOS (SEM CAMPOS REPETIDOS) */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={abaCaptura === "identificacao" ? "default" : "outline"}
                  onClick={() => setAbaCaptura("identificacao")}
                  className="gap-1.5 text-xs"
                >
                  <FileText className="h-3.5 w-3.5" />
                  1. Identificação &amp; Contexto
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={abaCaptura === "arranjo" ? "default" : "outline"}
                  onClick={() => setAbaCaptura("arranjo")}
                  className="gap-1.5 text-xs"
                >
                  <FolderTree className="h-3.5 w-3.5" />
                  2. Arranjo, PCD &amp; Dossiê
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={abaCaptura === "acesso" ? "default" : "outline"}
                  onClick={() => setAbaCaptura("acesso")}
                  className="gap-1.5 text-xs"
                >
                  <Lock className="h-3.5 w-3.5" />
                  3. Acesso (LAI/LGPD) &amp; Suporte
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={abaCaptura === "digitalih" ? "default" : "outline"}
                  onClick={() => setAbaCaptura("digitalih")}
                  className="gap-1.5 text-xs"
                >
                  <Sliders className="h-3.5 w-3.5" />
                  4. Digitalih &amp; Técnico (Q1–Q3)
                </Button>
              </div>
            </div>

            {/* ABA 1: IDENTIFICAÇÃO & CONTEXTO (e-ARQ / NOBRADE) */}
            {abaCaptura === "identificacao" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                  <div className="space-y-1.5 md:col-span-4">
                    <div className="flex items-center justify-between gap-2">
                      <Label>Data(s) / Ano de Produção (Quadro 4)</Label>
                      <span className="text-[10px] font-mono text-slate-500">
                        NUP: {anoCapturaSelecionado}
                      </span>
                    </div>
                    <Input
                      value={cadDataDocOriginal}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCadDataDocOriginal(val);
                        const novoAno = derivarAnoProtocoloSigad(val);
                        setPendentes((prev) =>
                          prev.map((p) => (p.sel ? { ...p, ano: novoAno } : p))
                        );
                      }}
                      placeholder={`Ex: ${anoCapturaSelecionado}, 15/03/2025, 1930, [1900?], 1921-1926`}
                      className="bg-white text-xs"
                    />
                  </div>

                  <div className="space-y-1.5 md:col-span-4">
                    <Label>Tipologia Documental</Label>
                    <Select
                      value={cadTipo}
                      onValueChange={(v) => {
                        setCadTipo(v);
                        setPendentes((prev) =>
                          prev.map((p) => (p.sel ? { ...p, tipo: v } : p))
                        );
                      }}
                    >
                      <SelectTrigger className="bg-white [&>span]:truncate">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="max-h-72">
                        {tipologiasDocumentais.map((t) => (
                          <SelectItem key={t} value={t}>
                            {t}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 md:col-span-4">
                    <Label>Gênero Documental (Quadro 4 / NOBRADE)</Label>
                    <Select value={cadGenero} onValueChange={setCadGenero}>
                      <SelectTrigger className="bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[
                          "Textual",
                          "Iconográfico",
                          "Sonoro",
                          "Audiovisual",
                          "Cartográfico",
                          "Informático",
                          "Textual / Tabular",
                        ].map((g) => (
                          <SelectItem key={g} value={g}>
                            {g}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 md:col-span-3">
                    <Label>Autor / Produtor Arquivístico</Label>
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
                    <Label>Redator / Responsável Intelectual</Label>
                    <Input
                      value={cadRedator}
                      onChange={(e) => setCadRedator(e.target.value)}
                      placeholder="Opcional (e-ARQ 1.5)"
                      className="bg-white"
                    />
                  </div>

                  <div className="space-y-1.5 md:col-span-3">
                    <Label>Originador</Label>
                    <Input
                      value={cadOriginador}
                      onChange={(e) => setCadOriginador(e.target.value)}
                      placeholder="Opcional (e-ARQ 1.6)"
                      className="bg-white"
                    />
                  </div>

                  <div className="space-y-1.5 md:col-span-3">
                    <Label>Destinatário</Label>
                    <Input
                      value={cadDestinatario}
                      onChange={(e) => setCadDestinatario(e.target.value)}
                      placeholder="Opcional (e-ARQ 1.7)"
                      className="bg-white"
                    />
                  </div>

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
                      placeholder="Registre o resumo intelectual e contexto histórico do documento (pessoas identificadas, local, evento ou assunto principal)..."
                      className="bg-white resize-y text-sm"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ABA 3: ACESSO (LAI/LGPD) & SUPORTE FÍSICO (QUADRO 4) */}
            {abaCaptura === "acesso" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                  <div className="space-y-1.5 md:col-span-4">
                    <Label>Status Diplomático do Documento</Label>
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

                  <div className="space-y-1.5 md:col-span-4">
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

                  <div className="space-y-1.5 md:col-span-4">
                    <Label>Meio / Natureza do Suporte</Label>
                    <Select
                      value={cadMeio === "HIBRIDO" ? "HIBRIDO" : "DIGITAL"}
                      onValueChange={(v) => {
                        setCadMeio(v);
                        if (v === "HIBRIDO" && !cadSuporteFisico) {
                          setCadSuporteFisico(SUPORTES_FISICOS_OPCOES[0]);
                        }
                      }}
                    >
                      <SelectTrigger className="bg-white [&>span]:truncate">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="DIGITAL">
                          Nato-Digital (Somente digital, sem original físico)
                        </SelectItem>
                        <SelectItem value="HIBRIDO">
                          Digitalizado / Híbrido (Possui original físico no acervo)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {cadNivelAcesso !== "OSTENSIVO" && (
                    <div className="md:col-span-12 grid grid-cols-1 gap-3 md:grid-cols-12 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
                      <div className="space-y-1.5 md:col-span-8">
                        <Label className="text-amber-900 font-semibold">
                          Hipótese Legal de Restrição (Obrigatória para <code>rights.csv</code> — LAI / LGPD)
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
                      <div className="space-y-1.5 md:col-span-4">
                        <Label className="text-amber-900 font-semibold">
                          Previsão de Desclassificação (e-ARQ 1.31)
                        </Label>
                        <Input
                          value={cadPrevisaoDesclassificacao}
                          onChange={(e) => setCadPrevisaoDesclassificacao(e.target.value)}
                          placeholder="Ex: 2046 ou Evento"
                          className="bg-white border-amber-300"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5 md:col-span-7">
                    <div className="flex items-center justify-between gap-2">
                      <Label>Pontos de Acesso / Palavras-chave (3 a 5 termos — Quadro 4)</Label>
                      {(() => {
                        const qtd = cadPontosAcesso
                          .split(/[;,]/)
                          .map((s) => s.trim())
                          .filter(Boolean).length;
                        if (qtd === 0) return null;
                        return (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              qtd >= 3 && qtd <= 5
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-900"
                            }`}
                          >
                            {qtd} termo(s) {qtd >= 3 && qtd <= 5 ? "✓" : "(ideal: 3 a 5)"}
                          </span>
                        );
                      })()}
                    </div>
                    <Input
                      value={cadPontosAcesso}
                      onChange={(e) => setCadPontosAcesso(e.target.value)}
                      placeholder="Ex: Revolução de 1930; João Pessoa; Correspondência política"
                      className="bg-white text-xs"
                    />
                  </div>

                  <div className="space-y-1.5 md:col-span-5">
                    <Label>Direitos Autorais (Lei nº 9.610/1998)</Label>
                    <Input
                      value={cadDireitosAutorais}
                      onChange={(e) => setCadDireitosAutorais(e.target.value)}
                      className="bg-white text-xs"
                    />
                  </div>

                  {cadMeio !== "DIGITAL" && (
                    <div className="md:col-span-12 grid grid-cols-1 gap-3 md:grid-cols-12 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                      <div className="space-y-1.5 md:col-span-4">
                        <Label>Suporte do Original Físico</Label>
                        <Select
                          value={cadSuporteFisico || SUPORTES_FISICOS_OPCOES[0]}
                          onValueChange={setCadSuporteFisico}
                        >
                          <SelectTrigger className="bg-white text-xs [&>span]:truncate">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {SUPORTES_FISICOS_OPCOES.map((sup) => (
                              <SelectItem key={sup} value={sup}>
                                {sup}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5 md:col-span-3">
                        <Label>Qtd. / Extensão Física</Label>
                        <Input
                          value={cadQuantidadeItensFisicos}
                          onChange={(e) => setCadQuantidadeItensFisicos(e.target.value)}
                          placeholder="Ex: 12 fls., 1 caderno"
                          className="bg-white text-xs"
                        />
                      </div>

                      <div className="space-y-1.5 md:col-span-5">
                        <Label>Possibilidade de Acesso Físico (Quadro 4)</Label>
                        <Select value={cadAcessoFisico} onValueChange={setCadAcessoFisico}>
                          <SelectTrigger className="bg-white text-xs [&>span]:truncate">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {ACESSO_FISICO_OPCOES.map((op) => (
                              <SelectItem key={op.valor} value={op.valor}>
                                {op.rotulo}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5 md:col-span-12">
                        <Label>
                          Localização Física do Original (Sala, Estante, Prateleira, Caixa, Capilha — Quadro 4)
                        </Label>
                        <Input
                          value={cadLocalizacaoFisica}
                          onChange={(e) => setCadLocalizacaoFisica(e.target.value)}
                          placeholder="Ex: Sala 02, Estante B, Prateleira 3, Caixa 14, Capilha 05"
                          className="bg-white text-xs"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5 md:col-span-12">
                    <Label>
                      Notas Técnicas / Observações de Acesso ou Suporte (Quadro 4 — anexos, rasgos, ressalvas)
                    </Label>
                    <Textarea
                      rows={2}
                      value={cadObservacaoDescritiva}
                      onChange={(e) => setCadObservacaoDescritiva(e.target.value)}
                      placeholder="Observações complementares sobre particularidades físicas, anexos ou restrições específicas..."
                      className="bg-white text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ABA 4: DIGITALIH & METADADOS TÉCNICOS (QUADROS 1–3) */}
            {abaCaptura === "digitalih" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                  <div className="space-y-1.5 md:col-span-5">
                    <Label>Estado de Conservação (Quadro 1 / Quadro 4)</Label>
                    <Select value={cadEstadoConservacao} onValueChange={setCadEstadoConservacao}>
                      <SelectTrigger className="bg-white text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Bom">Conservação: Bom</SelectItem>
                        <SelectItem value="Regular (Com manchas/dobras)">Regular (Manchas/Dobras)</SelectItem>
                        <SelectItem value="Frágil (Suporte delicado)">Frágil (Manuseio restrito)</SelectItem>
                        <SelectItem value="Em Restauração">Em Restauração</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 md:col-span-7">
                    <Label>Preparo Físico (Quadro 1)</Label>
                    <label
                      className="flex h-9 cursor-pointer items-center gap-2 rounded-md border bg-slate-50 px-3 text-xs font-medium text-slate-800"
                      title="Quadro 1 Diretrizes FCJA: documento higienizado e desmetalizado antes da digitalização"
                    >
                      <Checkbox
                        checked={cadHigienizado}
                        onCheckedChange={(v) => setCadHigienizado(v === true)}
                      />
                      Documento higienizado e desmetalizado antes da digitalização
                    </label>
                  </div>

                  <div className="space-y-1.5 md:col-span-12">
                    <Label>Perfil de Matriz Digital (Quadro 2 — 11 Padrões FCJA)</Label>
                    <Select value={cadPerfilQuadro2} onValueChange={setCadPerfilQuadro2}>
                      <SelectTrigger className="bg-white text-xs [&>span]:truncate">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="max-h-72">
                        {PERFIS_QUADRO2_FALLBACK.map((p) => (
                          <SelectItem key={p.codigo} value={p.codigo}>
                            {p.rotulo} — {p.resumo}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 md:col-span-6">
                    <Label>Sistema de Iluminação (Quadro 3)</Label>
                    <Select value={cadSistemaIluminacao} onValueChange={setCadSistemaIluminacao}>
                      <SelectTrigger className="bg-white text-xs [&>span]:truncate">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SISTEMAS_ILUMINACAO_OPCOES.map((ilum) => (
                          <SelectItem key={ilum} value={ilum}>
                            {ilum}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 md:col-span-6">
                    <Label>Setor de Origem (Quadro 1)</Label>
                    <Input
                      value={cadSetorOrigem}
                      onChange={(e) => setCadSetorOrigem(e.target.value)}
                      placeholder="Ex: Arquivo Geral / Hemeroteca / Museu"
                      className="bg-white text-xs"
                    />
                  </div>

                  <div className="space-y-1.5 md:col-span-12">
                    <Label>Local da Digitalização (Quadro 4)</Label>
                    <Input
                      value={cadLocalDigitalizacao}
                      onChange={(e) => setCadLocalDigitalizacao(e.target.value)}
                      className="bg-white text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ABA 2: ARRANJO CODEARQ, PCD & DOSSIÊ (SEM REPETIÇÃO DE TIPOLOGIA OU SIGLA MANUAL) */}
            {abaCaptura === "arranjo" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                  <div className="space-y-1.5 md:col-span-6 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label>Núcleo Produtor / Pesquisa</Label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {SIGLA_POR_NUCLEO[cadNucleo] && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                            {SIGLA_POR_NUCLEO[cadNucleo]}
                          </span>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={
                            padronizandoNomes ||
                            totalMarcadosUnificados === 0 ||
                            !SIGLA_POR_NUCLEO[cadNucleo]
                          }
                          onClick={aplicarNomenclaturaSiglaNucleoNaFila}
                          className="h-6 gap-1 border-blue-300 bg-blue-50 px-2 text-[11px] font-semibold text-blue-900 hover:bg-blue-100"
                          title={`Renomear os itens marcados usando a sigla do núcleo (${
                            SIGLA_POR_NUCLEO[cadNucleo] || "BR_PB_FCJA"
                          }_0001)`}
                        >
                          <Wand2 className="h-3 w-3 text-blue-700" />
                          Renomear pela Sigla do Núcleo
                        </Button>
                      </div>
                    </div>
                    <Select
                      value={cadNucleo}
                      onValueChange={(v) => {
                        setCadNucleo(v);
                        const novaSigla =
                          modoClassificacao === "ARRANJO_FCJA" && noArranjoAtual
                            ? noArranjoAtual.codearqCompleto
                            : SIGLA_POR_NUCLEO[v] || "";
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

                  <div className="space-y-1.5 md:col-span-2">
                    <Label>Nível de Descrição (Q4)</Label>
                    <Select value={cadNivelDescricao} onValueChange={setCadNivelDescricao}>
                      <SelectTrigger className="bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {["Item", "Dossiê", "Subsérie", "Série", "Subgrupo", "Grupo", "Fundo"].map(
                          (nv) => (
                            <SelectItem key={nv} value={nv}>
                              {nv}
                            </SelectItem>
                          )
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 md:col-span-4 min-w-0">
                    <Label className="flex items-center gap-1.5">
                      <FolderKanban className="h-3.5 w-3.5 text-purple-600" />
                      Dossiê / Processo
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
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-4">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                      <Layers className="h-3.5 w-3.5 text-blue-600" />
                      Plano de Classificação Documental / Quadro de Arranjo FCJA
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
                          setPendentes((prev) =>
                            prev.map((p) =>
                              p.sel
                                ? {
                                    ...p,
                                    tipoAtividade: "Atividade-Fim",
                                    codigo: noArranjoAtual.codearqCompleto,
                                    descricao: noArranjoAtual.caminhoHierarquico,
                                    sigla: noArranjoAtual.codearqCompleto,
                                  }
                                : p
                            )
                          );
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
                        const sigNuc = SIGLA_POR_NUCLEO[cadNucleo] || "BR_PB_FCJA";
                        setCadSigla(sigNuc);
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
                        const sigNuc = SIGLA_POR_NUCLEO[cadNucleo] || "BR_PB_FCJA";
                        setCadSigla(sigNuc);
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
                      <div className="space-y-1.5 md:col-span-4">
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
                              setPendentes((prev) =>
                                prev.map((p) =>
                                  p.sel
                                    ? {
                                        ...p,
                                        tipoAtividade: "Atividade-Fim",
                                        codigo: candidato.codearqCompleto,
                                        descricao: candidato.caminhoHierarquico,
                                        sigla: candidato.codearqCompleto,
                                      }
                                    : p
                                )
                              );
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

                      <div className="space-y-1.5 md:col-span-8">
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
                    </div>

                    {/* Barra de Nomenclatura Padronizada (CODEARQ do Arranjo ou Sigla do Núcleo — Apêndice 1, pág. 36) */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-xs">
                      <div className="space-y-0.5">
                        <p className="font-semibold text-slate-900">
                          CODEARQ Selecionado:{" "}
                          <code className="text-indigo-700 font-bold">
                            {noArranjoAtual?.codearqCompleto || "BR_PB_FCJA"}
                          </code>
                          {SIGLA_POR_NUCLEO[cadNucleo] && (
                            <span className="ml-2 text-slate-500 font-normal">
                              · Sigla do Núcleo:{" "}
                              <code className="text-blue-700 font-semibold">
                                {SIGLA_POR_NUCLEO[cadNucleo]}
                              </code>
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Apêndice 1 FCJA: sem espaços, acentos ou cedilha, separado por{" "}
                          <code>_</code> e com zeros à esquerda (<code>_0001</code>).
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label="Modo de auto-nomeação da bandeja"
                          value={modoAutoNomearBandeja}
                          onChange={(e) =>
                            setModoAutoNomearBandeja(
                              e.target.value as "NENHUM" | "CODEARQ" | "SIGLA_NUCLEO"
                            )
                          }
                          className="h-8 rounded-md border border-slate-300 bg-slate-50 px-2 text-xs font-medium text-slate-700 outline-none hover:bg-slate-100"
                          title="Define como os itens da bandeja das digitalizadoras serão auto-nomeados ao capturar"
                        >
                          <option value="NENHUM">Auto-nomear bandeja: Desativado</option>
                          <option value="CODEARQ">Auto-nomear bandeja: Pelo CODEARQ</option>
                          <option value="SIGLA_NUCLEO">Auto-nomear bandeja: Pela Sigla do Núcleo</option>
                        </select>

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={
                            padronizandoNomes ||
                            totalMarcadosUnificados === 0 ||
                            !SIGLA_POR_NUCLEO[cadNucleo]
                          }
                          onClick={aplicarNomenclaturaSiglaNucleoNaFila}
                          className="h-8 gap-1.5 border-blue-300 bg-blue-50 text-blue-900 hover:bg-blue-100 text-xs"
                        >
                          <Wand2 className="h-3.5 w-3.5 text-blue-700" />
                          {padronizandoNomes ? "Renomeando..." : "Padronizar pela Sigla do Núcleo"}
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={padronizandoNomes || totalMarcadosUnificados === 0}
                          onClick={aplicarNomenclaturaCodearqNaFila}
                          className="h-8 gap-1.5 border-indigo-300 bg-indigo-50 text-indigo-900 hover:bg-indigo-100 text-xs"
                        >
                          <Wand2 className="h-3.5 w-3.5 text-indigo-700" />
                          {padronizandoNomes ? "Padronizando..." : "Padronizar pelo CODEARQ"}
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
                  />
                ) : (
                  <div className="w-full p-5 bg-gradient-to-b from-purple-50/60 to-slate-50/60 rounded-2xl border border-purple-200 shadow-xs space-y-2">
                    <Label className="text-xs font-bold uppercase tracking-wider text-purple-800">
                      Classe de Atividade-Fim da FCJA (PCD / TTD — Guarda Permanente)
                    </Label>
                    <Select
                      value={cadCodigo || classesFim[0]?.codigo || "FIM.100.01.001"}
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
                      <SelectContent className="max-h-80 w-[min(46rem,95vw)] overflow-y-auto p-2">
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
                )}
              </div>
            )}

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

      <PainelDigitalihWorkflowCq
        aberto={modalDigitalih}
        onFechar={() => setModalDigitalih(false)}
        acervo={acervo}
        podeEditar={usuarioPapel !== "pesquisador"}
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

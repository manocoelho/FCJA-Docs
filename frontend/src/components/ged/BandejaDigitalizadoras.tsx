import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import {
  Archive,
  Camera,
  CloudUpload,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  Laptop,
  PencilLine,
  Plus,
  RefreshCw,
  Ruler,
  ScanLine,
  Server,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { formatarTamanho } from "@/lib/formatters";
import {
  buscarBandejaDigitalizadoras,
  descartarItemBandeja,
  diagnosticarScannersRede,
  simularAmostraScanner,
  urlMiniaturaItemBandeja,
  type DiagnosticoScannersRede,
  type ItemBandejaScanner,
  type RespostaBandejaScanners,
} from "@/lib/digitalizacao-api";

export interface ItemLocalFilaUnificada {
  id: string;
  file: File;
  sel: boolean;
  nomeCustomizado: string;
  tipoAtividade: string;
  codigo: string;
  tipo: string;
  ano: number;
  nucleo: string;
  statusDocumento: string;
  nivelAcesso: string;
  codigoDossie?: string | undefined;
  progresso: number;
  status: "aguardando" | "enviando" | "concluido";
}

interface BandejaDigitalizadorasProps {
  itensLocais: ItemLocalFilaUnificada[];
  onAbrirSeletorArquivosPc: () => void;
  onReceberArquivosDrop: (arquivos: FileList | null) => void;
  onAlternarItemLocal: (id: string) => void;
  onRenomearItemLocal: (id: string, novoNome: string) => void;
  onRemoverItemLocal: (id: string) => void;
  onSelecionarTodosUnificado: (marcar: boolean) => void;
  idsSelecionados: string[];
  onIdsSelecionadosChange: (ids: string[]) => void;
  nomesCustomizados: Record<string, string>;
  onNomeCustomizadoChange: (itemId: string, novoNome: string) => void;
  agruparComposto: boolean;
  onAgruparCompostoChange: (v: boolean) => void;
  onItensCarregados?: (itens: ItemBandejaScanner[]) => void;
  processandoCaptura: boolean;
  recarregarSignal?: number;
}

export function BandejaDigitalizadoras({
  itensLocais,
  onAbrirSeletorArquivosPc,
  onReceberArquivosDrop,
  onAlternarItemLocal,
  onRenomearItemLocal,
  onRemoverItemLocal,
  onSelecionarTodosUnificado,
  idsSelecionados,
  onIdsSelecionadosChange,
  nomesCustomizados,
  onNomeCustomizadoChange,
  agruparComposto,
  onAgruparCompostoChange,
  onItensCarregados,
  processandoCaptura,
  recarregarSignal = 0,
}: BandejaDigitalizadorasProps) {
  const [arrastando, setArrastando] = useState(false);
  const [filtroOrigem, setFiltroOrigem] = useState<"todos" | "scanners" | "pc">("todos");
  const [mostrarFerramentasScanner, setMostrarFerramentasScanner] = useState(false);
  const [mostrarGuia, setMostrarGuia] = useState(false);

  const [dados, setDados] = useState<RespostaBandejaScanners | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [diagnosticando, setDiagnosticando] = useState(false);
  const [diag, setDiag] = useState<DiagnosticoScannersRede | null>(null);
  const [simulando, setSimulando] = useState<string | null>(null);

  const carregarBandeja = useCallback(
    async (silencioso = false) => {
      if (!silencioso) setCarregando(true);
      try {
        const resp = await buscarBandejaDigitalizadoras();
        setDados(resp);
        if (onItensCarregados) onItensCarregados(resp.itens);
        const setValidos = new Set(resp.itens.map((i) => i.itemId));
        const filtrados = idsSelecionados.filter((id) => setValidos.has(id));
        if (filtrados.length !== idsSelecionados.length) {
          onIdsSelecionadosChange(filtrados);
        }
      } catch {
        // Silencioso durante polling automático
      } finally {
        if (!silencioso) setCarregando(false);
      }
    },
    [idsSelecionados, onIdsSelecionadosChange, onItensCarregados]
  );

  useEffect(() => {
    carregarBandeja(false);
  }, [recarregarSignal]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      carregarBandeja(true);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [carregarBandeja]);

  async function handleDiagnosticar() {
    setDiagnosticando(true);
    try {
      const res = await diagnosticarScannersRede();
      setDiag(res);
      toast.info("Diagnóstico das Digitalizadoras Concluído", {
        description: res.mensagem,
      });
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao diagnosticar digitalizadoras.");
    } finally {
      setDiagnosticando(false);
    }
  }

  async function handleGerarAmostra(scanner: "omniscan" | "booktek5" | "czur") {
    setSimulando(scanner);
    try {
      const res = await simularAmostraScanner(scanner, 300);
      toast.success(`Digitalização recebida de ${res.scanner}!`, {
        description: `${res.nomeArquivo} — ${res.metrologia.dimensoesFisicasTexto}`,
      });
      await carregarBandeja(false);
      if (!idsSelecionados.includes(res.itemId)) {
        onIdsSelecionadosChange([...idsSelecionados, res.itemId]);
      }
      if (filtroOrigem === "pc") setFiltroOrigem("todos");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao depositar amostra.");
    } finally {
      setSimulando(null);
    }
  }

  async function handleDescartarScanner(item: ItemBandejaScanner) {
    try {
      await descartarItemBandeja(item.itemId);
      toast.success(`Arquivo '${item.nomeArquivo}' descartado da fila.`);
      onIdsSelecionadosChange(idsSelecionados.filter((id) => id !== item.itemId));
      await carregarBandeja(false);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Falha ao remover item.");
    }
  }

  function alternarItemScanner(itemId: string) {
    if (idsSelecionados.includes(itemId)) {
      onIdsSelecionadosChange(idsSelecionados.filter((x) => x !== itemId));
    } else {
      onIdsSelecionadosChange([...idsSelecionados, itemId]);
    }
  }

  function renderBadgeOrigemScanner(codigo: string, nome: string) {
    if (codigo === "OMNISCAN_12") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-900">
          <ScanLine className="h-3 w-3" /> {nome}
        </span>
      );
    }
    if (codigo === "BOOKTEK_5") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-blue-900">
          <Server className="h-3 w-3" /> {nome}
        </span>
      );
    }
    if (codigo === "CZUR") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
          <Camera className="h-3 w-3" /> {nome}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-800">
        <ScanLine className="h-3 w-3" /> {nome}
      </span>
    );
  }

  function renderIconeFormatoLocal(nomeArq: string) {
    const ext = nomeArq.split(".").pop()?.toLowerCase() ?? "";
    if (ext === "xlsx" || ext === "xls" || ext === "csv") {
      return (
        <div className="h-16 w-14 shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 flex flex-col items-center justify-center text-emerald-800">
          <FileSpreadsheet className="h-5 w-5" />
          <span className="mt-1 font-mono text-[10px] font-bold uppercase">{ext}</span>
        </div>
      );
    }
    if (ext === "docx" || ext === "doc") {
      return (
        <div className="h-16 w-14 shrink-0 rounded-lg border border-blue-200 bg-blue-50 flex flex-col items-center justify-center text-blue-800">
          <FileText className="h-5 w-5" />
          <span className="mt-1 font-mono text-[10px] font-bold uppercase">{ext}</span>
        </div>
      );
    }
    if (ext === "tif" || ext === "tiff" || ext === "jpg" || ext === "jpeg" || ext === "png") {
      return (
        <div className="h-16 w-14 shrink-0 rounded-lg border border-purple-200 bg-purple-50 flex flex-col items-center justify-center text-purple-800">
          <Archive className="h-5 w-5" />
          <span className="mt-1 font-mono text-[10px] font-bold uppercase">{ext}</span>
        </div>
      );
    }
    return (
      <div className="h-16 w-14 shrink-0 rounded-lg border border-red-200 bg-red-50 flex flex-col items-center justify-center text-red-800">
        <FileText className="h-5 w-5" />
        <span className="mt-1 font-mono text-[10px] font-bold uppercase">{ext || "PDF"}</span>
      </div>
    );
  }

  const itensScanner = dados?.itens || [];
  const totalFila = itensScanner.length + itensLocais.length;
  const totalLocaisMarcados = itensLocais.filter((p) => p.sel).length;
  const totalMarcados = idsSelecionados.length + totalLocaisMarcados;
  const todosMarcados =
    totalFila > 0 &&
    itensScanner.every((i) => idsSelecionados.includes(i.itemId)) &&
    itensLocais.every((p) => p.sel);

  const mostrarScannersNaLista = filtroOrigem === "todos" || filtroOrigem === "scanners";
  const mostrarLocaisNaLista = filtroOrigem === "todos" || filtroOrigem === "pc";

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setArrastando(true);
      }}
      onDragLeave={() => setArrastando(false)}
      onDrop={(e) => {
        e.preventDefault();
        setArrastando(false);
        onReceberArquivosDrop(e.dataTransfer.files);
        if (filtroOrigem === "scanners") setFiltroOrigem("todos");
      }}
      className={`rounded-2xl border bg-white shadow-sm overflow-hidden transition-all ${
        arrastando
          ? "border-blue-500 ring-4 ring-blue-100 bg-blue-50/20"
          : "border-slate-200"
      }`}
    >
      {/* ESTADO VAZIO LIMPO: UPLOAD À ESQUERDA + RECEBIMENTO AUTOMÁTICO DAS DIGITALIZADORAS À DIREITA */}
      {totalFila === 0 ? (
        <div className="p-5 space-y-3">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
            {/* Coluna 1: Arrastar e Soltar / Computador Local */}
            <div
              onClick={onAbrirSeletorArquivosPc}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") onAbrirSeletorArquivosPc();
              }}
              className="lg:col-span-7 cursor-pointer rounded-2xl border-2 border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/30 p-6 flex flex-col items-center justify-center text-center gap-2.5 transition-all"
            >
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-blue-600/10 text-blue-600">
                <CloudUpload className="h-5 w-5" />
              </span>
              <p className="text-base font-semibold text-slate-900">
                Arraste e solte arquivos aqui ou clique para escolher
              </p>
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-slate-600">
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium">PDF/A</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium">XLSX / CSV</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium">DOCX</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium">
                  TIFF / JPG / PNG
                </span>
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-semibold text-emerald-700">
                  Até 250 MB
                </span>
              </div>
              <span className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs">
                <CloudUpload className="h-3.5 w-3.5" />
                Escolher Arquivos no Computador
              </span>
            </div>

            {/* Coluna 2: Recebimento Automático das Digitalizadoras (concentra todos os controles dos scanners) */}
            <div className="lg:col-span-5 rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/60 to-slate-50/80 p-5 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                    <ScanLine className="h-4 w-4 text-indigo-600" />
                    Recebimento Automático das Digitalizadoras
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
                      Escuta Ativa
                    </span>
                    <button
                      type="button"
                      onClick={() => carregarBandeja(false)}
                      disabled={carregando}
                      className="rounded-lg border bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-indigo-700 transition-colors"
                      title="Sincronizar pastas das digitalizadoras agora"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${carregando ? "animate-spin" : ""}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setMostrarFerramentasScanner((v) => !v)}
                      className={`rounded-lg border p-1.5 transition-colors ${
                        mostrarFerramentasScanner
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-white text-slate-600 hover:bg-slate-50 hover:text-indigo-700"
                      }`}
                      title="Opções de rede e guia das digitalizadoras"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">
                  <strong></strong> Entrada direta na fila com escala física real (cm/mm).
                </p>

                {mostrarFerramentasScanner && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {dados?.urlBooktek5 && (
                      <a
                        href={`${dados.urlBooktek5.replace(/\/$/, "")}/ScanWizard.html`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-50"
                      >
                        <ExternalLink className="h-3 w-3" />
                        BookTEK 5 Web
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleDiagnosticar}
                      disabled={diagnosticando}
                      className="inline-flex items-center gap-1 rounded-lg border bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Server className="h-3 w-3 text-indigo-600" />
                      {diagnosticando ? "Testando..." : "Diagnosticar"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMostrarGuia((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <HelpCircle className="h-3 w-3 text-slate-500" />
                      Guia
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Simular recepção 1:1 (A4 · 300 DPI):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={simulando !== null}
                    onClick={() => handleGerarAmostra("omniscan")}
                    className="h-7 gap-1 text-xs bg-white border-indigo-200 text-indigo-900 hover:bg-indigo-50"
                  >
                    <Sparkles className="h-3 w-3 text-indigo-600" />
                    {simulando === "omniscan" ? "..." : "OmniScan 12"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={simulando !== null}
                    onClick={() => handleGerarAmostra("booktek5")}
                    className="h-7 gap-1 text-xs bg-white border-blue-200 text-blue-900 hover:bg-blue-50"
                  >
                    <Sparkles className="h-3 w-3 text-blue-600" />
                    {simulando === "booktek5" ? "..." : "BookTEK 5"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={simulando !== null}
                    onClick={() => handleGerarAmostra("czur")}
                    className="h-7 gap-1 text-xs bg-white border-amber-200 text-amber-900 hover:bg-amber-50"
                  >
                    <Sparkles className="h-3 w-3 text-amber-600" />
                    {simulando === "czur" ? "..." : "CZUR"}
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {diag && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950">
              <span>{diag.mensagem}</span>
              <button
                type="button"
                onClick={() => setDiag(null)}
                className="text-blue-700 hover:underline font-medium"
              >
                Ocultar
              </button>
            </div>
          )}

          {mostrarGuia && (
            <div className="rounded-xl bg-indigo-950 text-indigo-50 p-4 text-xs space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="font-bold text-white">Apontamento das Pastas nas 3 Digitalizadoras</p>
                <button
                  type="button"
                  onClick={() => setMostrarGuia(false)}
                  className="text-indigo-300 hover:text-white underline"
                >
                  Fechar
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                <div className="rounded-lg bg-white/10 p-2.5">
                  <p className="font-bold text-indigo-200">OmniScan V12.12</p>
                  <p className="mt-0.5 text-indigo-100/90">
                    Mover Job completo →{" "}
                    <code className="bg-black/30 px-1 rounded">
                      {dados?.subpastas?.omniscan || "entrada_scanners/omniscan"}
                    </code>
                  </p>
                </div>
                <div className="rounded-lg bg-white/10 p-2.5">
                  <p className="font-bold text-blue-200">BookTEK 5 (192.168.1.50)</p>
                  <p className="mt-0.5 text-indigo-100/90">
                    ScanWizard Transport →{" "}
                    <code className="bg-black/30 px-1 rounded">
                      {dados?.subpastas?.booktek5 || "entrada_scanners/booktek5"}
                    </code>
                  </p>
                </div>
                <div className="rounded-lg bg-white/10 p-2.5">
                  <p className="font-bold text-amber-200">CZUR Planetário</p>
                  <p className="mt-0.5 text-indigo-100/90">
                    Pasta de exportação →{" "}
                    <code className="bg-black/30 px-1 rounded">
                      {dados?.subpastas?.czur || "entrada_scanners/czur"}
                    </code>
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* QUANDO HÁ ARQUIVOS NA FILA: BARRA COMPACTA ÚNICA + GRADE DE ITENS */
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                1
              </span>
              <div className="inline-flex rounded-xl border bg-slate-100 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setFiltroOrigem("todos")}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition-all ${
                    filtroOrigem === "todos"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Todos ({totalFila})
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroOrigem("scanners")}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition-all ${
                    filtroOrigem === "scanners"
                      ? "bg-white text-indigo-800 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Digitalizadoras ({itensScanner.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroOrigem("pc")}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition-all ${
                    filtroOrigem === "pc"
                      ? "bg-white text-blue-800 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Computador ({itensLocais.length})
                </button>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  onAbrirSeletorArquivosPc();
                  if (filtroOrigem === "scanners") setFiltroOrigem("todos");
                }}
                disabled={processandoCaptura}
                className="h-7 gap-1 bg-white text-xs"
              >
                <Plus className="h-3.5 w-3.5 text-blue-600" />
                Adicionar do PC
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => carregarBandeja(false)}
                disabled={carregando}
                className="h-7 gap-1 bg-white text-xs"
                title="Sincronizar digitalizadoras"
              >
                <RefreshCw className={`h-3 w-3 ${carregando ? "animate-spin" : ""}`} />
                Scanners
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {totalMarcados >= 2 && (
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/80 px-3 py-1.5 text-xs font-semibold text-indigo-900 hover:bg-indigo-100/80 transition-colors">
                  <Checkbox
                    checked={agruparComposto}
                    onCheckedChange={(v) => onAgruparCompostoChange(v === true)}
                    disabled={processandoCaptura}
                  />
                  Agrupar {totalMarcados} em 1 Composto (1 NUP)
                </label>
              )}

              <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200/70 transition-colors">
                <Checkbox
                  checked={todosMarcados}
                  onCheckedChange={(v) => onSelecionarTodosUnificado(v === true)}
                  disabled={processandoCaptura}
                />
                Selecionar todos ({totalMarcados}/{totalFila})
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 max-h-96 overflow-y-auto pr-1">
            {mostrarScannersNaLista &&
              itensScanner.map((item) => {
                const marcado = idsSelecionados.includes(item.itemId);
                const nomeAtual = nomesCustomizados[item.itemId] ?? item.nomeArquivo;
                const metro = item.metrologia;
                return (
                  <div
                    key={`scanner-${item.itemId}`}
                    className={`flex gap-3 rounded-xl border p-3 transition-all ${
                      marcado
                        ? "border-indigo-400 bg-indigo-50/25 ring-1 ring-indigo-200 shadow-xs"
                        : "border-slate-200 bg-white hover:border-indigo-200"
                    }`}
                  >
                    <div className="pt-1">
                      <Checkbox
                        checked={marcado}
                        onCheckedChange={() => alternarItemScanner(item.itemId)}
                        disabled={processandoCaptura}
                      />
                    </div>

                    <div className="h-16 w-14 shrink-0 overflow-hidden rounded-lg border bg-slate-100 flex items-center justify-center">
                      <img
                        src={urlMiniaturaItemBandeja(item.itemId)}
                        alt={item.nomeArquivo}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        {renderBadgeOrigemScanner(item.codigoMaquina, item.nomeMaquina)}
                        <span className="font-mono text-[11px] text-slate-500">
                          {formatarTamanho(item.tamanhoBytes)} · {item.recebidoEm.slice(11, 16)}
                        </span>
                      </div>

                      <div className="relative flex items-center">
                        <PencilLine className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-slate-400" />
                        <Input
                          value={nomeAtual}
                          onChange={(e) => onNomeCustomizadoChange(item.itemId, e.target.value)}
                          disabled={processandoCaptura}
                          className="h-7 pl-7 pr-2 text-xs font-medium bg-white"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <div className="flex flex-wrap items-center gap-1">
                          {metro?.calculadoComSucesso ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                              <Ruler className="h-3 w-3 text-emerald-700 shrink-0" />
                              Real: {metro.dimensoesFisicasTexto}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] text-amber-800">
                              <Ruler className="h-3 w-3 shrink-0" />
                              {metro?.larguraPx
                                ? `${metro.larguraPx}×${metro.alturaPx} px`
                                : "Metrologia na captura"}
                            </span>
                          )}
                          {item.conformidadeQuadro2?.status === "CONFORME" && (
                            <span
                              className="rounded-md bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[10px] font-bold text-indigo-900"
                              title={item.conformidadeQuadro2.perfilQuadro2}
                            >
                              Quadro 2 OK
                            </span>
                          )}
                          {item.conformidadeQuadro2?.status === "ALERTA_TECNICO" && (
                            <span
                              className="rounded-md bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-amber-950"
                              title={item.conformidadeQuadro2.alertas.join(" | ")}
                            >
                              Alerta Quadro 2
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDescartarScanner(item)}
                          disabled={processandoCaptura}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                          title="Descartar da fila"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

            {mostrarLocaisNaLista &&
              itensLocais.map((p) => (
                <div
                  key={`pc-${p.id}`}
                  className={`flex gap-3 rounded-xl border p-3 transition-all ${
                    p.sel
                      ? "border-blue-400 bg-blue-50/30 ring-1 ring-blue-200 shadow-xs"
                      : "border-slate-200 bg-white hover:border-blue-200"
                  }`}
                >
                  <div className="pt-1">
                    <Checkbox
                      checked={p.sel}
                      onCheckedChange={() => onAlternarItemLocal(p.id)}
                      disabled={processandoCaptura}
                    />
                  </div>

                  {renderIconeFormatoLocal(p.file.name)}

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                        <Laptop className="h-3 w-3 text-blue-600" /> Computador Local
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {formatarTamanho(p.file.size)}
                      </span>
                    </div>

                    <div className="relative flex items-center">
                      <PencilLine className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-slate-400" />
                      <Input
                        value={p.nomeCustomizado}
                        onChange={(e) => onRenomearItemLocal(p.id, e.target.value)}
                        disabled={processandoCaptura}
                        className="h-7 pl-7 pr-2 text-xs font-medium bg-white"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <div className="flex flex-wrap items-center gap-1 text-[11px]">
                        <span className="rounded bg-blue-100/80 px-1.5 py-0.5 font-mono font-semibold text-blue-800">
                          {p.codigo || p.tipoAtividade}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
                          {p.tipo} · {p.ano}
                        </span>
                        <span className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-emerald-800 font-medium">
                          {p.nivelAcesso}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onRemoverItemLocal(p.id)}
                        disabled={processandoCaptura}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                        title="Remover arquivo da fila"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {p.status !== "aguardando" && (
                      <div className="flex items-center gap-2 pt-0.5">
                        <Progress value={p.progresso} className="h-1.5 flex-1" />
                        <span className="text-[11px] font-semibold text-blue-700">
                          {p.status === "concluido" ? "Concluído" : `${p.progresso}%`}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}
    </section>
  );
}

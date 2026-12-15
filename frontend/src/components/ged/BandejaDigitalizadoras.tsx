import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  HelpCircle,
  PencilLine,
  RefreshCw,
  Ruler,
  ScanLine,
  Server,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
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

interface BandejaDigitalizadorasProps {
  idsSelecionados: string[];
  onIdsSelecionadosChange: (ids: string[]) => void;
  nomesCustomizados: Record<string, string>;
  onNomeCustomizadoChange: (itemId: string, novoNome: string) => void;
  agruparComposto: boolean;
  onAgruparCompostoChange: (v: boolean) => void;
  onItensCarregados?: (itens: ItemBandejaScanner[]) => void;
  onSolicitarCapturaBandeja: () => void;
  capturando: boolean;
  recarregarSignal?: number;
}

export function BandejaDigitalizadoras({
  idsSelecionados,
  onIdsSelecionadosChange,
  nomesCustomizados,
  onNomeCustomizadoChange,
  agruparComposto,
  onAgruparCompostoChange,
  onItensCarregados,
  onSolicitarCapturaBandeja,
  capturando,
  recarregarSignal = 0,
}: BandejaDigitalizadorasProps) {
  const [expandido, setExpandido] = useState(true);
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
        // Remove da seleção IDs que já não estão mais na bandeja
        const setValidos = new Set(resp.itens.map((i) => i.itemId));
        const filtrados = idsSelecionados.filter((id) => setValidos.has(id));
        if (filtrados.length !== idsSelecionados.length) {
          onIdsSelecionadosChange(filtrados);
        }
      } catch {
        // Silencioso no polling automático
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
    if (!expandido) return;
    const timer = window.setInterval(() => {
      carregarBandeja(true);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [expandido, carregarBandeja]);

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
      toast.success(`Matriz calibrada recebida de ${res.scanner}!`, {
        description: `${res.nomeArquivo} — Tamanho real aferido: ${res.metrologia.dimensoesFisicasTexto}`,
      });
      await carregarBandeja(false);
      if (!idsSelecionados.includes(res.itemId)) {
        onIdsSelecionadosChange([...idsSelecionados, res.itemId]);
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao depositar amostra.");
    } finally {
      setSimulando(null);
    }
  }

  async function handleDescartar(item: ItemBandejaScanner) {
    try {
      await descartarItemBandeja(item.itemId);
      toast.success(`Arquivo '${item.nomeArquivo}' descartado da bandeja.`);
      onIdsSelecionadosChange(idsSelecionados.filter((id) => id !== item.itemId));
      await carregarBandeja(false);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Falha ao remover item.");
    }
  }

  function alternarItem(itemId: string) {
    if (idsSelecionados.includes(itemId)) {
      onIdsSelecionadosChange(idsSelecionados.filter((x) => x !== itemId));
    } else {
      onIdsSelecionadosChange([...idsSelecionados, itemId]);
    }
  }

  function badgeMaquina(codigo: string, nome: string) {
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
        {nome}
      </span>
    );
  }

  const itens = dados?.itens || [];
  const totalAguardando = dados?.totalAguardando || 0;
  const todosMarcados = itens.length > 0 && itens.every((i) => idsSelecionados.includes(i.itemId));

  return (
    <section className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/50 via-white to-blue-50/40 shadow-sm overflow-hidden">
      {/* Cabeçalho da Central Unificada de Digitalizadoras */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-indigo-100 bg-white/80">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <ScanLine className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-slate-900">
                Bandeja Unificada das Digitalizadoras do Laboratório FCJA
              </h3>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  totalAguardando > 0
                    ? "bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {totalAguardando} aguardando indexação
              </span>
            </div>
            <p className="text-xs text-slate-600">
              Recebimento automático do <strong>Zeutschel OmniScan 12</strong>,{" "}
              <strong>BookTEK 5 (Scan2Net 192.168.1.50)</strong> e <strong>CZUR</strong> — com cálculo
              automático do <strong>tamanho físico real (cm/mm)</strong> sem necessidade de régua física.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dados?.urlBooktek5 && (
            <a
              href={`${dados.urlBooktek5.replace(/\/$/, "")}/ScanWizard.html`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/80 px-2.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 transition-colors"
              title="Abrir painel web ScanWizard do BookTEK 5 na rede local da FCJA"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              BookTEK 5 Web
            </a>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleDiagnosticar}
            disabled={diagnosticando}
            className="gap-1.5 bg-white text-xs"
          >
            <Server className="h-3.5 w-3.5 text-indigo-600" />
            {diagnosticando ? "Verificando..." : "Diagnosticar Rede"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setMostrarGuia((v) => !v)}
            className="gap-1.5 bg-white text-xs"
          >
            <HelpCircle className="h-3.5 w-3.5 text-slate-600" />
            Como Conectar Scanners
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => carregarBandeja(false)}
            disabled={carregando}
            className="gap-1.5 bg-white text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${carregando ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setExpandido((v) => !v)}
            className="px-2"
            title={expandido ? "Recolher bandeja" : "Expandir bandeja"}
          >
            {expandido ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {/* Guia rápido colapsável de integração sem instalar SDK proprietário */}
      {mostrarGuia && (
        <div className="border-b border-indigo-100 bg-indigo-950 text-indigo-50 px-5 py-4 text-xs space-y-3">
          <div className="flex items-center justify-between">
            <p className="font-bold text-sm text-white">
              Fluxo Unificado: Digitalize na Máquina → Preencha 100% dos Metadados Apenas no SIGAD FCJA
            </p>
            <button
              type="button"
              onClick={() => setMostrarGuia(false)}
              className="text-indigo-300 hover:text-white underline"
            >
              Fechar guia
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-xl bg-white/10 p-3 space-y-1">
              <p className="font-bold text-indigo-200">1. Zeutschel OmniScan V12.12</p>
              <p className="text-indigo-100/90 leading-relaxed">
                Em <em>Configurações de Job → Finalizar</em>, marque{" "}
                <strong>&quot;Mover Job completo para → Diretório&quot;</strong> apontando para{" "}
                <code className="bg-black/30 px-1 rounded">
                  {dados?.subpastas?.omniscan || "entrada_scanners/omniscan"}
                </code>{" "}
                (ou execute <code className="bg-black/30 px-1 rounded">Iniciar_Ponte_Scanner_FCJA.bat</code> na estação USB).
              </p>
            </div>
            <div className="rounded-xl bg-white/10 p-3 space-y-1">
              <p className="font-bold text-blue-200">2. BookTEK 5 (Scan2Net 192.168.1.50)</p>
              <p className="text-indigo-100/90 leading-relaxed">
                No menu superior <strong>Transport</strong> do <em>ScanWizard Client</em>, aponte o destino SMB/FTP
                para{" "}
                <code className="bg-black/30 px-1 rounded">
                  {dados?.subpastas?.booktek5 || "entrada_scanners/booktek5"}
                </code>
                . Desative a régua física: o SIGAD lê o DPI óptico nativo!
              </p>
            </div>
            <div className="rounded-xl bg-white/10 p-3 space-y-1">
              <p className="font-bold text-amber-200">3. CZUR Scanner Planetário</p>
              <p className="text-indigo-100/90 leading-relaxed">
                Defina a pasta de exportação do software CZUR para{" "}
                <code className="bg-black/30 px-1 rounded">
                  {dados?.subpastas?.czur || "entrada_scanners/czur"}
                </code>{" "}
                (ou use o script ponte USB zero-dependências em <code className="bg-black/30 px-1 rounded">scripts/scanners/</code>).
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Resultado do diagnóstico de rede quando acionado */}
      {diag && (
        <div className="border-b border-indigo-100 bg-blue-50/80 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950">
          <span>
            <strong>Hot Folder:</strong> {diag.hotFolderAtivo ? "Ativo e gravável" : "Indisponível"} ·{" "}
            {diag.mensagem}
          </span>
          <span className="font-mono text-[11px] bg-white px-2 py-0.5 rounded border">
            Latência: {diag.latenciaMs} ms
          </span>
        </div>
      )}

      {expandido && (
        <div className="p-5 space-y-4">
          {itens.length === 0 ? (
            <div className="rounded-xl border border-dashed border-indigo-200 bg-white/90 p-6 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-800">
                Nenhuma digitalização pendente na bandeja neste instante
              </p>
              <p className="text-xs text-slate-500 max-w-2xl mx-auto">
                Assim que o operador finalizar uma captura no <strong>OmniScan 12</strong>,{" "}
                <strong>BookTEK 5</strong> ou <strong>CZUR</strong>, a imagem aparecerá automaticamente
                aqui com suas dimensões físicas reais (cm/mm) calculadas. Você também pode depositar uma
                matriz calibrada 1:1 abaixo para homologar o fluxo agora:
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={simulando !== null}
                  onClick={() => handleGerarAmostra("omniscan")}
                  className="gap-1.5 text-xs border-indigo-200 bg-indigo-50/60 text-indigo-900 hover:bg-indigo-100"
                >
                  <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                  {simulando === "omniscan"
                    ? "Gerando..."
                    : "Simular Captura OmniScan 12 (A4 · 300 DPI)"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={simulando !== null}
                  onClick={() => handleGerarAmostra("booktek5")}
                  className="gap-1.5 text-xs border-blue-200 bg-blue-50/60 text-blue-900 hover:bg-blue-100"
                >
                  <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                  {simulando === "booktek5"
                    ? "Gerando..."
                    : "Simular Captura BookTEK 5 (A4 · 300 DPI)"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={simulando !== null}
                  onClick={() => handleGerarAmostra("czur")}
                  className="gap-1.5 text-xs border-amber-200 bg-amber-50/60 text-amber-900 hover:bg-amber-100"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                  {simulando === "czur" ? "Gerando..." : "Simular Captura CZUR (A4 · 300 DPI)"}
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Barra de seleção e ações da bandeja */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-white border px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <Checkbox
                      checked={todosMarcados}
                      onCheckedChange={(v) =>
                        onIdsSelecionadosChange(v === true ? itens.map((i) => i.itemId) : [])
                      }
                      disabled={capturando}
                    />
                    Selecionar todos da bandeja ({idsSelecionados.length}/{itens.length})
                  </label>

                  {idsSelecionados.length >= 2 && (
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-900">
                      <Checkbox
                        checked={agruparComposto}
                        onCheckedChange={(v) => onAgruparCompostoChange(v === true)}
                        disabled={capturando}
                      />
                      Agrupar {idsSelecionados.length} páginas em 1 único NUP Composto (Livro/Dossiê)
                    </label>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={simulando !== null}
                    onClick={() => handleGerarAmostra("omniscan")}
                    className="text-xs bg-white"
                  >
                    + Amostra 1:1 (300 DPI)
                  </Button>
                  <Button
                    type="button"
                    variant="brand"
                    size="sm"
                    disabled={capturando || idsSelecionados.length === 0}
                    onClick={onSolicitarCapturaBandeja}
                    className="gap-1.5 shadow-xs"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {capturando
                      ? "Indexando no SIGAD..."
                      : `Capturar ${idsSelecionados.length} da Bandeja com os Metadados Abaixo`}
                  </Button>
                </div>
              </div>

              {/* Grade de itens recebidos das digitalizadoras */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {itens.map((item) => {
                  const marcado = idsSelecionados.includes(item.itemId);
                  const nomeAtual = nomesCustomizados[item.itemId] ?? item.nomeArquivo;
                  const metro = item.metrologia;
                  return (
                    <div
                      key={item.itemId}
                      className={`flex gap-3 rounded-xl border p-3 transition-all bg-white ${
                        marcado
                          ? "border-indigo-400 ring-2 ring-indigo-100 shadow-xs"
                          : "border-slate-200 hover:border-indigo-200"
                      }`}
                    >
                      <div className="pt-1">
                        <Checkbox
                          checked={marcado}
                          onCheckedChange={() => alternarItem(item.itemId)}
                          disabled={capturando}
                        />
                      </div>

                      {/* Miniatura JPEG (renderiza inclusive TIFF não suportado nativamente pelo browser) */}
                      <div className="h-20 w-16 shrink-0 overflow-hidden rounded-lg border bg-slate-100 flex items-center justify-center">
                        <img
                          src={urlMiniaturaItemBandeja(item.itemId)}
                          alt={item.nomeArquivo}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          {badgeMaquina(item.codigoMaquina, item.nomeMaquina)}
                          <span className="font-mono text-[11px] text-slate-500">
                            {formatarTamanho(item.tamanhoBytes)} · {item.recebidoEm.slice(11, 16)}
                          </span>
                        </div>

                        <div className="relative flex items-center">
                          <PencilLine className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-slate-400" />
                          <Input
                            value={nomeAtual}
                            onChange={(e) => onNomeCustomizadoChange(item.itemId, e.target.value)}
                            disabled={capturando}
                            className="h-7 pl-7 pr-2 text-xs font-medium bg-slate-50/70 focus-visible:bg-white"
                            title="Renomear arquivo antes de protocolar no SIGAD"
                          />
                        </div>

                        {/* Selo de Metrologia Óptica (Tamanho Físico Real calculado sem régua física) */}
                        <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5">
                          {metro?.calculadoComSucesso ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                              <Ruler className="h-3 w-3 text-emerald-700 shrink-0" />
                              Real: {metro.dimensoesFisicasTexto}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] text-amber-800">
                              <Ruler className="h-3 w-3 shrink-0" />
                              {metro?.larguraPx
                                ? `${metro.larguraPx}×${metro.alturaPx} px (sem tag DPI)`
                                : "Dimensão aferida na captura"}
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDescartar(item)}
                            disabled={capturando}
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                            title="Descartar digitalização da bandeja"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

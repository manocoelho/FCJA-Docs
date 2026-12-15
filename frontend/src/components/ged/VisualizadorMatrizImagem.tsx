import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCw,
  Ruler,
  Sliders,
  Stamp,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Doc } from "@/components/ged/data";
import { API_BASE_URL } from "@/lib/api";
import { obterHeadersAuth } from "@/lib/auth";
import { baixarCopiaDipDocumentoIndividual } from "@/lib/digitalizacao-api";

interface InfoVisualizadorImagem {
  documentoId: string;
  numeroProtocolo: string;
  nome: string;
  extReal: string;
  totalPaginas: number;
  paginas: Array<{ numero: number; rotulo: string }>;
  larguraPx: number;
  alturaPx: number;
  resolucaoDpi: number;
  dimensoesFisicas: string;
  modoCor: string;
  profundidadeCor: string;
  compressaoMatriz: string;
}

type ModoZoom = number | "AJUSTAR" | "LARGURA";

interface VisualizadorMatrizImagemProps {
  doc: Doc;
  onBaixarOriginal?: (() => void) | undefined;
}

const OPCOES_ZOOM_FIXAS = [25, 50, 75, 100, 125, 150, 200, 300, 400] as const;

export function VisualizadorMatrizImagem({
  doc,
  onBaixarOriginal,
}: VisualizadorMatrizImagemProps) {
  const [info, setInfo] = useState<InfoVisualizadorImagem | null>(null);
  const [paginaAtual, setPaginaAtual] = useState(1);
  const [zoomModo, setZoomModo] = useState<ModoZoom>("AJUSTAR");
  const [rotacaoGraus, setRotacaoGraus] = useState(0);
  const [modoPreviaDip, setModoPreviaDip] = useState(false);
  const [imgBlobUrl, setImgBlobUrl] = useState<string | null>(null);
  const [carregandoImg, setCarregandoImg] = useState(true);
  const [erroImg, setErroImg] = useState<string | null>(null);
  const [baixandoDip, setBaixandoDip] = useState(false);

  const palcoRef = useRef<HTMLDivElement | null>(null);
  const [tamPalco, setTamPalco] = useState({ largura: 960, altura: 600 });
  const [tamNaturalImg, setTamNaturalImg] = useState({ largura: 0, altura: 0 });

  // Arraste com o mouse (panning) quando a imagem está ampliada além da área visível
  const [arrastando, setArrastando] = useState(false);
  const estadoArrasteRef = useRef({
    ativo: false,
    inicioX: 0,
    inicioY: 0,
    scrollLeftInicial: 0,
    scrollTopInicial: 0,
  });

  // Mede continuamente o tamanho real do palco de rolagem para cálculo exato de "Ajustar Página" e zoom %
  useEffect(() => {
    const el = palcoRef.current;
    if (!el) return;

    const atualizarMedidas = () => {
      setTamPalco({
        largura: el.clientWidth || 960,
        altura: el.clientHeight || 600,
      });
    };

    atualizarMedidas();
    const obs = new ResizeObserver(atualizarMedidas);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // 1. Carrega metadados técnicos e contagem de páginas/frames (TIFF multipágina ou Documento Composto)
  useEffect(() => {
    let ativo = true;
    setPaginaAtual(1);
    setZoomModo("AJUSTAR");
    setRotacaoGraus(0);
    setModoPreviaDip(false);
    setInfo(null);
    setTamNaturalImg({ largura: 0, altura: 0 });

    fetch(`${API_BASE_URL}/api/documentos/${encodeURIComponent(doc.id)}/imagem-info`, {
      headers: obterHeadersAuth(),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Não foi possível ler o cabeçalho da matriz de imagem.");
        return res.json();
      })
      .then((dados: InfoVisualizadorImagem) => {
        if (ativo) setInfo(dados);
      })
      .catch(() => {
        // Segue para tentar renderizar a página 1 mesmo assim
      });

    return () => {
      ativo = false;
    };
  }, [doc.id]);

  // 2. Busca o frame convertido (TIFF -> JPEG de alta definição com rotação real de layout) via Blob URL
  useEffect(() => {
    let ativo = true;
    let urlCriada: string | null = null;
    setCarregandoImg(true);
    setErroImg(null);

    const qs = new URLSearchParams({
      pagina: String(paginaAtual),
      dip: String(modoPreviaDip),
      rotacao: String(rotacaoGraus),
      max_px: "2400",
    });

    fetch(
      `${API_BASE_URL}/api/documentos/${encodeURIComponent(doc.id)}/visualizar-imagem?${qs.toString()}`,
      {
        headers: obterHeadersAuth(),
      }
    )
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || "Falha ao converter matriz de imagem para visualização.");
        }
        return res.blob();
      })
      .then((blob) => {
        if (!ativo) return;
        urlCriada = URL.createObjectURL(blob);
        setImgBlobUrl(urlCriada);
      })
      .catch((e: unknown) => {
        if (!ativo) return;
        setErroImg(e instanceof Error ? e.message : "Erro ao abrir imagem.");
      })
      .finally(() => {
        if (ativo) setCarregandoImg(false);
      });

    return () => {
      ativo = false;
      if (urlCriada) URL.revokeObjectURL(urlCriada);
    };
  }, [doc.id, paginaAtual, modoPreviaDip, rotacaoGraus]);

  // Ao trocar de página, posiciona o scroll no topo (cabeçalho)
  useEffect(() => {
    if (palcoRef.current) {
      palcoRef.current.scrollTop = 0;
      palcoRef.current.scrollLeft = 0;
    }
  }, [paginaAtual]);

  // Cálculo preciso das dimensões de exibição (garantindo rolagem completa do cabeçalho ao rodapé)
  const margemInterna = 48; // p-6 (24px em cada borda)
  const larguraUtil = Math.max(240, tamPalco.largura - margemInterna);
  const alturaUtil = Math.max(200, tamPalco.altura - margemInterna);

  const imgLarg = tamNaturalImg.largura || info?.larguraPx || 800;
  const imgAlt = tamNaturalImg.altura || info?.alturaPx || 1130;
  const proporcao = imgAlt > 0 ? imgLarg / imgAlt : 0.707;

  // Base 100% = largura confortável de leitura de página inteira (sem estourar telas menores)
  const ehPaisagem = proporcao > 1.05;
  const larguraBase100 = ehPaisagem
    ? Math.min(Math.max(larguraUtil, 560), 1120)
    : Math.min(Math.max(larguraUtil * 0.82, 480), 900);

  // Largura que encaixa 100% da página (cabeçalho + corpo + rodapé) dentro da área visível sem precisar rolar
  const escalaAjustarPagina = Math.min(larguraUtil / imgLarg, alturaUtil / imgAlt);
  const larguraAjustarPagina = Math.max(120, Math.floor(imgLarg * escalaAjustarPagina));

  // Largura que preenche horizontalmente a área útil de leitura
  const larguraAjustarLargura = Math.max(200, Math.floor(Math.min(larguraUtil, 1140)));

  let larguraRenderPx: number;
  if (zoomModo === "AJUSTAR") {
    larguraRenderPx = larguraAjustarPagina;
  } else if (zoomModo === "LARGURA") {
    larguraRenderPx = larguraAjustarLargura;
  } else {
    larguraRenderPx = Math.max(120, Math.round(larguraBase100 * (zoomModo / 100)));
  }
  const alturaRenderPx = Math.max(120, Math.round(larguraRenderPx / proporcao));

  const pctEfetivoAtual = Math.max(
    15,
    Math.round((larguraRenderPx / Math.max(1, larguraBase100)) * 100)
  );

  const podeArrastar = larguraRenderPx > larguraUtil + 4 || alturaRenderPx > alturaUtil + 4;

  function alterarZoomPasso(delta: number) {
    const base = typeof zoomModo === "number" ? zoomModo : pctEfetivoAtual;
    const alinhado =
      delta > 0 ? Math.floor(base / 25) * 25 + delta : Math.ceil(base / 25) * 25 + delta;
    const novo = Math.min(400, Math.max(25, alinhado));
    setZoomModo(novo);
  }

  function handleWheelPalco(e: React.WheelEvent<HTMLDivElement>) {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      alterarZoomPasso(e.deltaY < 0 ? 25 : -25);
    }
  }

  function iniciarArraste(e: React.MouseEvent<HTMLDivElement>) {
    if (!podeArrastar || e.button !== 0 || !palcoRef.current) return;
    e.preventDefault();
    estadoArrasteRef.current = {
      ativo: true,
      inicioX: e.clientX,
      inicioY: e.clientY,
      scrollLeftInicial: palcoRef.current.scrollLeft,
      scrollTopInicial: palcoRef.current.scrollTop,
    };
    setArrastando(true);
  }

  function moverArraste(e: React.MouseEvent<HTMLDivElement>) {
    if (!estadoArrasteRef.current.ativo || !palcoRef.current) return;
    const dx = e.clientX - estadoArrasteRef.current.inicioX;
    const dy = e.clientY - estadoArrasteRef.current.inicioY;
    palcoRef.current.scrollLeft = estadoArrasteRef.current.scrollLeftInicial - dx;
    palcoRef.current.scrollTop = estadoArrasteRef.current.scrollTopInicial - dy;
  }

  function encerrarArraste() {
    if (estadoArrasteRef.current.ativo) {
      estadoArrasteRef.current.ativo = false;
      setArrastando(false);
    }
  }

  async function handleBaixarDip() {
    setBaixandoDip(true);
    try {
      await baixarCopiaDipDocumentoIndividual(doc.id, doc.nome);
      toast.success("Cópia DIP com Marca d'Água FCJA e Escala Física baixada!");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao baixar cópia DIP.");
    } finally {
      setBaixandoDip(false);
    }
  }

  const totalPaginas = info?.totalPaginas || 1;
  const dimensaoTexto = info?.dimensoesFisicas || doc.dimensoesFisicas || "";
  const dpiValor = info?.resolucaoDpi || doc.resolucaoDpi || 0;
  const largPx = info?.larguraPx || doc.larguraPx || 0;
  const altPx = info?.alturaPx || doc.alturaPx || 0;
  const modoCor = info?.modoCor || doc.modoCor || "";
  const profCor = info?.profundidadeCor || doc.profundidadeCor || "";

  const valorSelectZoom =
    zoomModo === "AJUSTAR" || zoomModo === "LARGURA"
      ? zoomModo
      : OPCOES_ZOOM_FIXAS.includes(zoomModo as (typeof OPCOES_ZOOM_FIXAS)[number])
        ? String(zoomModo)
        : "PERSONALIZADO";

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-slate-900 text-slate-100">
      {/* Barra Superior de Ferramentas Ópticas, Zoom, Rotação e Alternância Matriz vs. DIP */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950 px-4 py-2.5 text-xs">
        {/* Metadados Ópticos & Quadro 3 */}
        <div className="flex flex-wrap items-center gap-2">
          {dimensaoTexto && (
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-700/60 bg-emerald-950/90 px-2.5 py-1 font-semibold text-emerald-300">
              <Ruler className="h-3.5 w-3.5" />
              {dimensaoTexto}
            </span>
          )}
          {largPx > 0 && altPx > 0 && (
            <span className="hidden items-center gap-1 rounded-md bg-slate-800 px-2 py-1 font-mono text-[11px] text-slate-300 md:inline-flex">
              {largPx}×{altPx} px {dpiValor > 0 ? `· ${dpiValor} DPI` : ""}
            </span>
          )}
          {(modoCor || profCor) && (
            <span className="hidden items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-[11px] text-slate-300 lg:inline-flex">
              <Sliders className="h-3 w-3 text-blue-400" />
              {modoCor} {profCor ? `· ${profCor}` : ""}
            </span>
          )}
        </div>

        {/* Controles Centrais: Paginação (se multipágina), Zoom Preciso e Rotação */}
        <div className="flex flex-wrap items-center gap-1.5">
          {totalPaginas > 1 && (
            <div className="mr-2 inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-0.5">
              <button
                type="button"
                disabled={paginaAtual <= 1}
                onClick={() => setPaginaAtual((p) => Math.max(1, p - 1))}
                className="rounded p-1 hover:bg-slate-800 disabled:opacity-40"
                title="Página anterior"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-1.5 font-mono text-[11px] font-semibold">
                Pág. {paginaAtual} / {totalPaginas}
              </span>
              <button
                type="button"
                disabled={paginaAtual >= totalPaginas}
                onClick={() => setPaginaAtual((p) => Math.min(totalPaginas, p + 1))}
                className="rounded p-1 hover:bg-slate-800 disabled:opacity-40"
                title="Próxima página"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-700 bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => alterarZoomPasso(-25)}
              className="rounded p-1.5 hover:bg-slate-800"
              title="Reduzir zoom (-25%)"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>

            <select
              aria-label="Nível de zoom do documento"
              value={valorSelectZoom}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "AJUSTAR" || val === "LARGURA") {
                  setZoomModo(val);
                } else {
                  const n = Number(val);
                  if (!Number.isNaN(n) && n >= 25) setZoomModo(n);
                }
              }}
              className="cursor-pointer rounded bg-slate-900 px-1.5 py-1 font-mono text-[11px] font-semibold text-slate-100 outline-none hover:bg-slate-800"
            >
              <option value="AJUSTAR">Ajustar Página ({pctEfetivoAtual}%)</option>
              <option value="LARGURA">Ajustar Largura</option>
              {valorSelectZoom === "PERSONALIZADO" && typeof zoomModo === "number" && (
                <option value="PERSONALIZADO">{zoomModo}%</option>
              )}
              {OPCOES_ZOOM_FIXAS.map((pct) => (
                <option key={pct} value={String(pct)}>
                  {pct}%
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => alterarZoomPasso(25)}
              className="rounded p-1.5 hover:bg-slate-800"
              title="Ampliar zoom (+25%)"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setRotacaoGraus((r) => (r + 90) % 360)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 hover:bg-slate-800"
            title="Girar 90° (Inspeção de Rotação do Quadro 5)"
          >
            <RotateCw className="h-3.5 w-3.5" />
            {rotacaoGraus > 0 ? `${rotacaoGraus}°` : "Girar"}
          </button>
        </div>

        {/* Alternância Matriz Original vs. Cópia DIP + Downloads */}
        <div className="flex flex-wrap items-center gap-1.5">
          {paginaAtual === 1 && (
            <button
              type="button"
              onClick={() => setModoPreviaDip((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-semibold transition-colors ${
                modoPreviaDip
                  ? "border-indigo-400 bg-indigo-600 text-white"
                  : "border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
              }`}
              title="Simular ao vivo a Cópia de Difusão DIP com Marca d'Água FCJA e Régua Milimetrada Externa"
            >
              <Stamp className="h-3.5 w-3.5" />
              {modoPreviaDip ? "Exibindo Prévia DIP" : "Simular Marca d'Água DIP"}
            </button>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={baixandoDip}
            onClick={handleBaixarDip}
            className="h-7 gap-1 border-slate-700 bg-slate-900 text-xs text-slate-100 hover:bg-slate-800"
          >
            <Stamp className="h-3.5 w-3.5 text-indigo-400" />
            Baixar DIP
          </Button>

          {onBaixarOriginal && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onBaixarOriginal}
              className="h-7 gap-1 border-slate-700 bg-slate-900 text-xs text-slate-100 hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5 text-blue-400" />
              Matriz Original (.{(info?.extReal || doc.ext || "tif").toUpperCase()})
            </Button>
          )}
        </div>
      </div>

      {/* Palco de Rolagem Livre (sem items-center no overflow-auto para nunca cortar cabeçalho ou rodapé) */}
      <div
        ref={palcoRef}
        onWheel={handleWheelPalco}
        onMouseDown={iniciarArraste}
        onMouseMove={moverArraste}
        onMouseUp={encerrarArraste}
        onMouseLeave={encerrarArraste}
        className={`relative flex-1 min-h-0 min-w-0 overflow-auto ${
          podeArrastar ? (arrastando ? "cursor-grabbing" : "cursor-grab") : "cursor-default"
        }`}
      >
        <div className="flex min-h-full min-w-full p-6">
          {carregandoImg ? (
            <div className="m-auto flex flex-col items-center gap-2 text-sm text-slate-400">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-400 border-t-transparent" />
              <span>Decodificando matriz digital ({doc.nome})...</span>
            </div>
          ) : erroImg ? (
            <div className="m-auto max-w-md space-y-3 rounded-2xl border border-red-900/60 bg-red-950/40 p-6 text-center">
              <p className="text-sm font-semibold text-red-200">{erroImg}</p>
              {onBaixarOriginal && (
                <Button type="button" variant="outline" size="sm" onClick={onBaixarOriginal}>
                  Baixar Arquivo Original
                </Button>
              )}
            </div>
          ) : imgBlobUrl ? (
            <img
              src={imgBlobUrl}
              alt={doc.nome}
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                  setTamNaturalImg({
                    largura: el.naturalWidth,
                    altura: el.naturalHeight,
                  });
                }
              }}
              style={{
                width: `${larguraRenderPx}px`,
                height: `${alturaRenderPx}px`,
                maxWidth: "none",
                maxHeight: "none",
              }}
              className="m-auto block shrink-0 select-none rounded border border-slate-700/80 bg-white shadow-2xl"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

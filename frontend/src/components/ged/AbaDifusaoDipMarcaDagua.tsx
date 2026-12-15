import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  Download,
  ImagePlus,
  RefreshCw,
  RotateCcw,
  Ruler,
  ShieldCheck,
  Sparkles,
  Stamp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  enviarLogoMarcaDaguaDip,
  restaurarLogoPadraoMarcaDaguaDip,
  urlDownloadPacoteDip,
  urlPreviaVisualDip,
  type ConfigArchivematica,
  type PacoteSipItem,
  type RespostaListagemDips,
} from "@/lib/archivematica-api";

interface AbaDifusaoDipMarcaDaguaProps {
  config: ConfigArchivematica | null;
  pacotesSip: PacoteSipItem[];
  dadosDips: RespostaListagemDips | null;
  temPermissaoArquivista: boolean;
  gerandoDipId: number | null;
  onSalvarConfig: (dados: Partial<ConfigArchivematica>) => Promise<boolean>;
  onGerarEBaixarDip: (sipId: number) => Promise<unknown>;
  onRecarregar: () => Promise<void>;
}

export function AbaDifusaoDipMarcaDagua({
  config,
  pacotesSip,
  dadosDips,
  temPermissaoArquivista,
  gerandoDipId,
  onSalvarConfig,
  onGerarEBaixarDip,
  onRecarregar,
}: AbaDifusaoDipMarcaDaguaProps) {
  const [marcaAtiva, setMarcaAtiva] = useState(true);
  const [textoMarca, setTextoMarca] = useState(
    "ACERVO FCJA — FUNDAÇÃO CASA DE JOSÉ AMÉRICO"
  );
  const [posicaoMarca, setPosicaoMarca] = useState("DIAGONAL_CENTRAL");
  const [opacidadeMarca, setOpacidadeMarca] = useState(22);
  const [reguaAtiva, setReguaAtiva] = useState(true);

  const [urlBooktek5, setUrlBooktek5] = useState("http://192.168.1.50");
  const [fatorOmniscan, setFatorOmniscan] = useState("1.000");
  const [fatorBooktek5, setFatorBooktek5] = useState("1.000");
  const [fatorCzur, setFatorCzur] = useState("1.000");

  const [salvando, setSalvando] = useState(false);
  const [enviandoLogo, setEnviandoLogo] = useState(false);
  const [cacheBust, setCacheBust] = useState(1);
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (config) {
      setMarcaAtiva(config.dipMarcaDaguaAtiva !== false);
      setTextoMarca(
        config.dipMarcaDaguaTexto || "ACERVO FCJA — FUNDAÇÃO CASA DE JOSÉ AMÉRICO"
      );
      setPosicaoMarca(config.dipMarcaDaguaPosicao || "DIAGONAL_CENTRAL");
      setOpacidadeMarca(config.dipMarcaDaguaOpacidade ?? 22);
      setReguaAtiva(config.dipReguaEscalaAtiva !== false);
      setUrlBooktek5(config.urlScannerBooktek5 || "http://192.168.1.50");
      setFatorOmniscan(config.fatorCalibracaoOmniscan || "1.000");
      setFatorBooktek5(config.fatorCalibracaoBooktek5 || "1.000");
      setFatorCzur(config.fatorCalibracaoCzur || "1.000");
    }
  }, [config]);

  async function handleSalvarPadraoDip() {
    setSalvando(true);
    try {
      const ok = await onSalvarConfig({
        dipMarcaDaguaAtiva: marcaAtiva,
        dipMarcaDaguaTexto: textoMarca,
        dipMarcaDaguaPosicao: posicaoMarca,
        dipMarcaDaguaOpacidade: opacidadeMarca,
        dipReguaEscalaAtiva: reguaAtiva,
        urlScannerBooktek5: urlBooktek5,
        fatorCalibracaoOmniscan: fatorOmniscan,
        fatorCalibracaoBooktek5: fatorBooktek5,
        fatorCalibracaoCzur: fatorCzur,
      });
      if (ok) {
        setCacheBust((c) => c + 1);
      }
    } finally {
      setSalvando(false);
    }
  }

  async function handleUploadLogo(file: File | undefined) {
    if (!file) return;
    setEnviandoLogo(true);
    try {
      const res = await enviarLogoMarcaDaguaDip(file);
      toast.success(res.mensagem);
      setCacheBust((c) => c + 1);
      await onRecarregar();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao enviar logotipo PNG.");
    } finally {
      setEnviandoLogo(false);
    }
  }

  async function handleRestaurarLogo() {
    setEnviandoLogo(true);
    try {
      const res = await restaurarLogoPadraoMarcaDaguaDip();
      toast.success(res.mensagem);
      setCacheBust((c) => c + 1);
      await onRecarregar();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao restaurar brasão.");
    } finally {
      setEnviandoLogo(false);
    }
  }

  const urlPrevia = urlPreviaVisualDip({
    opacidade: opacidadeMarca,
    posicao: posicaoMarca,
    texto: textoMarca,
    reguaAtiva,
    marcaAtiva,
    cacheBust,
  });

  const possuiLogoCustom =
    dadosDips?.possuiLogoCustomizada ?? config?.possuiLogoCustomizada ?? false;

  return (
    <div className="space-y-6">
      <input
        ref={logoInputRef}
        type="file"
        accept="image/png,image/webp,image/jpeg"
        className="hidden"
        onChange={(e) => {
          handleUploadLogo(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {/* Aviso de Preservação OAIS (Matriz AIP Limpa vs. Derivada DIP Carimbada) */}
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-4xl">
          <p className="text-sm font-bold text-emerald-950 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" />
            Preservação Intacta (OAIS / RDC-Arq): Matriz Original 100% Limpa no AIP · Marca d&apos;Água e Escala Apenas no DIP
          </p>
          <p className="text-xs text-emerald-900/90 leading-relaxed">
            Seguindo as boas práticas internacionais de preservação digital, os arquivos mestres capturados das
            digitalizadoras (<strong>SIP / AIP</strong>) permanecem <strong>intactos e sem pixels cobertos</strong>.
            A <strong>Marca d&apos;Água Institucional da FCJA</strong> e a{" "}
            <strong>Faixa Externa com Régua Gráfica Calibrada (cm/mm) + Dimensões Reais</strong> são aplicadas
            exclusivamente nos pacotes e cópias de difusão (<strong>DIP</strong>).
          </p>
        </div>
      </div>

      {/* Painel Duplo: Controles de Marca d'Água/Calibração + Prévia Ao Vivo */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border bg-white p-6 shadow-sm space-y-6">
          <div className="border-b pb-4">
            <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Stamp className="h-5 w-5 text-blue-600" />
              Configuração da Marca d&apos;Água Institucional FCJA & Escala Gráfica Externa (DIP)
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Personalize o carimbo de difusão pública e os fatores ópticos de calibração das 3 digitalizadoras.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/40 p-3.5">
              <Checkbox
                checked={marcaAtiva}
                onCheckedChange={(v) => setMarcaAtiva(v === true)}
                disabled={!temPermissaoArquivista}
                className="mt-0.5"
              />
              <div>
                <span className="block text-xs font-bold text-slate-900">
                  Aplicar Marca d&apos;Água Institucional FCJA
                </span>
                <span className="block text-[11px] text-slate-600">
                  Estampa o brasão/logotipo translúcido + texto + protocolo NUP nas derivadas DIP.
                </span>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
              <Checkbox
                checked={reguaAtiva}
                onCheckedChange={(v) => setReguaAtiva(v === true)}
                disabled={!temPermissaoArquivista}
                className="mt-0.5"
              />
              <div>
                <span className="block text-xs font-bold text-slate-900">
                  Faixa Externa com Régua 1:1 (cm/mm) & Tamanho Real
                </span>
                <span className="block text-[11px] text-slate-600">
                  Adiciona rodapé técnico externo calibrado via DPI sem cobrir 1 único pixel do original.
                </span>
              </div>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Texto Institucional da Marca d&apos;Água</Label>
              <Input
                value={textoMarca}
                onChange={(e) => setTextoMarca(e.target.value)}
                disabled={!temPermissaoArquivista}
                placeholder="ACERVO FCJA — FUNDAÇÃO CASA DE JOSÉ AMÉRICO"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Posicionamento da Marca d&apos;Água</Label>
              <Select
                value={posicaoMarca}
                onValueChange={setPosicaoMarca}
                disabled={!temPermissaoArquivista}
              >
                <SelectTrigger className="bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="DIAGONAL_CENTRAL">
                    Diagonal Central + Brasão FCJA
                  </SelectItem>
                  <SelectItem value="RODAPE_DIREITO">
                    Canto Inferior Direito (Discreto)
                  </SelectItem>
                  <SelectItem value="MOSAICO">
                    Mosaico Repetido (Alta Proteção Autoral)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Opacidade ({opacidadeMarca}% — Recomendado: 15% a 28%)</Label>
              <div className="flex items-center gap-3 pt-1">
                <input
                  type="range"
                  min={8}
                  max={65}
                  value={opacidadeMarca}
                  onChange={(e) => setOpacidadeMarca(Number(e.target.value))}
                  disabled={!temPermissaoArquivista}
                  className="w-full accent-blue-600 cursor-pointer"
                />
                <span className="w-11 text-right font-mono text-xs font-bold text-blue-700">
                  {opacidadeMarca}%
                </span>
              </div>
            </div>
          </div>

          {/* Upload de Brasão/Logo PNG Customizado */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-slate-800">
                Brasão / Logotipo Institucional (PNG com fundo transparente)
              </p>
              <p className="text-[11px] text-slate-600">
                Status atual:{" "}
                <strong>
                  {possuiLogoCustom
                    ? "Logotipo PNG customizado da FCJA ativo"
                    : "Selo vetorial institucional padrão da FCJA ativo"}
                </strong>
              </p>
            </div>
            {temPermissaoArquivista && (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={enviandoLogo}
                  onClick={() => logoInputRef.current?.click()}
                  className="gap-1.5 bg-white text-xs"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-blue-600" />
                  Enviar PNG da FCJA
                </Button>
                {possuiLogoCustom && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={enviandoLogo}
                    onClick={handleRestaurarLogo}
                    className="gap-1 text-xs text-slate-600"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Usar Padrão
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Calibração Óptica 1:1 das 3 Digitalizadoras */}
          <div className="border-t pt-4 space-y-3">
            <div className="flex items-center gap-2">
              <Ruler className="h-4 w-4 text-indigo-600" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                Calibração Óptica 1:1 das Digitalizadoras (Substitui a Régua Física na Mesa)
              </h4>
            </div>
            <p className="text-xs text-slate-600">
              Fator <code>1.000</code> utiliza o DPI óptico nativo gravado no cabeçalho TIFF/PDF da máquina.
              Ajuste apenas se a altura focal de câmera planetária apresentar desvio milimétrico.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs">IP BookTEK 5 (Scan2Net)</Label>
                <Input
                  value={urlBooktek5}
                  onChange={(e) => setUrlBooktek5(e.target.value)}
                  disabled={!temPermissaoArquivista}
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Fator OmniScan 12</Label>
                <Input
                  value={fatorOmniscan}
                  onChange={(e) => setFatorOmniscan(e.target.value)}
                  disabled={!temPermissaoArquivista}
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Fator BookTEK 5</Label>
                <Input
                  value={fatorBooktek5}
                  onChange={(e) => setFatorBooktek5(e.target.value)}
                  disabled={!temPermissaoArquivista}
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Fator Scanner CZUR</Label>
                <Input
                  value={fatorCzur}
                  onChange={(e) => setFatorCzur(e.target.value)}
                  disabled={!temPermissaoArquivista}
                  className="font-mono text-xs"
                />
              </div>
            </div>
          </div>

          {temPermissaoArquivista && (
            <div className="flex justify-end border-t pt-4">
              <Button
                type="button"
                variant="brand"
                disabled={salvando}
                onClick={handleSalvarPadraoDip}
                className="gap-2"
              >
                <CheckCircle2 className="h-4 w-4" />
                {salvando
                  ? "Salvando Padrão DIP..."
                  : "Salvar Padrão de Marca d'Água & Calibração"}
              </Button>
            </div>
          )}
        </div>

        {/* Coluna Direita: Simulador Ao Vivo da Cópia DIP */}
        <div className="lg:col-span-5 rounded-2xl border bg-slate-900 text-white p-5 shadow-sm flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-blue-300">
                Simulador Visual Ao Vivo (A4 · 21,0 × 29,7 cm)
              </span>
              <h4 className="text-sm font-semibold text-white">
                Prévia da Derivada de Difusão (DIP)
              </h4>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCacheBust((c) => c + 1)}
              className="h-7 border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700 text-xs gap-1"
            >
              <RefreshCw className="h-3 w-3" /> Atualizar Prévia
            </Button>
          </div>

          <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 flex items-center justify-center min-h-[380px]">
            <img
              src={urlPrevia}
              alt="Pré-visualização do pacote DIP com Marca d'Água FCJA e Régua Gráfica Calibrada"
              className="max-h-[430px] w-auto rounded shadow-lg border border-slate-700"
            />
          </div>

          <p className="text-[11px] text-slate-300 leading-relaxed">
            Observe no rodapé da prévia a <strong>Faixa Técnica Externa</strong>: a régua milimetrada
            de <code>0 a 5 cm</code> é desenhada matematicamente na proporção exata do DPI do documento,
            exibindo as dimensões reais sem sobrepor o texto histórico.
          </p>
        </div>
      </div>

      {/* Lista de Pacotes SIP/AIP Prontos para Geração de Pacote DIP Carimbado (.zip) */}
      <div className="rounded-2xl border bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">
              Geração e Download de Pacotes DIP Carimbados (.zip para Difusão / AtoM)
            </h3>
            <p className="text-xs text-muted-foreground">
              Gere pacotes completos de difusão (<code>FCJA-DIP-AAAA-NNNN.zip</code>) a partir de qualquer
              pacote recolhido, aplicando Marca d&apos;Água FCJA e Escala Física Real em todos os PDFs e imagens.
            </p>
          </div>
          {dadosDips && (
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
              Storage Service (:8000):{" "}
              <strong>
                {dadosDips.storageServiceOnline
                  ? `${dadosDips.dipsRemotosStorageService.length} DIP(s) remoto(s)`
                  : "Modo Local Ativo"}
              </strong>
            </span>
          )}
        </div>

        {pacotesSip.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            Nenhum pacote SIP/AIP gerado ainda. Construa um pacote na aba 1 ou baixe cópias DIP individuais
            diretamente na Ficha Diplomática de qualquer documento do acervo.
          </p>
        ) : (
          <div className="divide-y rounded-xl border">
            {pacotesSip.map((p) => {
              const codigoDip = p.codigoSip.includes("-SIP-")
                ? p.codigoSip.replace("-SIP-", "-DIP-")
                : `${p.codigoSip}_DIP`;
              const processandoEste = gerandoDipId === p.id;
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-4 p-4 hover:bg-slate-50/70"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                        {codigoDip}
                      </span>
                      <span className="text-sm font-semibold text-slate-900">{p.titulo}</span>
                      {p.dipGerado && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" /> DIP Pronto
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      Origem: <code>{p.codigoSip}</code> · {p.quantidadeDocumentos} objeto(s) ·{" "}
                      {p.aipUuid ? `AIP UUID: ${p.aipUuid.slice(0, 16)}...` : `Status: ${p.statusSip}`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {p.dipGerado && (
                      <a
                        href={urlDownloadPacoteDip(p.id, false)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Baixar {codigoDip}.zip
                      </a>
                    )}
                    {temPermissaoArquivista && (
                      <Button
                        type="button"
                        size="sm"
                        variant={p.dipGerado ? "outline" : "brand"}
                        disabled={processandoEste}
                        onClick={() => onGerarEBaixarDip(p.id)}
                        className="gap-1.5 text-xs"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {processandoEste
                          ? "Estampando DIP..."
                          : p.dipGerado
                          ? "Regenerar DIP c/ Marca Atual"
                          : "Gerar & Baixar DIP c/ Marca d'Água"}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

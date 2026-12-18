import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  GitBranch,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Shuffle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Doc } from "@/components/ged/data";
import { urlExportarPlanilhaApendice1Cq } from "@/lib/quadro-arranjo-api";
import {
  aplicarControleQualidadeLote,
  atualizarEtapaOrdemDigitalih,
  buscarEstatisticasCq,
  criarOrdemDigitalih,
  listarOrdensDigitalih,
  PERFIS_QUADRO2_FALLBACK,
  type EstatisticasControleQualidade,
  type OrdemDigitalizacaoItem,
} from "@/lib/digitalih-workflow-api";

interface PainelDigitalihWorkflowCqProps {
  aberto: boolean;
  onFechar: () => void;
  acervo: Doc[];
  podeEditar: boolean;
}

const ROTULOS_ETAPA: Record<string, { texto: string; cor: string }> = {
  RECEBIDO_DIGITALIH: { texto: "1. Recebido no Digitalih", cor: "bg-sky-100 text-sky-900 border-sky-200" },
  DEVOLVIDO_SETOR_ORIGEM: { texto: "Devolvido ao Setor (Triagem)", cor: "bg-red-100 text-red-900 border-red-200" },
  EM_PREPARACAO: { texto: "2. Preparação / EPIs / Escâner", cor: "bg-amber-100 text-amber-900 border-amber-200" },
  EM_DIGITALIZACAO: { texto: "3. Em Digitalização", cor: "bg-indigo-100 text-indigo-900 border-indigo-200" },
  EM_CONTROLE_QUALIDADE: { texto: "4. Em Controle de Qualidade", cor: "bg-purple-100 text-purple-900 border-purple-200" },
  CAPTURADO_SIGAD: { texto: "5. Capturado no SIGAD", cor: "bg-teal-100 text-teal-900 border-teal-200" },
  DEVOLVIDO_ORIGINAIS: { texto: "6. Originais Devolvidos", cor: "bg-emerald-100 text-emerald-900 border-emerald-200" },
};

const PROXIMA_ETAPA: Record<string, { codigo: string; rotulo: string } | undefined> = {
  RECEBIDO_DIGITALIH: { codigo: "EM_PREPARACAO", rotulo: "Iniciar Preparação (EPIs/Maquinário)" },
  EM_PREPARACAO: { codigo: "EM_DIGITALIZACAO", rotulo: "Enviar para Digitalização" },
  EM_DIGITALIZACAO: { codigo: "EM_CONTROLE_QUALIDADE", rotulo: "Enviar para Controle de Qualidade" },
  EM_CONTROLE_QUALIDADE: { codigo: "CAPTURADO_SIGAD", rotulo: "Confirmar Captura no SIGAD" },
  CAPTURADO_SIGAD: { codigo: "DEVOLVIDO_ORIGINAIS", rotulo: "Registrar Devolução dos Originais" },
};

export function PainelDigitalihWorkflowCq({
  aberto,
  onFechar,
  acervo,
  podeEditar,
}: PainelDigitalihWorkflowCqProps) {
  const [aba, setAba] = useState<"ordens" | "cq">("ordens");

  // Estado: Ordens Digitalih (Quadro 1 & Figura 1)
  const [ordens, setOrdens] = useState<OrdemDigitalizacaoItem[]>([]);
  const [scanners, setScanners] = useState<string[]>([
    "Zeutschel OmniScan 12 (Planetário Alta Definição)",
    "Image Access BookTEK 5 (Scan2Net — Planetário)",
    "CZUR Planetary Scanner (Portátil)",
    "Escâner de Negativos Fotográficos e Diapositivos (3000 DPI)",
  ]);
  const [carregandoOrdens, setCarregandoOrdens] = useState(false);
  const [mostrarFormOrdem, setMostrarFormOrdem] = useState(false);
  const [salvandoOrdem, setSalvandoOrdem] = useState(false);

  // Formulário Nova Ordem (Quadro 1)
  const [tituloConjunto, setTituloConjunto] = useState("");
  const [setorOrigem, setSetorOrigem] = useState("Gerência de Documentação e Arquivo (GEDA)");
  const [solicitante, setSolicitante] = useState("");
  const [quantidadeItens, setQuantidadeItens] = useState("");
  const [suportePredominante, setSuportePredominante] = useState("Papel / Documentos Avulsos");
  const [prioridade, setPrioridade] = useState("NORMAL");
  const [criterioPriorizacao, setCriterioPriorizacao] = useState(
    "Demanda de acesso, valor informacional e estado de conservação"
  );
  const [localAcomodacao, setLocalAcomodacao] = useState("Estante 01 — Digitalih (Ordem de chegada)");
  const [possuiOrgPrevia, setPossuiOrgPrevia] = useState(true);
  const [higienizado, setHigienizado] = useState(true);
  const [motivoTriagem, setMotivoTriagem] = useState("");
  const [scannerSel, setScannerSel] = useState("Zeutschel OmniScan 12 (Planetário Alta Definição)");
  const [perfilQ2Plan, setPerfilQ2Plan] = useState("TEXTO_IMPRESSO_COR");
  const [aplicarOcr, setAplicarOcr] = useState(true);
  const [obsOrdem, setObsOrdem] = useState("");

  // Estado: Central de Controle de Qualidade em Lote / Amostragem (Seção 6 & Quadro 5)
  const [statsCq, setStatsCq] = useState<EstatisticasControleQualidade | null>(null);
  const [filtroCq, setFiltroCq] = useState<string>("PENDENTE_CQ");
  const [selecionadosCq, setSelecionadosCq] = useState<string[]>([]);
  const [obsLoteCq, setObsLoteCq] = useState("");
  const [resolucaoLoteCq, setResolucaoLoteCq] = useState("");
  const [aplicandoLote, setAplicandoLote] = useState(false);

  const carregarDados = useCallback(async () => {
    setCarregandoOrdens(true);
    try {
      const [respOrdens, respStats] = await Promise.all([
        listarOrdensDigitalih(),
        buscarEstatisticasCq(),
      ]);
      setOrdens(respOrdens.ordens || []);
      if (respOrdens.scannersDisponiveis?.length) {
        setScanners(respOrdens.scannersDisponiveis);
      }
      setStatsCq(respStats);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao carregar dados do Digitalih.");
    } finally {
      setCarregandoOrdens(false);
    }
  }, []);

  useEffect(() => {
    if (aberto) {
      carregarDados();
    }
  }, [aberto, carregarDados]);

  const docsFiltradosCq = useMemo(() => {
    if (filtroCq === "TODOS") return acervo;
    return acervo.filter((d) => (d.statusCq || "PENDENTE_CQ") === filtroCq);
  }, [acervo, filtroCq]);

  async function handleCriarOrdem(e: React.FormEvent) {
    e.preventDefault();
    if (!tituloConjunto.trim()) {
      toast.error("Informe o título do conjunto documental.");
      return;
    }
    setSalvandoOrdem(true);
    try {
      const resp = await criarOrdemDigitalih({
        tituloConjunto: tituloConjunto.trim(),
        setorOrigem: setorOrigem.trim(),
        solicitante: solicitante.trim(),
        quantidadeItens: quantidadeItens.trim(),
        suportePredominante,
        prioridade,
        criterioPriorizacao,
        localAcomodacao,
        possuiOrganizacaoPrevia: possuiOrgPrevia,
        higienizadoDesmetalizado: higienizado,
        motivoDevolucaoTriagem: motivoTriagem.trim(),
        scannerSelecionado: scannerSel,
        perfilQuadro2Planejado: perfilQ2Plan,
        aplicarOcrDerivadas: aplicarOcr,
        observacoes: obsOrdem.trim(),
      });
      toast.success(
        resp.ordem.statusEtapa === "DEVOLVIDO_SETOR_ORIGEM"
          ? `Ordem ${resp.ordem.codigoOrdem} registrada como DEVOLVIDA AO SETOR DE ORIGEM (Triagem Figura 1).`
          : `Ordem ${resp.ordem.codigoOrdem} recebida e acomodada no Digitalih!`
      );
      setTituloConjunto("");
      setQuantidadeItens("");
      setMotivoTriagem("");
      setObsOrdem("");
      setMostrarFormOrdem(false);
      await carregarDados();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao criar ordem de digitalização.");
    } finally {
      setSalvandoOrdem(false);
    }
  }

  async function handleAvancarEtapa(ordem: OrdemDigitalizacaoItem, novaEtapa: string) {
    try {
      await atualizarEtapaOrdemDigitalih(ordem.id, {
        statusEtapa: novaEtapa,
        integridadeOriginalVerificada:
          novaEtapa === "EM_PREPARACAO" ? true : ordem.integridadeOriginalVerificada,
        episVerificados: novaEtapa === "EM_DIGITALIZACAO" ? true : ordem.episVerificados,
        maquinarioVerificado: novaEtapa === "EM_DIGITALIZACAO" ? true : ordem.maquinarioVerificado,
        integridadeDevolucaoConferida:
          novaEtapa === "DEVOLVIDO_ORIGINAIS" ? true : ordem.integridadeDevolucaoConferida,
      });
      toast.success(`Ordem ${ordem.codigoOrdem} atualizada para ${ROTULOS_ETAPA[novaEtapa]?.texto || novaEtapa}.`);
      await carregarDados();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Falha ao atualizar etapa.");
    }
  }

  async function handleToggleCheckOrdem(
    ordem: OrdemDigitalizacaoItem,
    campo: "episVerificados" | "maquinarioVerificado" | "integridadeOriginalVerificada"
  ) {
    try {
      await atualizarEtapaOrdemDigitalih(ordem.id, {
        statusEtapa: ordem.statusEtapa,
        [campo]: !ordem[campo],
        notaEtapa: `Checklist operacional (${campo}) atualizado.`,
      });
      await carregarDados();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Falha ao atualizar checklist.");
    }
  }

  function imprimirReciboOrdem(ordem: OrdemDigitalizacaoItem) {
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/>
      <title>Formulário de Solicitação e Devolução Digitalih — ${ordem.codigoOrdem}</title>
      <style>
        body { font-family: Arial, sans-serif; margin: 32px; color: #0f172a; font-size: 12px; }
        h1 { font-size: 16px; margin-bottom: 4px; text-transform: uppercase; }
        h2 { font-size: 13px; margin-top: 18px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
        table { width: 100%; border-collapse: collapse; margin-top: 8px; }
        td, th { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
        th { background: #f1f5f9; width: 28%; }
        .assinaturas { display: flex; justify-content: space-between; margin-top: 48px; gap: 32px; }
        .assinaturas div { flex: 1; text-align: center; border-top: 1px solid #334155; padding-top: 6px; }
      </style></head><body>
      <h1>Fundação Casa de José Américo — Laboratório Digitalih (GONGD / GEDA)</h1>
      <p><strong>Formulário de Solicitação, Recebimento e Devolução de Digitalização (Quadro 1 — Diretrizes FCJA)</strong></p>
      <table>
        <tr><th>Código da Ordem</th><td><strong>${ordem.codigoOrdem}</strong></td></tr>
        <tr><th>Conjunto Documental</th><td>${ordem.tituloConjunto}</td></tr>
        <tr><th>Setor de Origem / Solicitante</th><td>${ordem.setorOrigem} — ${ordem.solicitante}</td></tr>
        <tr><th>Quantidade / Suporte</th><td>${ordem.quantidadeItens || "—"} · ${ordem.suportePredominante}</td></tr>
        <tr><th>Prioridade &amp; Critério</th><td>${ordem.prioridade} — ${ordem.criterioPriorizacao}</td></tr>
        <tr><th>Local de Acomodação (Digitalih)</th><td>${ordem.localAcomodacao}</td></tr>
        <tr><th>Recebido por / Data</th><td>${ordem.recebidoPor} em ${ordem.dataRecebimento}</td></tr>
        <tr><th>Triagem Inicial (Figura 1)</th><td>Organização prévia: ${ordem.possuiOrganizacaoPrevia ? "SIM" : "NÃO"} · Higienizado/Desmetalizado: ${ordem.higienizadoDesmetalizado ? "SIM" : "NÃO"}</td></tr>
        <tr><th>Escâner / Perfil Quadro 2</th><td>${ordem.scannerSelecionado} · ${ordem.perfilQuadro2Planejado}</td></tr>
        <tr><th>Checklist Operacional</th><td>Integridade: ${ordem.integridadeOriginalVerificada ? "OK" : "Pendente"} · EPIs: ${ordem.episVerificados ? "OK" : "Pendente"} · Maquinário: ${ordem.maquinarioVerificado ? "OK" : "Pendente"} · OCR Derivadas: ${ordem.aplicarOcrDerivadas ? "SIM" : "NÃO"}</td></tr>
        <tr><th>Etapa Atual</th><td><strong>${ROTULOS_ETAPA[ordem.statusEtapa]?.texto || ordem.statusEtapa}</strong></td></tr>
        <tr><th>Devolução dos Originais</th><td>${ordem.dataDevolucao ? `Devolvido por ${ordem.devolvidoPor} em ${ordem.dataDevolucao} (Integridade física conferida)` : "Aguardando devolução ao setor de origem"}</td></tr>
      </table>
      <div class="assinaturas">
        <div>Responsável pelo Recebimento (Digitalih)<br/>${ordem.recebidoPor}</div>
        <div>Responsável pela Entrega / Devolução (Setor de Origem)<br/>${ordem.solicitante || "________________________"}</div>
      </div>
      </body></html>`;
    const win = window.open("", "_blank", "width=850,height=700");
    if (win) {
      win.document.write(html);
      win.document.close();
      win.print();
    }
  }

  function selecionarAmostraAleatoria(percentual: number) {
    if (docsFiltradosCq.length === 0) return;
    const qtd = Math.max(1, Math.ceil((docsFiltradosCq.length * percentual) / 100));
    const embaralhado = [...docsFiltradosCq].sort(() => Math.random() - 0.5);
    const ids = embaralhado.slice(0, qtd).map((d) => d.id);
    setSelecionadosCq(ids);
    toast.info(`Amostra aleatória de ${ids.length} documento(s) (${percentual}%) selecionada para inspeção.`);
  }

  async function handleAplicarLoteCq(novoStatus: "APROVADO_CQ" | "REPROVADO_RECAPTURA") {
    if (selecionadosCq.length === 0) {
      toast.error("Selecione ao menos um documento ou gere uma amostra.");
      return;
    }
    setAplicandoLote(true);
    try {
      const resp = await aplicarControleQualidadeLote({
        documentoIds: selecionadosCq,
        statusCq: novoStatus,
        observacoesCq: obsLoteCq.trim(),
        resolucaoCq: resolucaoLoteCq.trim(),
      });
      toast.success(
        `${resp.totalAtualizados} documento(s) atualizado(s) como ${
          novoStatus === "APROVADO_CQ" ? "APROVADO no CQ" : "REPROVADO / RECAPTURA"
        }.`
      );
      setSelecionadosCq([]);
      setObsLoteCq("");
      setResolucaoLoteCq("");
      window.dispatchEvent(new CustomEvent("fcja-acervo-atualizado"));
      await carregarDados();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao aplicar CQ em lote.");
    } finally {
      setAplicandoLote(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <GitBranch className="h-5 w-5 text-indigo-600" />
            Laboratório Digitalih — Fluxo de Digitalização (Quadro 1) &amp; Controle de Qualidade (Quadro 5)
          </DialogTitle>
          <DialogDescription>
            Diretrizes para Digitalização de Documentos da FCJA: recebimento, triagem obrigatória, preparo/EPIs,
            devolução de originais, amostragem de Controle de Qualidade e indicadores de melhoria contínua.
          </DialogDescription>
        </DialogHeader>

        {/* Sub-abas */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant={aba === "ordens" ? "default" : "outline"}
              onClick={() => setAba("ordens")}
              className="gap-1.5"
            >
              <GitBranch className="h-4 w-4" />
              Ordens Digitalih (Quadro 1 · {ordens.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={aba === "cq" ? "default" : "outline"}
              onClick={() => setAba("cq")}
              className="gap-1.5"
            >
              <ClipboardCheck className="h-4 w-4" />
              Central CQ &amp; Amostragem (Quadro 5 · {statsCq?.totais.pendentes ?? 0} pendentes)
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={urlExportarPlanilhaApendice1Cq()}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              Planilha Apêndice 1 + Quadro 3 (.xlsx)
            </a>
            <Button type="button" size="sm" variant="ghost" onClick={carregarDados} disabled={carregandoOrdens}>
              <RefreshCw className={`h-4 w-4 ${carregandoOrdens ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>

        {/* ABA 1: ORDENS DE DIGITALIZAÇÃO (QUADRO 1 & FIGURA 1) */}
        {aba === "ordens" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600">
                Controle formal do ciclo físico-digital no Digitalih (Recebimento → Triagem → Preparo/EPIs →
                Digitalização → CQ → Captura → Devolução dos Originais).
              </p>
              {podeEditar && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setMostrarFormOrdem((v) => !v)}
                  className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  <Plus className="h-4 w-4" />
                  {mostrarFormOrdem ? "Fechar Formulário" : "Nova Solicitação / Recebimento"}
                </Button>
              )}
            </div>

            {mostrarFormOrdem && podeEditar && (
              <form
                onSubmit={handleCriarOrdem}
                className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3 text-xs"
              >
                <p className="font-bold text-indigo-950">
                  Formulário de Solicitação e Recebimento de Digitalização (Quadro 1 &amp; Figura 1)
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2 space-y-1">
                    <Label className="text-xs">Conjunto Documental / Caixa / Dossiê *</Label>
                    <Input
                      value={tituloConjunto}
                      onChange={(e) => setTituloConjunto(e.target.value)}
                      placeholder="Ex: Correspondência Política JAA — Caixa 04 (1930–1934)"
                      className="bg-white h-8 text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Quantidade de Itens / Folhas</Label>
                    <Input
                      value={quantidadeItens}
                      onChange={(e) => setQuantidadeItens(e.target.value)}
                      placeholder="Ex: 1 caixa / 120 fls."
                      className="bg-white h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Setor de Origem</Label>
                    <Input
                      value={setorOrigem}
                      onChange={(e) => setSetorOrigem(e.target.value)}
                      className="bg-white h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Solicitante</Label>
                    <Input
                      value={solicitante}
                      onChange={(e) => setSolicitante(e.target.value)}
                      placeholder="Nome do solicitante / núcleo"
                      className="bg-white h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Local de Acomodação (Digitalih)</Label>
                    <Input
                      value={localAcomodacao}
                      onChange={(e) => setLocalAcomodacao(e.target.value)}
                      className="bg-white h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Prioridade (Seção 2.2)</Label>
                    <Select value={prioridade} onValueChange={setPrioridade}>
                      <SelectTrigger className="bg-white h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="URGENTE">Urgente (Risco de perda / Empréstimo)</SelectItem>
                        <SelectItem value="ALTA">Alta (Grande demanda de acesso)</SelectItem>
                        <SelectItem value="NORMAL">Normal (Fluxo regular)</SelectItem>
                        <SelectItem value="PROGRAMADA">Programada</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Escâner Selecionado (Quadro 1)</Label>
                    <Select value={scannerSel} onValueChange={setScannerSel}>
                      <SelectTrigger className="bg-white h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {scanners.map((sc) => (
                          <SelectItem key={sc} value={sc}>
                            {sc}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Perfil de Matriz Planejado (Quadro 2)</Label>
                    <Select value={perfilQ2Plan} onValueChange={setPerfilQ2Plan}>
                      <SelectTrigger className="bg-white h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PERFIS_QUADRO2_FALLBACK.map((p) => (
                          <SelectItem key={p.codigo} value={p.codigo}>
                            {p.rotulo}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Critério de Priorização</Label>
                    <Input
                      value={criterioPriorizacao}
                      onChange={(e) => setCriterioPriorizacao(e.target.value)}
                      className="bg-white h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Suporte Predominante</Label>
                    <Input
                      value={suportePredominante}
                      onChange={(e) => setSuportePredominante(e.target.value)}
                      className="bg-white h-8 text-xs"
                    />
                  </div>
                </div>

                {/* Losango de Decisão — Figura 1 */}
                <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-3 space-y-2">
                  <p className="font-bold text-amber-950">
                    Triagem Obrigatória (Figura 1): Há organização prévia? Estão higienizados e desmetalizados?
                  </p>
                  <div className="flex flex-wrap gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <Checkbox
                        checked={possuiOrgPrevia}
                        onCheckedChange={(v) => setPossuiOrgPrevia(v === true)}
                      />
                      <span>Organização prévia (PCD + metadados de descrição)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <Checkbox
                        checked={higienizado}
                        onCheckedChange={(v) => setHigienizado(v === true)}
                      />
                      <span>Originais higienizados e desmetalizados</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <Checkbox
                        checked={aplicarOcr}
                        onCheckedChange={(v) => setAplicarOcr(v === true)}
                      />
                      <span>Aplicar OCR (Ocerização) nas derivadas de acesso</span>
                    </label>
                  </div>
                  {(!possuiOrgPrevia || !higienizado) && (
                    <div className="rounded-md border border-red-300 bg-red-50 p-2 text-red-900 space-y-1">
                      <p className="font-bold flex items-center gap-1">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Triagem NÃO atendida — conforme Figura 1, a ordem será registrada como &quot;Devolvido ao Setor de Origem&quot;.
                      </p>
                      <Input
                        value={motivoTriagem}
                        onChange={(e) => setMotivoTriagem(e.target.value)}
                        placeholder="Descreva o motivo da devolução ao setor de origem..."
                        className="bg-white h-7 text-xs"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Observações</Label>
                  <Textarea
                    rows={2}
                    value={obsOrdem}
                    onChange={(e) => setObsOrdem(e.target.value)}
                    placeholder="Observações sobre fragilidade, adaptações de captura ou prazo..."
                    className="bg-white text-xs"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setMostrarFormOrdem(false)}>
                    Cancelar
                  </Button>
                  <Button type="submit" size="sm" disabled={salvandoOrdem} className="bg-indigo-600 text-white">
                    Registrar Recebimento no Digitalih
                  </Button>
                </div>
              </form>
            )}

            {/* Lista de Ordens */}
            {ordens.length === 0 ? (
              <div className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">
                Nenhuma ordem de digitalização registrada ainda. Clique em <strong>Nova Solicitação / Recebimento</strong> para iniciar o fluxo do Quadro 1.
              </div>
            ) : (
              <div className="space-y-3">
                {ordens.map((ord) => {
                  const badge = ROTULOS_ETAPA[ord.statusEtapa] || {
                    texto: ord.statusEtapa,
                    cor: "bg-slate-100 text-slate-800 border-slate-200",
                  };
                  const prox = PROXIMA_ETAPA[ord.statusEtapa];
                  return (
                    <div key={ord.id} className="rounded-xl border bg-white p-3.5 space-y-2.5 text-xs shadow-sm">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-indigo-700">{ord.codigoOrdem}</span>
                            <span className="font-semibold text-slate-900">{ord.tituloConjunto}</span>
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cor}`}>
                              {badge.texto}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                              Prioridade: {ord.prioridade}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-600">
                            <strong>Origem:</strong> {ord.setorOrigem} · <strong>Acomodação:</strong> {ord.localAcomodacao} ·{" "}
                            <strong>Escâner:</strong> {ord.scannerSelecionado}
                          </p>
                          {ord.motivoDevolucaoTriagem && (
                            <p className="mt-1 text-red-700 font-medium">
                              Triagem: {ord.motivoDevolucaoTriagem}
                            </p>
                          )}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => imprimirReciboOrdem(ord)}
                          className="h-7 gap-1 text-xs"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Termo / Recibo
                        </Button>
                      </div>

                      {/* Checklists do Quadro 1 */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <Checkbox
                              checked={ord.integridadeOriginalVerificada}
                              disabled={!podeEditar}
                              onCheckedChange={() =>
                                handleToggleCheckOrdem(ord, "integridadeOriginalVerificada")
                              }
                            />
                            <span>Integridade do Original</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <Checkbox
                              checked={ord.episVerificados}
                              disabled={!podeEditar}
                              onCheckedChange={() => handleToggleCheckOrdem(ord, "episVerificados")}
                            />
                            <span>EPIs Verificados</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <Checkbox
                              checked={ord.maquinarioVerificado}
                              disabled={!podeEditar}
                              onCheckedChange={() => handleToggleCheckOrdem(ord, "maquinarioVerificado")}
                            />
                            <span>Maquinário Verificado</span>
                          </label>
                        </div>

                        {podeEditar && (
                          <div className="flex flex-wrap items-center gap-2">
                            {ord.statusEtapa === "DEVOLVIDO_SETOR_ORIGEM" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  atualizarEtapaOrdemDigitalih(ord.id, {
                                    statusEtapa: "RECEBIDO_DIGITALIH",
                                    possuiOrganizacaoPrevia: true,
                                    higienizadoDesmetalizado: true,
                                    motivoDevolucaoTriagem: "",
                                    notaEtapa: "Retornou regularizado do setor de origem.",
                                  }).then(carregarDados)
                                }
                                className="h-7 gap-1 text-xs"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Re-receber Regularizado
                              </Button>
                            )}
                            {prox && (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => handleAvancarEtapa(ord, prox.codigo)}
                                className="h-7 text-xs bg-indigo-600 hover:bg-indigo-700 text-white"
                              >
                                {prox.rotulo}
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ABA 2: CENTRAL DE CONTROLE DE QUALIDADE EM LOTE & AMOSTRAGEM (SEÇÃO 6) */}
        {aba === "cq" && (
          <div className="space-y-4 text-xs">
            {/* Cards KPI */}
            {statsCq && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                <div className="rounded-lg border bg-slate-50 p-3">
                  <p className="text-slate-500">Pendentes CQ</p>
                  <p className="text-xl font-bold text-slate-900">{statsCq.totais.pendentes}</p>
                </div>
                <div className="rounded-lg border bg-emerald-50 p-3">
                  <p className="text-emerald-700">Aprovados CQ</p>
                  <p className="text-xl font-bold text-emerald-900">{statsCq.totais.aprovados}</p>
                </div>
                <div className="rounded-lg border bg-red-50 p-3">
                  <p className="text-red-700">Recaptura</p>
                  <p className="text-xl font-bold text-red-900">{statsCq.totais.reprovadosRecaptura}</p>
                </div>
                <div className="rounded-lg border bg-indigo-50 p-3">
                  <p className="text-indigo-700">Taxa de Aprovação</p>
                  <p className="text-xl font-bold text-indigo-900">{statsCq.taxaAprovacaoPercentual}%</p>
                </div>
                <div className="rounded-lg border bg-amber-50 p-3">
                  <p className="text-amber-800">Alertas Quadro 2</p>
                  <p className="text-xl font-bold text-amber-950">{statsCq.totais.alertaQuadro2}</p>
                </div>
              </div>
            )}

            {/* Ranking de Não Conformidades — Melhoria Contínua (Seção 6, pág. 20) */}
            {statsCq && statsCq.rankingFalhasQuadro5.some((r) => r.ocorrencias > 0) && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-2">
                <p className="font-bold text-amber-950 flex items-center gap-1.5">
                  <BarChart3 className="h-4 w-4 text-amber-700" />
                  Indicadores de Não Conformidade (Quadro 5 — Base para Melhoria Contínua)
                </p>
                <div className="flex flex-wrap gap-2">
                  {statsCq.rankingFalhasQuadro5
                    .filter((r) => r.ocorrencias > 0)
                    .map((r) => (
                      <span
                        key={r.chave}
                        className="rounded-md border border-amber-300 bg-white px-2 py-1 font-medium text-amber-950"
                      >
                        {r.titulo}: <strong>{r.ocorrencias}</strong>
                      </span>
                    ))}
                </div>
              </div>
            )}

            {/* Barra de Filtros + Amostragem Estatística */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-slate-50 p-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Select value={filtroCq} onValueChange={(v) => { setFiltroCq(v); setSelecionadosCq([]); }}>
                  <SelectTrigger className="bg-white h-8 w-48 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PENDENTE_CQ">Pendentes de CQ</SelectItem>
                    <SelectItem value="REPROVADO_RECAPTURA">Reprovados / Recaptura</SelectItem>
                    <SelectItem value="APROVADO_CQ">Aprovados no CQ</SelectItem>
                    <SelectItem value="TODOS">Todos os Documentos</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => selecionarAmostraAleatoria(10)}
                  className="h-8 gap-1 text-xs bg-white"
                >
                  <Shuffle className="h-3.5 w-3.5 text-indigo-600" />
                  Amostra 10%
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => selecionarAmostraAleatoria(25)}
                  className="h-8 gap-1 text-xs bg-white"
                >
                  <Shuffle className="h-3.5 w-3.5 text-indigo-600" />
                  Amostra 25%
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setSelecionadosCq(
                      selecionadosCq.length === docsFiltradosCq.length
                        ? []
                        : docsFiltradosCq.map((d) => d.id)
                    )
                  }
                  className="h-8 text-xs bg-white"
                >
                  {selecionadosCq.length === docsFiltradosCq.length && docsFiltradosCq.length > 0
                    ? "Desmarcar Todos"
                    : `Selecionar Todos (${docsFiltradosCq.length})`}
                </Button>
              </div>
              <span className="font-semibold text-indigo-900">
                {selecionadosCq.length} selecionado(s)
              </span>
            </div>

            {/* Lista de Documentos para CQ em Lote */}
            <div className="max-h-56 overflow-y-auto rounded-lg border divide-y">
              {docsFiltradosCq.length === 0 ? (
                <p className="p-6 text-center text-slate-500">
                  Nenhum documento encontrado para o filtro selecionado.
                </p>
              ) : (
                docsFiltradosCq.map((d) => {
                  const marcado = selecionadosCq.includes(d.id);
                  return (
                    <label
                      key={d.id}
                      className={`flex items-center justify-between gap-3 px-3 py-2 cursor-pointer hover:bg-slate-50 ${
                        marcado ? "bg-indigo-50/60" : ""
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Checkbox
                          checked={marcado}
                          onCheckedChange={() =>
                            setSelecionadosCq((prev) =>
                              prev.includes(d.id) ? prev.filter((x) => x !== d.id) : [...prev, d.id]
                            )
                          }
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{d.nome}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {d.codearqReferencia || d.numeroProtocolo || d.sigla} ·{" "}
                            {d.resolucaoDpi ? `${d.resolucaoDpi} DPI` : "S/DPI"} · {d.modoCor || d.ext.toUpperCase()}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          d.conformidadeQuadro2 === "CONFORME"
                            ? "bg-emerald-100 text-emerald-800"
                            : d.conformidadeQuadro2 === "ALERTA_TECNICO"
                            ? "bg-amber-100 text-amber-900"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {d.conformidadeQuadro2 || "PENDENTE"}
                      </span>
                    </label>
                  );
                })
              )}
            </div>

            {/* Ações em Lote */}
            {podeEditar && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-3 space-y-2.5">
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Observação do Lote / Amostra (Apêndice 1)</Label>
                    <Input
                      value={obsLoteCq}
                      onChange={(e) => setObsLoteCq(e.target.value)}
                      placeholder="Ex: Lote inspecionado por amostragem de 25% conforme Quadro 5..."
                      className="bg-white h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Resolução / Ação Corretiva Registrada (Seção 6)</Label>
                    <Input
                      value={resolucaoLoteCq}
                      onChange={(e) => setResolucaoLoteCq(e.target.value)}
                      placeholder="Ex: Recaptura concluída após recalibração do foco/iluminação..."
                      className="bg-white h-8 text-xs"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={aplicandoLote || selecionadosCq.length === 0}
                    onClick={() => handleAplicarLoteCq("REPROVADO_RECAPTURA")}
                    className="border-red-200 text-red-700 hover:bg-red-50"
                  >
                    Reprovar / Recaptura ({selecionadosCq.length})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={aplicandoLote || selecionadosCq.length === 0}
                    onClick={() => handleAplicarLoteCq("APROVADO_CQ")}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Aprovar Lote / Amostra ({selecionadosCq.length})
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

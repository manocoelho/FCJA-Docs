import { useState, useEffect } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  FolderTree,
  Sliders,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Doc } from "@/components/ged/data";
import {
  CRITERIOS_QUADRO5_PADRAO,
  salvarControleQualidadeDocumento,
  urlExportarPlanilhaApendice1Cq,
} from "@/lib/quadro-arranjo-api";

interface SecaoControleQualidadeQuadrosFcjaProps {
  doc: Doc;
  podeAvaliarCq: boolean;
}

export function SecaoControleQualidadeQuadrosFcja({
  doc,
  podeAvaliarCq,
}: SecaoControleQualidadeQuadrosFcjaProps) {
  const [painelCqAberto, setPainelCqAberto] = useState(false);
  const [statusCqLocal, setStatusCqLocal] = useState(doc.statusCq || "PENDENTE_CQ");
  const [checklist, setChecklist] = useState<Record<string, string>>({});
  const [obsCq, setObsCq] = useState(doc.observacoesCq || "");
  const [resolucaoCq, setResolucaoCq] = useState(doc.resolucaoCq || "");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    setStatusCqLocal(doc.statusCq || "PENDENTE_CQ");
    setObsCq(doc.observacoesCq || "");
    setResolucaoCq(doc.resolucaoCq || "");
    const base: Record<string, string> = {};
    for (const c of CRITERIOS_QUADRO5_PADRAO) {
      base[c.chave] = doc.checklistCq?.[c.chave] || "CONFORME";
    }
    setChecklist(base);
  }, [doc]);

  async function submeterParecerCq(novoStatus: "APROVADO_CQ" | "REPROVADO_RECAPTURA") {
    setSalvando(true);
    try {
      const resp = await salvarControleQualidadeDocumento(doc.id, {
        statusCq: novoStatus,
        checklist,
        observacoesCq: obsCq,
        resolucaoCq,
      });
      setStatusCqLocal(resp.statusCq);
      toast.success(
        novoStatus === "APROVADO_CQ"
          ? "Representante digital APROVADO no Controle de Qualidade (Quadro 5 FCJA)!"
          : "Documento marcado para RECAPTURA no Controle de Qualidade."
      );
      setPainelCqAberto(false);
      window.dispatchEvent(new CustomEvent("fcja-acervo-atualizado"));
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Falha ao registrar Controle de Qualidade.");
    } finally {
      setSalvando(false);
    }
  }

  function alternarValorCriterio(chave: string) {
    if (!podeAvaliarCq) return;
    setChecklist((prev) => {
      const atual = prev[chave] || "CONFORME";
      const prox =
        atual === "CONFORME"
          ? "NAO_CONFORME"
          : atual === "NAO_CONFORME"
          ? "PENDENTE"
          : "CONFORME";
      return { ...prev, [chave]: prox };
    });
  }

  return (
    <section className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-4 space-y-4 text-xs">
      {/* Cabeçalho: Diretrizes de Digitalização FCJA (Quadros 2, 3, 4 e 5) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FolderTree className="h-4 w-4 text-indigo-600" />
          <h4 className="font-bold uppercase tracking-wider text-indigo-950">
            Diretrizes FCJA (Digitalih): Arranjo CODEARQ, Quadros 2–4 &amp; Controle de Qualidade (Quadro 5)
          </h4>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {doc.conformidadeQuadro2 === "CONFORME" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
              <CheckCircle2 className="h-3 w-3" /> Matriz Conforme Quadro 2
            </span>
          )}
          {doc.conformidadeQuadro2 === "ALERTA_TECNICO" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
              <AlertTriangle className="h-3 w-3" /> Atenção ao Quadro 2 (DPI / Formato)
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              statusCqLocal === "APROVADO_CQ"
                ? "bg-emerald-600 text-white"
                : statusCqLocal === "REPROVADO_RECAPTURA"
                ? "bg-red-600 text-white"
                : "bg-slate-200 text-slate-800"
            }`}
          >
            <ClipboardCheck className="h-3 w-3" />
            {statusCqLocal === "APROVADO_CQ"
              ? "CQ Aprovado"
              : statusCqLocal === "REPROVADO_RECAPTURA"
              ? "Recaptura Solicitada"
              : "CQ Pendente"}
          </span>
        </div>
      </div>

      {/* Bloco 1: Quadro de Arranjo NOBRADE & Metadados Descritivos (Quadro 4) */}
      <div className="rounded-lg border border-slate-200 bg-white p-3 grid gap-2.5 sm:grid-cols-3">
        <div>
          <p className="text-muted-foreground">Unidade Custodiadora &amp; Nível NOBRADE</p>
          <p className="mt-0.5 font-semibold text-slate-900">
            {doc.unidadeInformacao || "ARQUIVO"} · {doc.nivelDescricao || "Item"}
          </p>
        </div>
        <div className="sm:col-span-2">
          <p className="text-muted-foreground">CODEARQ / Identificador no Plano de Classificação</p>
          <p className="mt-0.5 font-mono font-bold text-indigo-800 break-all">
            {doc.codearqReferencia || doc.sigla || "Não vinculado ao Quadro de Arranjo"}
          </p>
          {doc.caminhoArranjo && (
            <p className="text-[11px] text-slate-600">{doc.caminhoArranjo}</p>
          )}
        </div>

        <div>
          <p className="text-muted-foreground">Data(s) do Documento Original (Quadro 4)</p>
          <p className="mt-0.5 font-semibold text-slate-900">
            {doc.dataDocumentoOriginal || String(doc.ano)}
          </p>
        </div>
        <div className="sm:col-span-2">
          <p className="text-muted-foreground">Pontos de Acesso / Palavras-chave (3 a 5 termos)</p>
          <p className="mt-0.5 font-medium text-slate-900">
            {doc.pontosAcesso && doc.pontosAcesso !== "000"
              ? doc.pontosAcesso
              : "000 (Não informado — Nota 7 Diretrizes FCJA)"}
          </p>
        </div>

        <div>
          <p className="text-muted-foreground">Estado de Conservação &amp; Preparo</p>
          <p className="mt-0.5 font-medium text-slate-800">
            {doc.estadoConservacao || "Bom"} ·{" "}
            {doc.higienizadoDesmetalizado !== false
              ? "Higienizado/Desmetalizado"
              : "Sem registro de preparo"}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Direitos Autorais (Lei 9.610/98)</p>
          <p className="mt-0.5 font-medium text-slate-800">
            {doc.direitosAutorais || "Custódia FCJA — Lei nº 9.610/1998"}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Local da Digitalização</p>
          <p className="mt-0.5 font-medium text-slate-800">
            {doc.localDigitalizacao || "Laboratório Digitalih / GONGD / GEDA — FCJA"}
          </p>
        </div>

        <div>
          <p className="text-muted-foreground">Localização Física (Sala / Estante / Caixa / Capilha)</p>
          <p className="mt-0.5 font-medium text-slate-800">
            {doc.localizacaoFisica || "Não informada"}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Localização Digital &amp; Acesso Físico</p>
          <p className="mt-0.5 font-medium text-slate-800 truncate" title={doc.url || ""}>
            {doc.acessoFisicoPermitido === "VEDADO_SUBSTITUICAO_DIGITAL"
              ? "Acesso físico vedado (usar digital)"
              : doc.acessoFisicoPermitido === "RESTRITO_CONSERVACAO"
              ? "Acesso físico restrito (conservação)"
              : "Acesso físico permitido (com supervisão)"}
            {doc.relacoes && doc.relacoes.length > 0
              ? ` · ${doc.relacoes.length} unidade(s) relacionada(s)`
              : ""}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Perfil de Matriz (Quadro 2) &amp; Observação</p>
          <p className="mt-0.5 font-medium text-slate-800">
            {doc.perfilQuadro2 || "Padrão automático"}
            {doc.observacaoDescritiva ? ` — ${doc.observacaoDescritiva}` : ""}
          </p>
        </div>
      </div>

      {/* Bloco 2: Metadados Técnicos Completos da Matriz/Derivada (Quadro 3 — 18 itens) */}
      <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
        <p className="font-bold text-slate-700 flex items-center gap-1.5">
          <Sliders className="h-3.5 w-3.5 text-blue-600" />
          Metadados Técnicos do Representante Digital (Quadro 3 das Diretrizes FCJA)
        </p>
        <div className="grid gap-2.5 sm:grid-cols-3">
          <div>
            <p className="text-muted-foreground">Modo &amp; Profundidade de Cor</p>
            <p className="mt-0.5 font-medium text-slate-900">
              {doc.modoCor || "—"} {doc.profundidadeCor ? `· ${doc.profundidadeCor}` : ""}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Resolução, Pixels &amp; Compressão</p>
            <p className="mt-0.5 font-medium text-slate-900">
              {doc.resolucaoDpi ? `${doc.resolucaoDpi} DPI` : "—"}
              {doc.larguraPx && doc.alturaPx ? ` · ${doc.larguraPx}×${doc.alturaPx} px` : ""}
              {doc.compressaoMatriz ? ` · ${doc.compressaoMatriz}` : ""}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Sistema de Iluminação &amp; Perfil ICC</p>
            <p className="mt-0.5 font-medium text-slate-900">
              {doc.sistemaIluminacao || "Iluminação Planetária LED (Digitalih)"}
              {doc.perfilCorIcc ? ` · ${doc.perfilCorIcc}` : ""}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Software de Captura &amp; S.O.</p>
            <p className="mt-0.5 font-medium text-slate-900">
              {doc.softwareCaptura || "Estação Web SIGAD FCJA"}{" "}
              {doc.sistemaOperacionalCaptura ? `(${doc.sistemaOperacionalCaptura})` : ""}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Derivada: Modificação &amp; Responsável</p>
            <p className="mt-0.5 font-medium text-slate-900">
              {doc.dataModificacaoDerivada
                ? `${doc.dataModificacaoDerivada} · ${doc.responsavelModificacaoDerivada || "Sistema"}`
                : "Matriz intacta (sem derivada modificada)"}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Software de Processamento (Derivadas)</p>
            <p className="mt-0.5 font-medium text-slate-900">
              {doc.softwareProcessamentoImagem || "N/A (Matriz sem tratamento — Obs. 2)"}
            </p>
          </div>
        </div>
      </div>

      {/* Barra de Ações do Controle de Qualidade (Quadro 5 + Apêndice 1) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="text-[11px] text-slate-600">
          {doc.responsavelCq ? (
            <>
              Inspecionado por <strong>{doc.responsavelCq}</strong> em {doc.dataCq}
              {doc.observacoesCq ? ` — "${doc.observacoesCq}"` : ""}
            </>
          ) : (
            "Aguardando inspeção formal dos 12 itens do Quadro 5 (Controle de Qualidade da Imagem)."
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={urlExportarPlanilhaApendice1Cq()}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            Planilha Apêndice 1 (.xlsx)
          </a>
          {podeAvaliarCq && (
            <Button
              type="button"
              size="sm"
              variant={painelCqAberto ? "default" : "outline"}
              onClick={() => setPainelCqAberto((v) => !v)}
              className="h-7 gap-1 text-xs bg-white text-slate-800 hover:bg-slate-100"
            >
              <ClipboardCheck className="h-3.5 w-3.5 text-indigo-600" />
              {painelCqAberto ? "Ocultar Checklist CQ" : "Realizar Controle de Qualidade (Quadro 5)"}
            </Button>
          )}
        </div>
      </div>

      {/* Checklist Interativo dos 12 Itens do Quadro 5 (pág. 20) */}
      {painelCqAberto && podeAvaliarCq && (
        <div className="rounded-xl border border-indigo-300 bg-white p-4 space-y-3">
          <p className="font-bold text-indigo-950">
            Checklist de Controle de Qualidade — Quadro 5 &amp; Apêndice 1 (Clique para alternar cada critério)
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {CRITERIOS_QUADRO5_PADRAO.map((crit) => {
              const st = checklist[crit.chave] || "CONFORME";
              return (
                <button
                  key={crit.chave}
                  type="button"
                  onClick={() => alternarValorCriterio(crit.chave)}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                    st === "CONFORME"
                      ? "border-emerald-200 bg-emerald-50/60 text-emerald-950"
                      : st === "NAO_CONFORME"
                      ? "border-red-200 bg-red-50/70 text-red-950"
                      : "border-amber-200 bg-amber-50/60 text-amber-950"
                  }`}
                  title={crit.definicao}
                >
                  <span className="font-medium">{crit.titulo}</span>
                  <span className="font-mono text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white/90 border">
                    {st === "CONFORME" ? "Conforme" : st === "NAO_CONFORME" ? "Não Conforme" : "Pendente"}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1">
            <span className="font-semibold text-slate-700">Observações Gerais (12ª Coluna Apêndice 1)</span>
            <Textarea
              rows={2}
              value={obsCq}
              onChange={(e) => setObsCq(e.target.value)}
              placeholder="Registre observações técnicas ou motivo de recaptura, se houver..."
              className="text-xs"
            />
          </div>

          <div className="space-y-1">
            <span className="font-semibold text-slate-700">
              Registro Formal da Resolução / Ação Corretiva (Seção 6 — Melhoria Contínua)
            </span>
            <Textarea
              rows={2}
              value={resolucaoCq}
              onChange={(e) => setResolucaoCq(e.target.value)}
              placeholder="Ex: Reenquadrado e recapturado a 300 DPI com margem preta de 0,2 cm após ajuste do escâner..."
              className="text-xs"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={salvando}
              onClick={() => submeterParecerCq("REPROVADO_RECAPTURA")}
              className="border-red-200 text-red-700 hover:bg-red-50"
            >
              Reprovar / Solicitar Recaptura
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={salvando}
              onClick={() => submeterParecerCq("APROVADO_CQ")}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
              Aprovar Controle de Qualidade
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

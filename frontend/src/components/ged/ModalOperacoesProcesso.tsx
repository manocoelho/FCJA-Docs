import { useEffect, useState } from "react";
import {
  BookCopy,
  FileOutput,
  GitMerge,
  History,
  Scissors,
  Unlink,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import type { DossieItem } from "@/lib/pcd-dossie-api";

interface ModalOperacoesProcessoProps {
  dossie: DossieItem | null;
  todosDossies: DossieItem[];
  onFechar: () => void;
  onAbrirNovoVolume: (dossieId: string, termoEncerramento: string) => Promise<boolean>;
  onAnexarOuApensar: (
    dossiePrincipalId: string,
    dossieAlvoId: string,
    tipoOperacao: "ANEXACAO" | "APENSACAO",
    justificativa: string
  ) => Promise<boolean>;
  onDesapensar: (dossieApensadoId: string, justificativa: string) => Promise<boolean>;
  onDesentranhar: (
    dossieId: string,
    idsDocumentos: string[],
    justificativa: string
  ) => Promise<boolean>;
  onDesmembrar: (
    dossieOrigemId: string,
    idsDocumentos: string[],
    tituloNovoProcesso: string,
    justificativa: string
  ) => Promise<boolean>;
}

export function ModalOperacoesProcesso({
  dossie,
  todosDossies,
  onFechar,
  onAbrirNovoVolume,
  onAnexarOuApensar,
  onDesapensar,
  onDesentranhar,
  onDesmembrar,
}: ModalOperacoesProcessoProps) {
  const [aba, setAba] = useState<"volumes" | "vinculos" | "pecas" | "termos">("volumes");

  // 1. Volumes (5.4.4 a 5.4.9)
  const [termoVolume, setTermoVolume] = useState("");
  const [processando, setProcessando] = useState(false);

  // 2. Anexação (EPROC4), Apensação (EPROC5) e Desapensação (EPROC6)
  const [tipoJuntadaProc, setTipoJuntadaProc] = useState<"APENSACAO" | "ANEXACAO">("APENSACAO");
  const [dossieAlvoId, setDossieAlvoId] = useState("");
  const [justVinculoProc, setJustVinculoProc] = useState("");
  const [justDesapensar, setJustDesapensar] = useState("");

  // 3. Desentranhamento (EPROC7) e Desmembramento (EPROC8)
  const [modoPecas, setModoPecas] = useState<"DESENTRANHAMENTO" | "DESMEMBRAMENTO">(
    "DESENTRANHAMENTO"
  );
  const [pecasMarcadas, setPecasMarcadas] = useState<string[]>([]);
  const [tituloNovoProc, setTituloNovoProc] = useState("");
  const [justPecas, setJustPecas] = useState("");

  useEffect(() => {
    if (dossie) {
      setAba("volumes");
      setTermoVolume("");
      setDossieAlvoId("");
      setJustVinculoProc("");
      setJustDesapensar("");
      setPecasMarcadas([]);
      setTituloNovoProc("");
      setJustPecas("");
    }
  }, [dossie]);

  if (!dossie) return null;

  const volumes = dossie.volumes || [];
  const termos = dossie.historicoOperacoes || [];
  const candidatosVinculo = todosDossies.filter(
    (x) =>
      x.id !== dossie.id &&
      x.tipoVinculoProcesso !== "ANEXADO" &&
      x.id !== dossie.processoPrincipalId
  );

  async function confirmarNovoVolume() {
    if (!dossie) return;
    setProcessando(true);
    try {
      const ok = await onAbrirNovoVolume(dossie.id, termoVolume.trim());
      if (ok) onFechar();
    } finally {
      setProcessando(false);
    }
  }

  async function confirmarAnexarApensar() {
    if (!dossie) return;
    if (!dossieAlvoId) {
      toast.error("Selecione o processo/dossiê acessório.");
      return;
    }
    setProcessando(true);
    try {
      const ok = await onAnexarOuApensar(
        dossie.id,
        dossieAlvoId,
        tipoJuntadaProc,
        justVinculoProc.trim()
      );
      if (ok) onFechar();
    } finally {
      setProcessando(false);
    }
  }

  async function confirmarDesapensar() {
    if (!dossie) return;
    setProcessando(true);
    try {
      const ok = await onDesapensar(dossie.id, justDesapensar.trim());
      if (ok) onFechar();
    } finally {
      setProcessando(false);
    }
  }

  async function confirmarOperacaoPecas() {
    if (!dossie) return;
    if (pecasMarcadas.length === 0) {
      toast.error("Marque ao menos uma peça do processo.");
      return;
    }
    setProcessando(true);
    try {
      const ok =
        modoPecas === "DESENTRANHAMENTO"
          ? await onDesentranhar(dossie.id, pecasMarcadas, justPecas.trim())
          : await onDesmembrar(
              dossie.id,
              pecasMarcadas,
              tituloNovoProc.trim(),
              justPecas.trim()
            );
      if (ok) onFechar();
    } finally {
      setProcessando(false);
    }
  }

  return (
    <Dialog open={dossie !== null} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-purple-100 px-2.5 py-0.5 font-mono text-xs font-bold text-purple-800">
              {dossie.codigoDossie}
            </span>
            <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
              Volume Atual: Vol. {dossie.volumeAtual}
            </span>
            {dossie.tipoVinculoProcesso && (
              <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
                {dossie.tipoVinculoProcesso} a {dossie.codigoProcessoPrincipal}
              </span>
            )}
          </div>
          <DialogTitle className="mt-1">
            Gestão de Volumes e Operações de Processo — {dossie.titulo}
          </DialogTitle>
          <DialogDescription>
            Requisitos Obrigatórios do Capítulo 5 do e-ARQ Brasil v2: Controle de Volumes (
            <code>5.4.4</code> a <code>5.4.9</code>) e Eventos Procedimentais{" "}
            <code>EPROC4</code> a <code>EPROC8</code>.
          </DialogDescription>
        </DialogHeader>

        {/* Navegação interna */}
        <div className="flex flex-wrap gap-2 border-b pb-3">
          <Button
            type="button"
            size="sm"
            variant={aba === "volumes" ? "default" : "outline"}
            onClick={() => setAba("volumes")}
            className="gap-1.5 text-xs"
          >
            <BookCopy className="h-3.5 w-3.5" />
            1. Volumes ({volumes.length || dossie.volumeAtual})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={aba === "vinculos" ? "default" : "outline"}
            onClick={() => setAba("vinculos")}
            className="gap-1.5 text-xs"
          >
            <GitMerge className="h-3.5 w-3.5" />
            2. Anexação / Apensação (EPROC4–6)
          </Button>
          <Button
            type="button"
            size="sm"
            variant={aba === "pecas" ? "default" : "outline"}
            onClick={() => setAba("pecas")}
            className="gap-1.5 text-xs"
          >
            <Scissors className="h-3.5 w-3.5" />
            3. Desentranhar / Desmembrar (EPROC7–8)
          </Button>
          <Button
            type="button"
            size="sm"
            variant={aba === "termos" ? "default" : "outline"}
            onClick={() => setAba("termos")}
            className="gap-1.5 text-xs"
          >
            <History className="h-3.5 w-3.5" />
            4. Termos Emitidos ({termos.length})
          </Button>
        </div>

        {/* ABA 1: VOLUMES */}
        {aba === "volumes" && (
          <div className="space-y-4 text-sm">
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Volumes Constituídos nesta Unidade de Arquivamento
              </p>
              <div className="space-y-2 max-h-52 overflow-y-auto">
                {volumes.map((v) => (
                  <div
                    key={v.numero}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900">Volume {v.numero}</span> ·{" "}
                      <span className="text-slate-600">
                        Aberto em {v.dataAbertura}{" "}
                        {v.dataEncerramento ? `· Encerrado em ${v.dataEncerramento}` : ""}
                      </span>
                      {v.termoEncerramento && (
                        <p className="mt-1 text-[11px] text-slate-600 italic">
                          &ldquo;{v.termoEncerramento}&rdquo;
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-white border px-2 py-0.5 font-mono text-[11px]">
                        {v.quantidadePecas ?? 0} peça(s)
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          v.status === "ABERTO"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {v.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {dossie.statusDossie === "ABERTO" && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3">
                <p className="text-xs font-bold text-blue-950">
                  Encerrar Volume {dossie.volumeAtual} e Abrir Volume {dossie.volumeAtual + 1} (e-ARQ 5.4.4 a 5.4.9)
                </p>
                <p className="text-xs text-blue-800">
                  Ao abrir o próximo volume, o <strong>Volume {dossie.volumeAtual}</strong> será
                  automaticamente encerrado e bloqueado contra novas juntadas, passando todas as
                  novas peças a ingressar no <strong>Volume {dossie.volumeAtual + 1}</strong>.
                </p>
                <div className="space-y-1">
                  <Label className="text-xs">Nota / Termo de Encerramento do Volume Atual</Label>
                  <Textarea
                    rows={2}
                    value={termoVolume}
                    onChange={(e) => setTermoVolume(e.target.value)}
                    placeholder={`Ex: Encerra-se o Volume ${dossie.volumeAtual} por atingir o limite físico/lógico de peças, abrindo-se imediatamente o Volume ${dossie.volumeAtual + 1}...`}
                    className="bg-white text-xs resize-none"
                  />
                </div>
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    disabled={processando}
                    onClick={confirmarNovoVolume}
                  >
                    Encerrar Vol. {dossie.volumeAtual} e Abrir Vol. {dossie.volumeAtual + 1}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ABA 2: ANEXAÇÃO (EPROC4), APENSAÇÃO (EPROC5) E DESAPENSAÇÃO (EPROC6) */}
        {aba === "vinculos" && (
          <div className="space-y-4 text-sm">
            {dossie.tipoVinculoProcesso === "APENSADO" && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
                <p className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
                  <Unlink className="h-4 w-4 text-amber-700" />
                  Desapensação de Processo (Evento EPROC6 — Requisito 5.3.6)
                </p>
                <p className="text-xs text-amber-900">
                  Esta unidade está provisoriamente <strong>APENSADA</strong> ao processo principal{" "}
                  <code className="font-mono font-bold">{dossie.codigoProcessoPrincipal}</code>.
                </p>
                <Textarea
                  rows={2}
                  value={justDesapensar}
                  onChange={(e) => setJustDesapensar(e.target.value)}
                  placeholder="Informe a justificativa formal para emitir o Termo de Desapensação (mínimo 8 caracteres)..."
                  className="bg-white text-xs resize-none"
                />
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={processando}
                    onClick={confirmarDesapensar}
                  >
                    Emitir Termo de Desapensação (EPROC6)
                  </Button>
                </div>
              </div>
            )}

            {dossie.unidadesVinculadas && dossie.unidadesVinculadas.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                <p className="text-xs font-bold text-slate-700">
                  Processos Vinculados a este Processo Principal:
                </p>
                {dossie.unidadesVinculadas.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between rounded bg-white px-3 py-1.5 text-xs border"
                  >
                    <span>
                      <strong className="font-mono text-blue-700">{u.codigoDossie}</strong> —{" "}
                      {u.titulo}
                    </span>
                    <span className="rounded bg-purple-100 px-2 py-0.5 font-mono text-[10px] font-bold text-purple-800">
                      {u.tipoVinculo}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {dossie.statusDossie === "ABERTO" && (
              <div className="rounded-xl border border-purple-200 bg-purple-50/40 p-4 space-y-3">
                <p className="text-xs font-bold text-purple-950">
                  Vincular Outro Processo a este Processo Principal (EPROC4 / EPROC5 — Req. 5.3.5)
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Modalidade de Juntada entre Processos</Label>
                    <Select
                      value={tipoJuntadaProc}
                      onValueChange={(v) => setTipoJuntadaProc(v as "APENSACAO" | "ANEXACAO")}
                    >
                      <SelectTrigger className="bg-white text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="APENSACAO">
                          Apensação Provisória (EPROC5 — permite desapensar depois)
                        </SelectItem>
                        <SelectItem value="ANEXACAO">
                          Anexação Definitiva (EPROC4 — união permanente e irreversível)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Processo Acessório a Vincular</Label>
                    <Select value={dossieAlvoId} onValueChange={setDossieAlvoId}>
                      <SelectTrigger className="bg-white text-xs [&>span]:truncate">
                        <SelectValue placeholder="Selecione o processo/dossiê..." />
                      </SelectTrigger>
                      <SelectContent>
                        {candidatosVinculo.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.codigoDossie} — {c.titulo}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">
                    Justificativa Formal <span className="text-red-500">*</span>
                  </Label>
                  <Textarea
                    rows={2}
                    value={justVinculoProc}
                    onChange={(e) => setJustVinculoProc(e.target.value)}
                    placeholder="Fundamente a correlação orgânica para Anexação (EPROC4) ou Apensação (EPROC5)..."
                    className="bg-white text-xs resize-none"
                  />
                </div>
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    disabled={processando || candidatosVinculo.length === 0}
                    onClick={confirmarAnexarApensar}
                  >
                    Confirmar {tipoJuntadaProc === "ANEXACAO" ? "Anexação (EPROC4)" : "Apensação (EPROC5)"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ABA 3: DESENTRANHAMENTO (EPROC7) E DESMEMBRAMENTO (EPROC8) */}
        {aba === "pecas" && (
          <div className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setModoPecas("DESENTRANHAMENTO")}
                className={`rounded-xl border p-3 text-left text-xs transition-all ${
                  modoPecas === "DESENTRANHAMENTO"
                    ? "border-amber-400 bg-amber-50 ring-1 ring-amber-300"
                    : "border-slate-200 bg-white"
                }`}
              >
                <p className="font-bold text-slate-900 flex items-center gap-1.5">
                  <FileOutput className="h-3.5 w-3.5 text-amber-700" />
                  Desentranhamento Formal (EPROC7 — Req. 5.3.7)
                </p>
                <p className="mt-1 text-slate-600">
                  Retira a(s) peça(s) selecionada(s) deixando Termo de Desentranhamento no processo
                  e retornando-as a Documento Avulso.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setModoPecas("DESMEMBRAMENTO")}
                className={`rounded-xl border p-3 text-left text-xs transition-all ${
                  modoPecas === "DESMEMBRAMENTO"
                    ? "border-blue-400 bg-blue-50 ring-1 ring-blue-300"
                    : "border-slate-200 bg-white"
                }`}
              >
                <p className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Scissors className="h-3.5 w-3.5 text-blue-700" />
                  Desmembramento em Novo Processo (EPROC8 — Req. 5.3.8)
                </p>
                <p className="mt-1 text-slate-600">
                  Separa a(s) peça(s) selecionada(s) para abrir automaticamente um novo
                  Processo/Dossiê autônomo vinculado por proveniência.
                </p>
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 p-3 max-h-48 overflow-y-auto space-y-1.5">
              {dossie.documentos.length === 0 ? (
                <p className="text-xs text-slate-400 italic text-center py-4">
                  Este processo não possui peças juntadas no momento.
                </p>
              ) : (
                dossie.documentos.map((peca, idx) => {
                  const marcado = pecasMarcadas.includes(peca.id);
                  return (
                    <label
                      key={peca.id}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg p-2 text-xs hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Checkbox
                          checked={marcado}
                          onCheckedChange={(v) =>
                            setPecasMarcadas((prev) =>
                              v ? [...prev, peca.id] : prev.filter((id) => id !== peca.id)
                            )
                          }
                        />
                        <span className="truncate">
                          <strong className="font-mono text-blue-700">
                            Peça #{idx + 1} [{peca.numeroProtocolo || peca.id.slice(0, 6)}]
                          </strong>{" "}
                          {peca.nome}
                        </span>
                      </div>
                      <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px]">
                        Vol. {peca.numeroVolume || 1}
                      </span>
                    </label>
                  );
                })
              )}
            </div>

            {modoPecas === "DESMEMBRAMENTO" && (
              <div className="space-y-1">
                <Label className="text-xs">
                  Título do Novo Processo/Dossiê Autônomo a Constituir{" "}
                  <span className="text-red-500">*</span>
                </Label>
                <Input
                  value={tituloNovoProc}
                  onChange={(e) => setTituloNovoProc(e.target.value)}
                  placeholder="Ex: Dossiê Desmembrado — Análise Técnica Complementar"
                  className="text-xs"
                />
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs">
                Justificativa Formal para o Termo ({modoPecas === "DESENTRANHAMENTO" ? "EPROC7" : "EPROC8"}){" "}
                <span className="text-red-500">*</span>
              </Label>
              <Textarea
                rows={2}
                value={justPecas}
                onChange={(e) => setJustPecas(e.target.value)}
                placeholder="Informe a fundamentação arquivística/administrativa (mínimo 8 caracteres)..."
                className="text-xs resize-none"
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                disabled={processando || pecasMarcadas.length === 0}
                onClick={confirmarOperacaoPecas}
              >
                {modoPecas === "DESENTRANHAMENTO"
                  ? `Emitir Termo de Desentranhamento (${pecasMarcadas.length} peça)`
                  : `Desmembrar e Abrir Novo Processo (${pecasMarcadas.length} peça)`}
              </Button>
            </div>
          </div>
        )}

        {/* ABA 4: LIVRO DE TERMOS PROCEDIMENTAIS */}
        {aba === "termos" && (
          <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
            {termos.length === 0 ? (
              <p className="py-8 text-center text-slate-400">
                Nenhum termo procedimental (abertura de volume, anexação, apensação,
                desentranhamento ou desmembramento) emitido ainda nesta unidade.
              </p>
            ) : (
              termos.map((t) => (
                <div
                  key={t.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-blue-100 px-2 py-0.5 font-mono text-[10px] font-bold text-blue-800">
                      {t.codigoEvento}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {t.dataHora} · {t.responsavel}
                    </span>
                  </div>
                  <p className="font-semibold text-slate-900">{t.rotulo}</p>
                  <p className="text-slate-600">Justificativa: {t.justificativa}</p>
                </div>
              ))
            )}
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onFechar}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

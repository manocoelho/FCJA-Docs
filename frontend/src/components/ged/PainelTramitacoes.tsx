import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Inbox,
  RefreshCw,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import type { Doc } from "@/components/ged/data";
import type { DossieItem } from "@/lib/pcd-dossie-api";
import { rotuloPapelSigad } from "@/lib/auth";
import {
  buscarAgentesTramitacao,
  buscarTramitacoes,
  enviarTramitacao,
  receberOuConcluirTramitacao,
  type AgenteTramitacaoItem,
  type TramitacaoItem,
} from "@/lib/governanca-p3-api";

interface PainelTramitacoesProps {
  acervo: Doc[];
  dossies: DossieItem[];
}

export function PainelTramitacoes({ acervo, dossies }: PainelTramitacoesProps) {
  const [tramitacoes, setTramitacoes] = useState<TramitacaoItem[]>([]);
  const [agentes, setAgentes] = useState<AgenteTramitacaoItem[]>([]);
  const [filtroStatus, setFiltroStatus] = useState("TODOS");
  const [carregando, setCarregando] = useState(false);

  // Modal Nova Tramitação
  const [modalNova, setModalNova] = useState(false);
  const [entidadeTipo, setEntidadeTipo] = useState<"DOCUMENTO" | "DOSSIE">("DOCUMENTO");
  const [entidadeId, setEntidadeId] = useState("");
  const [destinatarioLogin, setDestinatarioLogin] = useState("");
  const [prioridade, setPrioridade] = useState<"NORMAL" | "URGENTE">("NORMAL");
  const [despacho, setDespacho] = useState("");
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [lista, ags] = await Promise.all([
        buscarTramitacoes({ statusTramitacao: filtroStatus }),
        buscarAgentesTramitacao(),
      ]);
      setTramitacoes(lista);
      setAgentes(ags);
    } catch {
      toast.error("Erro ao carregar tramitações internas");
    } finally {
      setCarregando(false);
    }
  }, [filtroStatus]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function submeterNovaTramitacao(e: React.FormEvent) {
    e.preventDefault();
    if (!entidadeId || !destinatarioLogin) {
      toast.error("Selecione o item e o agente destinatário.");
      return;
    }
    setEnviando(true);
    try {
      const res = await enviarTramitacao({
        entidade_tipo: entidadeTipo,
        entidade_id: entidadeId,
        destinatario_login: destinatarioLogin,
        despacho: despacho.trim(),
        prioridade,
      });
      toast.success(res.mensagem);
      setModalNova(false);
      setEntidadeId("");
      setDespacho("");
      await carregar();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro ao enviar tramitação";
      toast.error("Falha na tramitação", { description: msg });
    } finally {
      setEnviando(false);
    }
  }

  async function atualizarStatus(id: string, status: "RECEBIDO" | "CONCLUIDO") {
    try {
      const res = await receberOuConcluirTramitacao(
        id,
        status,
        status === "RECEBIDO"
          ? "Recebimento e ciência registrados no SIGAD (EPROC10)."
          : "Trâmite concluído pelo agente recebedor."
      );
      toast.success(res.mensagem);
      await carregar();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro ao atualizar trâmite";
      toast.error("Falha", { description: msg });
    }
  }

  const emTransito = tramitacoes.filter((t) => t.statusTramitacao === "EM_TRANSITO").length;

  return (
    <section className="rounded-2xl border border-border bg-white shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border px-6 py-4">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Inbox className="h-4 w-4 text-purple-600" />
            Tramitação & Fluxo de Trabalho Interno — Cap. 6 e-ARQ (EPROC9 / EPROC10)
          </h3>
          <p className="text-xs text-muted-foreground">
            Encaminhamento controlado de documentos e processos entre agentes/núcleos ({emTransito}{" "}
            em trânsito aguardando ciência).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-44">
            <Select value={filtroStatus} onValueChange={setFiltroStatus}>
              <SelectTrigger className="bg-white text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Todos os Status</SelectItem>
                <SelectItem value="EM_TRANSITO">Em Trânsito (Pendente)</SelectItem>
                <SelectItem value="RECEBIDO">Recebido (Ciente)</SelectItem>
                <SelectItem value="CONCLUIDO">Concluído</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" size="sm" onClick={carregar} disabled={carregando}>
            <RefreshCw className={`h-3.5 w-3.5 ${carregando ? "animate-spin" : ""}`} />
          </Button>
          <Button size="sm" onClick={() => setModalNova(true)} className="gap-1.5">
            <Send className="h-3.5 w-3.5" /> Nova Tramitação (EPROC9)
          </Button>
        </div>
      </div>

      <div className="divide-y divide-border">
        {tramitacoes.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">
            Nenhuma tramitação registrada para o filtro atual.
          </p>
        ) : (
          tramitacoes.map((t) => (
            <div
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 text-xs hover:bg-slate-50/70"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-blue-50 px-2 py-0.5 font-mono font-bold text-blue-700 ring-1 ring-blue-200">
                    {t.entidadeTipo} · {t.numeroProtocolo}
                  </span>
                  {t.prioridade === "URGENTE" && (
                    <span className="rounded bg-red-100 px-2 py-0.5 font-bold text-red-700">
                      URGENTE
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      t.statusTramitacao === "EM_TRANSITO"
                        ? "bg-amber-100 text-amber-900"
                        : t.statusTramitacao === "RECEBIDO"
                        ? "bg-blue-100 text-blue-800"
                        : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    {t.statusTramitacao}
                  </span>
                  <span className="text-slate-500">
                    Enviado em {t.dataEnvio} às {t.horaEnvio}
                  </span>
                </div>
                <p className="font-semibold text-sm text-slate-900 truncate">{t.tituloEntidade}</p>
                <p className="text-slate-600">
                  <strong>De:</strong> {t.remetenteNome} → <strong>Para:</strong>{" "}
                  {t.destinatarioNome} (@{t.destinatarioLogin})
                </p>
                <p className="text-slate-700 bg-slate-50 rounded-md px-2.5 py-1.5 border border-slate-100">
                  <strong>Despacho:</strong> {t.despacho}
                </p>
                {t.dataRecebimento && (
                  <p className="text-[11px] text-emerald-700">
                    Recebido em {t.dataRecebimento} às {t.horaRecebimento}
                    {t.despachoRecebimento ? ` · ${t.despachoRecebimento}` : ""}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {t.statusTramitacao === "EM_TRANSITO" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => atualizarStatus(t.id, "RECEBIDO")}
                    className="gap-1.5 text-xs border-blue-300 bg-blue-50 text-blue-900 hover:bg-blue-100"
                  >
                    <Clock className="h-3.5 w-3.5" /> Registrar Recebimento (EPROC10)
                  </Button>
                )}
                {t.statusTramitacao !== "CONCLUIDO" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => atualizarStatus(t.id, "CONCLUIDO")}
                    className="gap-1.5 text-xs border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Concluir Trâmite
                  </Button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modal Nova Tramitação */}
      <Dialog open={modalNova} onOpenChange={setModalNova}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Enviar Tramitação Interna (Evento EPROC9)</DialogTitle>
            <DialogDescription>
              Encaminhe um documento ou dossiê/processo a outro usuário para revisão, despacho ou
              homologação arquivística.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submeterNovaTramitacao} className="space-y-4 py-2 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Tipo de Item</Label>
                <Select
                  value={entidadeTipo}
                  onValueChange={(v) => {
                    setEntidadeTipo(v as "DOCUMENTO" | "DOSSIE");
                    setEntidadeId("");
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DOCUMENTO">Documento Arquivístico</SelectItem>
                    <SelectItem value="DOSSIE">Dossiê / Processo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Prioridade</Label>
                <Select
                  value={prioridade}
                  onValueChange={(v) => setPrioridade(v as "NORMAL" | "URGENTE")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NORMAL">Normal</SelectItem>
                    <SelectItem value="URGENTE">Urgente</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label>{entidadeTipo === "DOCUMENTO" ? "Documento a Tramitar" : "Dossiê / Processo a Tramitar"}</Label>
              <Select value={entidadeId} onValueChange={setEntidadeId}>
                <SelectTrigger className="[&>span]:truncate">
                  <SelectValue placeholder="Selecione..." />
                </SelectTrigger>
                <SelectContent className="max-w-[min(90vw,36rem)]">
                  {entidadeTipo === "DOCUMENTO"
                    ? acervo.slice(0, 80).map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          [{d.numeroProtocolo || d.id.slice(0, 8)}] {d.nome}
                        </SelectItem>
                      ))
                    : dossies.map((dos) => (
                        <SelectItem key={dos.id} value={dos.id}>
                          [{dos.codigoDossie}] {dos.titulo}
                        </SelectItem>
                      ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Agente Destinatário</Label>
              <Select value={destinatarioLogin} onValueChange={setDestinatarioLogin}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o destinatário..." />
                </SelectTrigger>
                <SelectContent>
                  {agentes.map((ag) => (
                    <SelectItem key={ag.login} value={ag.login}>
                      {ag.nome} (@{ag.login} · {rotuloPapelSigad(ag.papel)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Despacho / Orientação *</Label>
              <Textarea
                required
                rows={3}
                value={despacho}
                onChange={(e) => setDespacho(e.target.value)}
                placeholder="Ex: Encaminho para conferência dos metadados e posterior recolhimento ao Archivematica..."
                className="resize-none"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalNova(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={enviando}>
                {enviando ? "Enviando..." : "Enviar Tramitação (EPROC9)"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}

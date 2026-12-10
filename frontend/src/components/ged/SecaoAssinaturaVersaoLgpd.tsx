import { useEffect, useState } from "react";
import {
  Download,
  EyeOff,
  GitCommitHorizontal,
  KeyRound,
  Send,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  AssinaturaEletronicaItem,
  Doc,
  VersaoDocumentoItem,
} from "@/components/ged/data";
import { resolveUrl } from "@/lib/api";
import {
  obterPapelSessao,
  podeExecutarAcaoArquivistica,
  podeGerenciarPcdTtd,
  rotuloPapelSigad,
} from "@/lib/auth";
import { formatarHashCurto, formatarTamanho } from "@/lib/formatters";
import {
  assinarDocumentoEletronicamente,
  buscarAgentesTramitacao,
  emitirNovaVersaoDocumento,
  enviarTramitacao,
  produzirCopiaTruncadaLgpd,
  type AgenteTramitacaoItem,
} from "@/lib/governanca-p3-api";

interface SecaoAssinaturaVersaoLgpdProps {
  doc: Doc;
  onConcluido: () => void;
}

export function SecaoAssinaturaVersaoLgpd({
  doc,
  onConcluido,
}: SecaoAssinaturaVersaoLgpdProps) {
  const papelSessao = obterPapelSessao();
  const podeOperar = podeExecutarAcaoArquivistica(papelSessao);
  const podeTarjarLgpd = podeGerenciarPcdTtd(papelSessao);

  const [painelAtivo, setPainelAtivo] = useState<
    "nenhum" | "assinar" | "versao" | "truncada" | "tramitar"
  >("nenhum");

  // 1. Assinatura Eletrônica (e-ARQ 7.8.1 a 7.8.3)
  const [assinaturas, setAssinaturas] = useState<AssinaturaEletronicaItem[]>(
    doc.assinaturas || []
  );
  const [senhaAssinatura, setSenhaAssinatura] = useState("");
  const [motivoAssinatura, setMotivoAssinatura] = useState(
    "Aprovação / Autenticação Arquivística"
  );

  // 2. Controle de Versões (e-ARQ 2.1.16 / 6.2.2)
  const [historicoVersoes, setHistoricoVersoes] = useState<VersaoDocumentoItem[]>(
    doc.historicoVersoes || []
  );
  const [versaoAtual, setVersaoAtual] = useState(doc.versaoAtual || "1.0");
  const [arquivoNovaVersao, setArquivoNovaVersao] = useState<File | null>(null);
  const [notaNovaVersao, setNotaNovaVersao] = useState("");
  const [promoverOriginal, setPromoverOriginal] = useState(
    (doc.statusDocumento || "ORIGINAL") === "MINUTA"
  );

  // 3. Cópia Truncada / Tarjamento LGPD (e-ARQ 7.12.5 a 7.12.9)
  const [motivoTarjamento, setMotivoTarjamento] = useState("");
  const [termosOcultar, setTermosOcultar] = useState("");
  const [arquivoTarjado, setArquivoTarjado] = useState<File | null>(null);

  // 4. Tramitação Rápida (e-ARQ Cap. 6 / EPROC9)
  const [agentes, setAgentes] = useState<AgenteTramitacaoItem[]>([]);
  const [destinatarioLogin, setDestinatarioLogin] = useState("");
  const [prioridadeTram, setPrioridadeTram] = useState<"NORMAL" | "URGENTE">("NORMAL");
  const [despachoTram, setDespachoTram] = useState("");

  const [processando, setProcessando] = useState(false);

  useEffect(() => {
    setAssinaturas(doc.assinaturas || []);
    setHistoricoVersoes(doc.historicoVersoes || []);
    setVersaoAtual(doc.versaoAtual || "1.0");
    setPainelAtivo("nenhum");
    setSenhaAssinatura("");
    if (podeOperar) {
      buscarAgentesTramitacao()
        .then(setAgentes)
        .catch(() => {});
    }
  }, [doc, podeOperar]);

  async function submeterAssinatura() {
    if (!senhaAssinatura) {
      toast.error("Digite sua senha de login para assinar eletronicamente.");
      return;
    }
    setProcessando(true);
    try {
      const res = await assinarDocumentoEletronicamente(
        doc.id,
        senhaAssinatura,
        motivoAssinatura.trim()
      );
      setAssinaturas(res.assinaturas);
      setSenhaAssinatura("");
      setPainelAtivo("nenhum");
      toast.success(res.mensagem);
      window.dispatchEvent(new CustomEvent("fcja-acervo-atualizado"));
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Erro ao assinar documento";
      toast.error("Assinatura recusada", { description: msg });
    } finally {
      setProcessando(false);
    }
  }

  async function submeterNovaVersao() {
    if (!arquivoNovaVersao) {
      toast.error("Selecione o arquivo revisado da nova versão.");
      return;
    }
    setProcessando(true);
    try {
      const res = await emitirNovaVersaoDocumento(
        doc.id,
        arquivoNovaVersao,
        notaNovaVersao.trim(),
        promoverOriginal
      );
      setVersaoAtual(res.versaoAtual);
      setHistoricoVersoes(res.historicoVersoes);
      setArquivoNovaVersao(null);
      setNotaNovaVersao("");
      setPainelAtivo("nenhum");
      toast.success(res.mensagem);
      window.dispatchEvent(new CustomEvent("fcja-acervo-atualizado"));
      onConcluido();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Erro ao emitir nova versão";
      toast.error("Falha no versionamento", { description: msg });
    } finally {
      setProcessando(false);
    }
  }

  async function submeterCopiaTruncada() {
    if (motivoTarjamento.trim().length < 8) {
      toast.error("Informe a fundamentação legal/LGPD (mínimo 8 caracteres).");
      return;
    }
    setProcessando(true);
    try {
      const res = await produzirCopiaTruncadaLgpd(
        doc.id,
        motivoTarjamento.trim(),
        termosOcultar.trim(),
        arquivoTarjado
      );
      toast.success(res.mensagem);
      setMotivoTarjamento("");
      setTermosOcultar("");
      setArquivoTarjado(null);
      setPainelAtivo("nenhum");
      window.dispatchEvent(new CustomEvent("fcja-acervo-atualizado"));
      onConcluido();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Erro ao gerar cópia truncada";
      toast.error("Falha no tarjamento LGPD", { description: msg });
    } finally {
      setProcessando(false);
    }
  }

  async function submeterTramitacao() {
    if (!destinatarioLogin) {
      toast.error("Selecione o agente destinatário.");
      return;
    }
    if (despachoTram.trim().length < 5) {
      toast.error("Informe o despacho da tramitação (mínimo 5 caracteres).");
      return;
    }
    setProcessando(true);
    try {
      const res = await enviarTramitacao({
        entidade_tipo: "DOCUMENTO",
        entidade_id: doc.id,
        destinatario_login: destinatarioLogin,
        nucleo_destino: doc.nucleo,
        despacho: despachoTram.trim(),
        prioridade: prioridadeTram,
      });
      toast.success(res.mensagem);
      setDespachoTram("");
      setPainelAtivo("nenhum");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Erro ao tramitar";
      toast.error("Falha na tramitação", { description: msg });
    } finally {
      setProcessando(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-800">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Assinatura Eletrônica (7.8), Versões (v{versaoAtual}), Cópia Truncada LGPD & Tramitação
          </h4>
          {doc.ehCopiaTruncada && (
            <p className="mt-0.5 text-[11px] font-semibold text-amber-800">
              Este registro é uma Cópia Truncada / Tarjada (LGPD): {doc.motivoTarjamento}
            </p>
          )}
        </div>

        {podeOperar && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={painelAtivo === "assinar" ? "default" : "outline"}
              onClick={() => setPainelAtivo((p) => (p === "assinar" ? "nenhum" : "assinar"))}
              className="h-7 gap-1 bg-white text-[11px] text-slate-800 hover:bg-emerald-50"
            >
              <KeyRound className="h-3 w-3 text-emerald-600" /> Assinar ({assinaturas.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={painelAtivo === "versao" ? "default" : "outline"}
              onClick={() => setPainelAtivo((p) => (p === "versao" ? "nenhum" : "versao"))}
              className="h-7 gap-1 bg-white text-[11px] text-slate-800 hover:bg-blue-50"
            >
              <GitCommitHorizontal className="h-3 w-3 text-blue-600" /> Nova Versão (v{versaoAtual})
            </Button>
            {podeTarjarLgpd && !doc.ehCopiaTruncada && (
              <Button
                type="button"
                size="sm"
                variant={painelAtivo === "truncada" ? "default" : "outline"}
                onClick={() => setPainelAtivo((p) => (p === "truncada" ? "nenhum" : "truncada"))}
                className="h-7 gap-1 bg-white text-[11px] text-slate-800 hover:bg-amber-50"
              >
                <EyeOff className="h-3 w-3 text-amber-600" /> Cópia Truncada LGPD
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant={painelAtivo === "tramitar" ? "default" : "outline"}
              onClick={() => setPainelAtivo((p) => (p === "tramitar" ? "nenhum" : "tramitar"))}
              className="h-7 gap-1 bg-white text-[11px] text-slate-800 hover:bg-purple-50"
            >
              <Send className="h-3 w-3 text-purple-600" /> Tramitar (EPROC9)
            </Button>
          </div>
        )}
      </div>

      {/* Lista de Assinaturas Eletrônicas já gravadas */}
      {assinaturas.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase text-emerald-800">
            Selos de Assinatura Eletrônica Cadastrada ({assinaturas.length}):
          </p>
          {assinaturas.map((ass) => (
            <div
              key={ass.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs"
            >
              <div>
                <strong className="text-emerald-950">{ass.signatarioNome}</strong>{" "}
                <span className="text-emerald-800">
                  (@{ass.signatarioLogin} · {rotuloPapelSigad(ass.signatarioPapel)})
                </span>
                <p className="text-[11px] text-slate-600">
                  {ass.motivo} · v{ass.versaoAssinada} · {ass.dataHora}
                </p>
              </div>
              <span className="rounded bg-white border border-emerald-200 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                CÓD: {ass.codigoVerificador}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Histórico de Versões Anteriores */}
      {historicoVersoes.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase text-blue-800">
            Histórico de Versões Anteriores Preservadas ({historicoVersoes.length}):
          </p>
          {historicoVersoes.map((v, idx) => (
            <div
              key={`${v.versao}-${idx}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-100 bg-white px-3 py-1.5 text-xs"
            >
              <div className="min-w-0">
                <span className="rounded bg-blue-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-800">
                  v{v.versao} ({v.statusDocumento})
                </span>{" "}
                <span className="text-slate-700">{v.notaSubstituicao}</span>
                <p className="font-mono text-[10px] text-slate-500">
                  Arquivada em {v.arquivadaEm} por {v.arquivadaPor} · {formatarTamanho(v.tamanhoBytes)} · SHA-256:{" "}
                  {formatarHashCurto(v.hashSha256, 10)}
                </p>
              </div>
              {v.url && (
                <a
                  href={resolveUrl(v.url)}
                  target="_blank"
                  rel="noreferrer"
                  download={`v${v.versao}_${v.nomeArquivo}`}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Download className="h-3 w-3" /> Baixar v{v.versao}
                </a>
              )}
            </div>
          ))}
        </div>
      )}

      {/* FORM 1: ASSINAR ELETRONICAMENTE */}
      {painelAtivo === "assinar" && (
        <div className="rounded-xl border border-emerald-200 bg-white p-3.5 space-y-3">
          <p className="text-xs font-bold text-emerald-950">
            Assinatura Eletrônica Cadastrada mediante Identificação e Senha (e-ARQ 7.8.1 a 7.8.3)
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">Motivo / Finalidade da Assinatura</Label>
              <Input
                value={motivoAssinatura}
                onChange={(e) => setMotivoAssinatura(e.target.value)}
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">
                Confirme sua Senha Pessoal do SIGAD <span className="text-red-500">*</span>
              </Label>
              <Input
                type="password"
                value={senhaAssinatura}
                onChange={(e) => setSenhaAssinatura(e.target.value)}
                placeholder="Digite sua senha de acesso..."
                className="text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setPainelAtivo("nenhum")}>
              Cancelar
            </Button>
            <Button type="button" size="sm" disabled={processando} onClick={submeterAssinatura}>
              Confirmar Assinatura Eletrônica
            </Button>
          </div>
        </div>
      )}

      {/* FORM 2: NOVA VERSÃO */}
      {painelAtivo === "versao" && (
        <div className="rounded-xl border border-blue-200 bg-white p-3.5 space-y-3">
          <p className="text-xs font-bold text-blue-950">
            Emitir Nova Versão do Documento (Atual: v{versaoAtual} — e-ARQ 2.1.16 / 6.2.2)
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">Arquivo da Nova Versão *</Label>
              <Input
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.tif,.tiff"
                onChange={(e) => setArquivoNovaVersao(e.target.files?.[0] || null)}
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Nota / Motivo da Nova Versão *</Label>
              <Input
                value={notaNovaVersao}
                onChange={(e) => setNotaNovaVersao(e.target.value)}
                placeholder="Ex: Revisão final após parecer da coordenação"
                className="text-xs"
              />
            </div>
          </div>
          {(doc.statusDocumento || "ORIGINAL") === "MINUTA" && (
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <Checkbox
                checked={promoverOriginal}
                onCheckedChange={(v) => setPromoverOriginal(v === true)}
              />
              Promover status diplomático de <strong>MINUTA</strong> para <strong>ORIGINAL</strong> nesta nova versão
            </label>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setPainelAtivo("nenhum")}>
              Cancelar
            </Button>
            <Button type="button" size="sm" disabled={processando} onClick={submeterNovaVersao}>
              Preservar v{versaoAtual} e Registrar Nova Versão
            </Button>
          </div>
        </div>
      )}

      {/* FORM 3: CÓPIA TRUNCADA / TARJAMENTO LGPD */}
      {painelAtivo === "truncada" && (
        <div className="rounded-xl border border-amber-200 bg-white p-3.5 space-y-3">
          <p className="text-xs font-bold text-amber-950">
            Produzir Cópia Truncada / Tarjada para Acesso Público — LGPD (e-ARQ 7.12.5 a 7.12.9)
          </p>
          <p className="text-[11px] text-slate-600">
            O documento original permanecerá 100% intacto. Será gerado um novo registro{" "}
            <strong>OSTENSIVO</strong> (<code>COPIA_TRUNCADA</code>) vinculado ao original.
          </p>
          <div className="space-y-1">
            <Label className="text-xs">Fundamentação / Motivo do Tarjamento LGPD *</Label>
            <Input
              value={motivoTarjamento}
              onChange={(e) => setMotivoTarjamento(e.target.value)}
              placeholder="Ex: Ocultação de CPF, telefone e endereço pessoal nos termos da LGPD (Lei 13.709/2018)"
              className="text-xs"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">
                Termos / Dados Sensíveis a Tarjar Automaticamente (separados por vírgula)
              </Label>
              <Input
                value={termosOcultar}
                onChange={(e) => setTermosOcultar(e.target.value)}
                placeholder="Ex: 123.456.789-00, Rua Exemplo, email@dominio.com"
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Ou Anexe PDF já Tarjado Manualmente (Opcional)</Label>
              <Input
                type="file"
                accept=".pdf,.docx,.tiff,.tif"
                onChange={(e) => setArquivoTarjado(e.target.files?.[0] || null)}
                className="text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setPainelAtivo("nenhum")}>
              Cancelar
            </Button>
            <Button type="button" size="sm" disabled={processando} onClick={submeterCopiaTruncada}>
              Emitir Cópia Truncada Ostensiva
            </Button>
          </div>
        </div>
      )}

      {/* FORM 4: TRAMITAR DOCUMENTO */}
      {painelAtivo === "tramitar" && (
        <div className="rounded-xl border border-purple-200 bg-white p-3.5 space-y-3">
          <p className="text-xs font-bold text-purple-950">
            Tramitar Documento Internamente (Evento EPROC9 — e-ARQ Cap. 6)
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">Agente Destinatário *</Label>
              <Select value={destinatarioLogin} onValueChange={setDestinatarioLogin}>
                <SelectTrigger className="text-xs">
                  <SelectValue placeholder="Selecione o usuário de destino..." />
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
              <Label className="text-xs">Prioridade</Label>
              <Select
                value={prioridadeTram}
                onValueChange={(v) => setPrioridadeTram(v as "NORMAL" | "URGENTE")}
              >
                <SelectTrigger className="text-xs">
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
            <Label className="text-xs">Despacho / Orientação *</Label>
            <Textarea
              rows={2}
              value={despachoTram}
              onChange={(e) => setDespachoTram(e.target.value)}
              placeholder="Ex: Encaminho para revisão arquivística, classificação definitiva e homologação..."
              className="text-xs resize-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setPainelAtivo("nenhum")}>
              Cancelar
            </Button>
            <Button type="button" size="sm" disabled={processando} onClick={submeterTramitacao}>
              Enviar Tramitação (EPROC9)
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

import { useEffect, useState } from "react";
import {
  Archive,
  Download,
  GitBranch,
  Layers,
  MapPin,
  Paperclip,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
  TIPOS_RELACAO_DOCUMENTAL_OPCOES,
  type ComponenteDigitalItem,
  type Doc,
  type RelacaoDocumentoItem,
} from "@/components/ged/data";
import { resolveUrl } from "@/lib/api";
import { podeExecutarAcaoArquivistica, obterPapelSessao } from "@/lib/auth";
import { formatarHashCurto, formatarTamanho } from "@/lib/formatters";
import {
  adicionarComponenteDigital,
  buscarComponentesDocumento,
  registrarMovimentacaoFisica,
  removerComponenteDigital,
  removerRelacaoDocumento,
  vincularRelacaoDocumento,
} from "@/lib/sigad-api";

interface SecaoComponentesRelacoesFisicoProps {
  doc: Doc;
  acervo?: Doc[] | undefined;
  onAtualizado: () => void;
}

export function SecaoComponentesRelacoesFisico({
  doc,
  acervo = [],
  onAtualizado,
}: SecaoComponentesRelacoesFisicoProps) {
  const podeOperar = podeExecutarAcaoArquivistica(obterPapelSessao());

  // 1. Múltiplos Componentes Digitais (e-ARQ 2.1.3 / 2.1.19)
  const [componentes, setComponentes] = useState<ComponenteDigitalItem[]>(
    doc.componentes || []
  );
  const [painelNovoComp, setPainelNovoComp] = useState(false);
  const [arquivoAnexo, setArquivoAnexo] = useState<File | null>(null);
  const [nomeAnexo, setNomeAnexo] = useState("");
  const [papelAnexo, setPapelAnexo] = useState<"ANEXO" | "REPRESENTACAO_DIGITAL">("ANEXO");
  const [descAnexo, setDescAnexo] = useState("");
  const [enviandoComp, setEnviandoComp] = useState(false);

  // 2. Relações Cruzadas entre Documentos (e-ARQ 1.29 / dc.relation)
  const [relacoes, setRelacoes] = useState<RelacaoDocumentoItem[]>(doc.relacoes || []);
  const [painelNovaRelacao, setPainelNovaRelacao] = useState(false);
  const [docAlvoRelacao, setDocAlvoRelacao] = useState("");
  const [tipoRelacao, setTipoRelacao] = useState("REFERENCIA");
  const [notaRelacao, setNotaRelacao] = useState("");

  // 3. Guarda Física & Movimentação/Empréstimo (e-ARQ 2.4 / 5.5.1 a 5.5.9)
  const [painelFisico, setPainelFisico] = useState(false);
  const [acaoFisica, setAcaoFisica] = useState<
    "EMPRESTIMO_CONSULTA" | "ENVIO_RESTAURACAO" | "DEVOLUCAO_ACERVO" | "ATUALIZAR_LOCALIZACAO"
  >("EMPRESTIMO_CONSULTA");
  const [locFisicaEdit, setLocFisicaEdit] = useState(doc.localizacaoFisica || "");
  const [solicitanteFisico, setSolicitanteFisico] = useState("");
  const [finalidadeFisica, setFinalidadeFisica] = useState("");
  const [prazoDevolucao, setPrazoDevolucao] = useState("");

  useEffect(() => {
    setComponentes(doc.componentes || []);
    setRelacoes(doc.relacoes || []);
    setLocFisicaEdit(doc.localizacaoFisica || "");
    buscarComponentesDocumento(doc.id)
      .then((lista) => setComponentes(lista))
      .catch(() => {});
  }, [doc]);

  async function salvarNovoComponente() {
    if (!arquivoAnexo) {
      toast.error("Selecione o arquivo digital do componente/anexo.");
      return;
    }
    setEnviandoComp(true);
    try {
      const res = await adicionarComponenteDigital(
        doc.id,
        arquivoAnexo,
        nomeAnexo.trim() || arquivoAnexo.name,
        papelAnexo,
        descAnexo.trim()
      );
      setComponentes((prev) => [...prev, res.componente]);
      setArquivoAnexo(null);
      setNomeAnexo("");
      setDescAnexo("");
      setPainelNovoComp(false);
      toast.success(
        `Componente #${res.componente.ordem} vinculado ao protocolo ${
          doc.numeroProtocolo || doc.nome
        }!`
      );
      window.dispatchEvent(new CustomEvent("fcja-acervo-atualizado"));
      onAtualizado();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Falha ao anexar componente";
      toast.error("Não foi possível anexar", { description: msg });
    } finally {
      setEnviandoComp(false);
    }
  }

  async function excluirComponenteAnexo(comp: ComponenteDigitalItem) {
    try {
      await removerComponenteDigital(
        doc.id,
        comp.id,
        `Remoção técnica do componente complementar #${comp.ordem} (${comp.nomeArquivo})`
      );
      setComponentes((prev) => prev.filter((c) => c.id !== comp.id));
      toast.success(`Componente #${comp.ordem} removido.`);
      window.dispatchEvent(new CustomEvent("fcja-acervo-atualizado"));
      onAtualizado();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Erro ao remover componente";
      toast.error("Remoção bloqueada", { description: msg });
    }
  }

  async function salvarNovaRelacao() {
    if (!docAlvoRelacao) {
      toast.error("Selecione o documento correlacionado do acervo.");
      return;
    }
    try {
      const res = await vincularRelacaoDocumento(
        doc.id,
        docAlvoRelacao,
        tipoRelacao,
        notaRelacao.trim()
      );
      setRelacoes(res.relacoes);
      setDocAlvoRelacao("");
      setNotaRelacao("");
      setPainelNovaRelacao(false);
      toast.success("Relação cruzada (dc.relation) registrada nos dois documentos!");
      window.dispatchEvent(new CustomEvent("fcja-acervo-atualizado"));
      onAtualizado();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Falha ao registrar relação";
      toast.error("Erro na relação documental", { description: msg });
    }
  }

  async function excluirRelacao(alvoId: string) {
    try {
      const res = await removerRelacaoDocumento(doc.id, alvoId);
      setRelacoes(res.relacoes);
      toast.success("Referência cruzada removida.");
      window.dispatchEvent(new CustomEvent("fcja-acervo-atualizado"));
      onAtualizado();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Erro ao remover relação";
      toast.error("Falha", { description: msg });
    }
  }

  async function salvarMovimentacaoFisica() {
    try {
      await registrarMovimentacaoFisica(doc.id, {
        acao: acaoFisica,
        localizacao_fisica: locFisicaEdit.trim(),
        solicitante: solicitanteFisico.trim(),
        finalidade: finalidadeFisica.trim(),
        prazo_devolucao: prazoDevolucao.trim(),
      });
      toast.success("Controle físico/topográfico atualizado e auditado!");
      setPainelFisico(false);
      window.dispatchEvent(new CustomEvent("fcja-acervo-atualizado"));
      onAtualizado();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Falha na movimentação física";
      toast.error("Operação não concluída", { description: msg });
    }
  }

  const meioAtual = (doc.meio || "DIGITAL").toUpperCase();
  const candidatosRelacao = acervo.filter((d) => d.id !== doc.id);

  return (
    <div className="space-y-4">
      {/* A. MÚLTIPLOS COMPONENTES DIGITAIS / ANEXOS (Requisitos 2.1.3 e 2.1.19) */}
      <section className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-950">
              <Layers className="h-4 w-4 text-indigo-600" />
              Componentes Digitais & Anexos deste Protocolo ({componentes.length}) — e-ARQ 2.1.3 / 2.1.19
            </h4>
            <p className="text-[11px] text-indigo-800">
              Todos os componentes abaixo compõem indivisivelmente o NUP{" "}
              <code className="font-mono font-bold">{doc.numeroProtocolo || doc.id.slice(0, 8)}</code>{" "}
              e são empacotados juntos no SIP do Archivematica.
            </p>
          </div>
          {podeOperar && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setPainelNovoComp((v) => !v)}
              className="gap-1.5 bg-white text-xs text-indigo-900 border-indigo-300 hover:bg-indigo-100"
            >
              <Paperclip className="h-3.5 w-3.5 text-indigo-600" />
              {meioAtual === "NAO_DIGITAL"
                ? "Anexar Digitalização (Tornar Híbrido)"
                : "Adicionar Anexo / Componente Digital"}
            </Button>
          )}
        </div>

        {painelNovoComp && (
          <div className="rounded-xl border border-indigo-200 bg-white p-3.5 space-y-3">
            <p className="text-xs font-bold text-indigo-950">
              Vincular Novo Componente Digital ao Protocolo {doc.numeroProtocolo}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Arquivo Digital (PDF, XLSX, DOCX, TIFF...)</Label>
                <Input
                  type="file"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.tif,.tiff"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setArquivoAnexo(f);
                    if (f && !nomeAnexo) setNomeAnexo(f.name);
                  }}
                  className="text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Papel do Componente</Label>
                <Select
                  value={papelAnexo}
                  onValueChange={(v) => setPapelAnexo(v as "ANEXO" | "REPRESENTACAO_DIGITAL")}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ANEXO">Anexo / Peça Complementar</SelectItem>
                    <SelectItem value="REPRESENTACAO_DIGITAL">
                      Representação Digitalizada (Matriz / Acesso)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Nome de Exibição do Componente</Label>
                <Input
                  value={nomeAnexo}
                  onChange={(e) => setNomeAnexo(e.target.value)}
                  placeholder="Ex: Anexo_I_Planilha_Levantamento.xlsx"
                  className="text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Observação / Contexto do Anexo</Label>
                <Input
                  value={descAnexo}
                  onChange={(e) => setDescAnexo(e.target.value)}
                  placeholder="Ex: Fotografia verso do manuscrito em alta resolução"
                  className="text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPainelNovoComp(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={enviandoComp}
                onClick={salvarNovoComponente}
              >
                {enviandoComp ? "Calculando SHA-256 e Anexando..." : "Vincular Componente ao NUP"}
              </Button>
            </div>
          </div>
        )}

        {componentes.length === 0 ? (
          <p className="rounded-lg border border-dashed border-indigo-200 bg-white/80 p-3 text-xs text-slate-600">
            Este registro encontra-se em suporte puramente físico (<strong>NÃO DIGITAL</strong>) e
            ainda não possui componente digital vinculado.
          </p>
        ) : (
          <ul className="space-y-2">
            {componentes.map((comp) => (
              <li
                key={comp.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-800">
                      Comp. #{comp.ordem}
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                      {comp.papelComponente}
                    </span>
                    <strong className="truncate text-slate-900">{comp.nomeArquivo}</strong>
                    <span className="text-slate-500">({formatarTamanho(comp.tamanhoBytes)})</span>
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {comp.formatoMime} · SHA-256: {formatarHashCurto(comp.hashSha256, 14)} · [
                    {comp.statusFixidade}]
                  </p>
                  {comp.descricaoComponente && (
                    <p className="mt-0.5 text-[11px] text-indigo-700">{comp.descricaoComponente}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {comp.url && (
                    <a
                      href={resolveUrl(comp.url)}
                      target="_blank"
                      rel="noreferrer"
                      download={comp.nomeArquivo}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Download className="h-3 w-3" /> Baixar
                    </a>
                  )}
                  {podeOperar && (comp.ordem > 1 || meioAtual === "HIBRIDO") && (
                    <button
                      type="button"
                      onClick={() => excluirComponenteAnexo(comp)}
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      title="Desvincular componente complementar"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* B. RELAÇÕES CRUZADAS ENTRE DOCUMENTOS (Metadado 1.29 / Req. 12.1.21 / dc.relation) */}
      <section className="rounded-xl border border-purple-200 bg-purple-50/30 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-purple-950">
              <GitBranch className="h-4 w-4 text-purple-600" />
              Referências Cruzadas / Relação entre Documentos ({relacoes.length}) — e-ARQ 1.29 (dc.relation)
            </h4>
          </div>
          {podeOperar && candidatosRelacao.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setPainelNovaRelacao((v) => !v)}
              className="gap-1.5 bg-white text-xs text-purple-900 border-purple-300 hover:bg-purple-100"
            >
              <Plus className="h-3.5 w-3.5 text-purple-600" />
              Vincular Documento Correlacionado
            </Button>
          )}
        </div>

        {painelNovaRelacao && (
          <div className="rounded-xl border border-purple-200 bg-white p-3.5 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Natureza da Relação (e-ARQ 1.29)</Label>
                <Select value={tipoRelacao} onValueChange={setTipoRelacao}>
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS_RELACAO_DOCUMENTAL_OPCOES.map((op) => (
                      <SelectItem key={op.valor} value={op.valor}>
                        {op.rotulo}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Documento Alvo no Acervo</Label>
                <Select value={docAlvoRelacao} onValueChange={setDocAlvoRelacao}>
                  <SelectTrigger className="text-xs [&>span]:truncate">
                    <SelectValue placeholder="Selecione o documento..." />
                  </SelectTrigger>
                  <SelectContent className="max-w-[min(90vw,36rem)]">
                    {candidatosRelacao.slice(0, 80).map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        [{c.numeroProtocolo || c.id.slice(0, 8)}] {c.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Nota Explicativa (Opcional)</Label>
              <Input
                value={notaRelacao}
                onChange={(e) => setNotaRelacao(e.target.value)}
                placeholder="Ex: Parecer técnico emitido em resposta ao relatório inicial..."
                className="text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPainelNovaRelacao(false)}
              >
                Cancelar
              </Button>
              <Button type="button" size="sm" onClick={salvarNovaRelacao}>
                Registrar Vínculo Bidirecional
              </Button>
            </div>
          </div>
        )}

        {relacoes.length === 0 ? (
          <p className="text-xs text-slate-500">
            Nenhuma referência cruzada registrada para este documento.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {relacoes.map((rel) => (
              <li
                key={rel.documentoId}
                className="flex items-center justify-between gap-2 rounded-lg border border-purple-100 bg-white px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="rounded bg-purple-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-purple-800">
                    {rel.tipoRelacao}
                  </span>{" "}
                  <strong className="font-mono text-blue-700">
                    {rel.numeroProtocolo || rel.documentoId.slice(0, 8)}
                  </strong>{" "}
                  — <span className="text-slate-800">{rel.nome}</span>
                  {rel.nota && <span className="block text-[11px] text-slate-500">{rel.nota}</span>}
                </div>
                {podeOperar && (
                  <button
                    type="button"
                    onClick={() => excluirRelacao(rel.documentoId)}
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    title="Remover relação"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* C. GUARDA FÍSICA, TOPOGRAFIA E MOVIMENTAÇÃO / EMPRÉSTIMO (e-ARQ 2.4 e 5.5.1 a 5.5.9) */}
      {(meioAtual !== "DIGITAL" || doc.localizacaoFisica || painelFisico) && (
        <section className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-950">
                <Archive className="h-4 w-4 text-amber-700" />
                Suporte Físico, Topografia & Empréstimo ({meioAtual}) — e-ARQ 2.4 / 5.5
              </h4>
              <p className="text-[11px] text-amber-800">
                Status de Custódia Física:{" "}
                <strong>{doc.statusGuardaFisica || "DISPONIVEL_ACERVO"}</strong>
              </p>
            </div>
            {podeOperar && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPainelFisico((v) => !v)}
                className="gap-1.5 bg-white text-xs text-amber-950 border-amber-300 hover:bg-amber-100"
              >
                <RotateCcw className="h-3.5 w-3.5 text-amber-700" />
                Registrar Empréstimo / Devolução / Topografia
              </Button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <div className="sm:col-span-2">
              <p className="text-muted-foreground">
                Localização Física (<code>earq.documento.localizacao</code>)
              </p>
              <p className="mt-0.5 flex items-center gap-1 font-medium text-slate-900">
                <MapPin className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                {doc.localizacaoFisica || "Não informada"}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Suporte & Quantidade</p>
              <p className="mt-0.5 font-medium text-slate-900">
                {doc.suporteFisico || "Papel"}{" "}
                {doc.quantidadeItensFisicos ? `(${doc.quantidadeItensFisicos})` : ""}
              </p>
            </div>
            {doc.detalheMovimentacaoFisica && (
              <div className="sm:col-span-3 rounded-lg border border-amber-200 bg-white p-2.5 text-amber-950">
                <strong>Última Movimentação Física:</strong> {doc.detalheMovimentacaoFisica}
              </div>
            )}
          </div>

          {painelFisico && (
            <div className="rounded-xl border border-amber-200 bg-white p-3.5 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">Operação de Controle Físico (e-ARQ 5.5.3 a 5.5.5)</Label>
                  <Select
                    value={acaoFisica}
                    onValueChange={(v) =>
                      setAcaoFisica(
                        v as
                          | "EMPRESTIMO_CONSULTA"
                          | "ENVIO_RESTAURACAO"
                          | "DEVOLUCAO_ACERVO"
                          | "ATUALIZAR_LOCALIZACAO"
                      )
                    }
                  >
                    <SelectTrigger className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="EMPRESTIMO_CONSULTA">
                        Saída Temporária / Empréstimo para Consulta
                      </SelectItem>
                      <SelectItem value="ENVIO_RESTAURACAO">
                        Envio para Conservação / Restauração
                      </SelectItem>
                      <SelectItem value="DEVOLUCAO_ACERVO">
                        Registrar Devolução ao Depósito Físico
                      </SelectItem>
                      <SelectItem value="ATUALIZAR_LOCALIZACAO">
                        Atualizar Endereço Topográfico (Estante/Caixa)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Localização Topográfica Atual</Label>
                  <Input
                    value={locFisicaEdit}
                    onChange={(e) => setLocFisicaEdit(e.target.value)}
                    placeholder="Ex: Arquivo Central FCJA, Estante 4, Caixa 18"
                    className="text-xs"
                  />
                </div>
              </div>

              {(acaoFisica === "EMPRESTIMO_CONSULTA" || acaoFisica === "ENVIO_RESTAURACAO") && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Solicitante / Responsável</Label>
                    <Input
                      value={solicitanteFisico}
                      onChange={(e) => setSolicitanteFisico(e.target.value)}
                      placeholder="Nome do pesquisador ou laboratório"
                      className="text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Finalidade</Label>
                    <Input
                      value={finalidadeFisica}
                      onChange={(e) => setFinalidadeFisica(e.target.value)}
                      placeholder="Ex: Consulta na sala de leitura / Higienização"
                      className="text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Previsão de Devolução</Label>
                    <Input
                      type="date"
                      value={prazoDevolucao}
                      onChange={(e) => setPrazoDevolucao(e.target.value)}
                      className="text-xs"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPainelFisico(false)}
                >
                  Cancelar
                </Button>
                <Button type="button" size="sm" onClick={salvarMovimentacaoFisica}>
                  Registrar Movimentação Física
                </Button>
              </div>
            </div>
          )}
        </section>
      )}

      {meioAtual === "DIGITAL" && !doc.localizacaoFisica && !painelFisico && podeOperar && (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setAcaoFisica("ATUALIZAR_LOCALIZACAO");
              setPainelFisico(true);
            }}
            className="gap-1.5 text-xs text-amber-800 hover:bg-amber-50"
          >
            <MapPin className="h-3.5 w-3.5" />
            Possui matriz em papel/física? Vincular Localização Física (Converter para Híbrido)
          </Button>
        </div>
      )}
    </div>
  );
}

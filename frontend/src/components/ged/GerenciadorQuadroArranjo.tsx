import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import {
  Archive,
  BookOpen,
  Building2,
  ChevronRight,
  FileSpreadsheet,
  FolderPlus,
  FolderTree,
  Landmark,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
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
import {
  buscarQuadroArranjo,
  criarNoQuadroArranjo,
  editarNoQuadroArranjo,
  excluirNoQuadroArranjo,
  urlExportarPlanilhaApendice1Cq,
  type NoQuadroArranjoItem,
} from "@/lib/quadro-arranjo-api";

interface GerenciadorQuadroArranjoProps {
  podeEditar: boolean;
  onArranjoAlterado?: (() => void) | undefined;
}

const PROXIMO_NIVEL_SUGERIDO: Record<string, string> = {
  Fundo: "Grupo",
  Grupo: "Subgrupo",
  Subgrupo: "Série",
  Série: "Subsérie",
  Subsérie: "Subsérie",
};

export function GerenciadorQuadroArranjo({
  podeEditar,
  onArranjoAlterado,
}: GerenciadorQuadroArranjoProps) {
  const [arvore, setArvore] = useState<NoQuadroArranjoItem[]>([]);
  const [totalNos, setTotalNos] = useState(0);
  const [filtroUnidade, setFiltroUnidade] = useState<string>("TODAS");
  const [carregando, setCarregando] = useState(false);

  // Modal Criar / Editar Nó
  const [modalAberto, setModalAberto] = useState(false);
  const [modoEdicao, setModoEdicao] = useState<NoQuadroArranjoItem | null>(null);
  const [paiSelecionado, setPaiSelecionado] = useState<NoQuadroArranjoItem | null>(null);

  const [formUnidade, setFormUnidade] = useState("ARQUIVO");
  const [formSetor, setFormSetor] = useState("AG");
  const [formNivel, setFormNivel] = useState("Fundo");
  const [formSigla, setFormSigla] = useState("");
  const [formTitulo, setFormTitulo] = useState("");
  const [formDatas, setFormDatas] = useState("");
  const [formAmbito, setFormAmbito] = useState("");
  const [formHistoria, setFormHistoria] = useState("");
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const resp = await buscarQuadroArranjo(filtroUnidade);
      setArvore(resp.arvore);
      setTotalNos(resp.totalNos);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao carregar Quadro de Arranjo.");
    } finally {
      setCarregando(false);
    }
  }, [filtroUnidade]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  function abrirNovoFundo() {
    setModoEdicao(null);
    setPaiSelecionado(null);
    const unid = filtroUnidade !== "TODAS" ? filtroUnidade : "ARQUIVO";
    setFormUnidade(unid);
    setFormSetor(unid === "BIBLIOTECA" ? "BIB" : unid === "MUSEU" ? "MUS" : "AG");
    setFormNivel("Fundo");
    setFormSigla("");
    setFormTitulo("");
    setFormDatas("");
    setFormAmbito("");
    setFormHistoria("");
    setModalAberto(true);
  }

  function abrirNovoSubnivel(pai: NoQuadroArranjoItem) {
    setModoEdicao(null);
    setPaiSelecionado(pai);
    setFormUnidade(pai.unidadeInformacao);
    setFormSetor(pai.siglaSetor);
    setFormNivel(PROXIMO_NIVEL_SUGERIDO[pai.nivelDescricao] || "Série");
    setFormSigla("");
    setFormTitulo("");
    setFormDatas(pai.datasExtremas || "");
    setFormAmbito("");
    setFormHistoria("");
    setModalAberto(true);
  }

  function abrirEdicao(no: NoQuadroArranjoItem) {
    setModoEdicao(no);
    setPaiSelecionado(null);
    setFormUnidade(no.unidadeInformacao);
    setFormSetor(no.siglaSetor);
    setFormNivel(no.nivelDescricao);
    setFormSigla(no.siglaNivel);
    setFormTitulo(no.titulo);
    setFormDatas(no.datasExtremas);
    setFormAmbito(no.ambitoConteudo);
    setFormHistoria(no.historiaArquivistica);
    setModalAberto(true);
  }

  async function handleSalvar() {
    if (!formSigla.trim() || !formTitulo.trim()) {
      toast.error("Informe a sigla controlada (CODEARQ) e o título do nível.");
      return;
    }
    setSalvando(true);
    try {
      if (modoEdicao) {
        await editarNoQuadroArranjo(modoEdicao.id, {
          unidadeInformacao: formUnidade,
          siglaSetor: formSetor,
          nivelDescricao: formNivel,
          siglaNivel: formSigla,
          titulo: formTitulo,
          datasExtremas: formDatas,
          ambitoConteudo: formAmbito,
          historiaArquivistica: formHistoria,
        });
        toast.success("Nível do Quadro de Arranjo atualizado!");
      } else {
        await criarNoQuadroArranjo({
          parentId: paiSelecionado?.id || "",
          unidadeInformacao: formUnidade,
          siglaSetor: formSetor,
          nivelDescricao: formNivel,
          siglaNivel: formSigla,
          titulo: formTitulo,
          datasExtremas: formDatas,
          ambitoConteudo: formAmbito,
          historiaArquivistica: formHistoria,
        });
        toast.success("Novo nível adicionado ao Plano de Classificação / Quadro de Arranjo!");
      }
      setModalAberto(false);
      await carregar();
      if (onArranjoAlterado) onArranjoAlterado();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar nível.");
    } finally {
      setSalvando(false);
    }
  }

  async function handleExcluir(no: NoQuadroArranjoItem) {
    try {
      await excluirNoQuadroArranjo(no.id);
      toast.success(`Nível '${no.titulo}' removido.`);
      await carregar();
      if (onArranjoAlterado) onArranjoAlterado();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Não foi possível excluir.");
    }
  }

  function badgeNivel(nivel: string) {
    const cores: Record<string, string> = {
      Fundo: "bg-indigo-100 text-indigo-900 border-indigo-200",
      Grupo: "bg-blue-100 text-blue-900 border-blue-200",
      Subgrupo: "bg-sky-100 text-sky-900 border-sky-200",
      Série: "bg-emerald-100 text-emerald-900 border-emerald-200",
      Subsérie: "bg-amber-100 text-amber-900 border-amber-200",
    };
    return (
      <span
        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase ${
          cores[nivel] || "bg-slate-100 text-slate-800 border-slate-200"
        }`}
      >
        {nivel}
      </span>
    );
  }

  function badgeUnidade(unid: string) {
    if (unid === "BIBLIOTECA") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
          <BookOpen className="h-3 w-3" /> Biblioteca
        </span>
      );
    }
    if (unid === "MUSEU") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 border border-purple-200 px-2 py-0.5 text-[11px] font-semibold text-purple-900">
          <Landmark className="h-3 w-3" /> Museu
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-blue-900">
        <Archive className="h-3 w-3" /> Arquivo
      </span>
    );
  }

  function renderNoRecursivo(no: NoQuadroArranjoItem, profundidade = 0) {
    return (
      <div key={no.id} className="space-y-2">
        <div
          style={{ marginLeft: `${profundidade * 22}px` }}
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 transition-all ${
            profundidade === 0
              ? "bg-slate-50/90 border-slate-300 shadow-xs"
              : "bg-white border-slate-200 hover:border-indigo-200"
          }`}
        >
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {profundidade > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
              {profundidade === 0 && badgeUnidade(no.unidadeInformacao)}
              {badgeNivel(no.nivelDescricao)}
              <span className="font-mono text-xs font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                {no.codearqCompleto}
              </span>
              {no.datasExtremas && (
                <span className="text-xs font-mono text-slate-500">({no.datasExtremas})</span>
              )}
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                {no.totalDocumentos} item(ns)
              </span>
            </div>
            <p className="text-sm font-semibold text-slate-900">{no.titulo}</p>
            {no.ambitoConteudo && (
              <p className="text-xs text-slate-600 line-clamp-2">{no.ambitoConteudo}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <a
              href={urlExportarPlanilhaApendice1Cq(undefined, no.id)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
              title="Baixar Planilha de Controle de Qualidade (Apêndice 1) deste nível"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              CQ (.xlsx)
            </a>
            {podeEditar && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => abrirNovoSubnivel(no)}
                  className="h-7 gap-1 text-xs bg-white"
                >
                  <FolderPlus className="h-3.5 w-3.5 text-indigo-600" />
                  Subnível
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => abrirEdicao(no)}
                  className="h-7 px-2"
                  title="Editar nível"
                >
                  <Pencil className="h-3.5 w-3.5 text-slate-600" />
                </Button>
                {(!no.filhos || no.filhos.length === 0) && no.totalDocumentos === 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => handleExcluir(no)}
                    className="h-7 px-2 text-red-600 hover:bg-red-50"
                    title="Excluir nível vazio"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </>
            )}
          </div>
        </div>

        {no.filhos &&
          no.filhos.length > 0 &&
          no.filhos.map((filho) => renderNoRecursivo(filho, profundidade + 1))}
      </div>
    );
  }

  return (
    <section className="space-y-4 rounded-2xl border bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <FolderTree className="h-5 w-5 text-indigo-600" />
            <h3 className="text-lg font-semibold text-slate-900">
              Plano de Classificação Documental / Quadro de Arranjo Multinível (NOBRADE &amp; CODEARQ)
            </h3>
          </div>
          <p className="text-xs text-muted-foreground max-w-3xl">
            Estrutura hierárquica oficial das 3 Unidades de Informação da FCJA (
            <strong>Arquivo, Biblioteca e Museu</strong>):{" "}
            <code>Fundo → Grupo → Subgrupo → Série → Subsérie</code>, utilizada para nomeação
            padronizada de objetos digitais (Apêndice 1) e pacotes de transferência SIP ao Archivematica.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={urlExportarPlanilhaApendice1Cq(filtroUnidade)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
            Planilha Controle de Qualidade — Apêndice 1 (.xlsx)
          </a>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={carregar}
            disabled={carregando}
            className="gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${carregando ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          {podeEditar && (
            <Button type="button" size="sm" onClick={abrirNovoFundo} className="gap-1.5">
              <Plus className="h-4 w-4" />
              Novo Fundo / Coleção
            </Button>
          )}
        </div>
      </div>

      {/* Filtro por Unidade de Informação da FCJA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl border bg-slate-100 p-1 gap-1">
          {[
            { id: "TODAS", rotulo: `Todas as Unidades (${totalNos} níveis)` },
            { id: "ARQUIVO", rotulo: "Arquivo" },
            { id: "BIBLIOTECA", rotulo: "Biblioteca" },
            { id: "MUSEU", rotulo: "Museu" },
          ].map((u) => (
            <button
              key={u.id}
              type="button"
              onClick={() => setFiltroUnidade(u.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                filtroUnidade === u.id
                  ? "bg-white text-indigo-800 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {u.rotulo}
            </button>
          ))}
        </div>
      </div>

      {/* Árvore Multinível */}
      <div className="space-y-3">
        {arvore.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Nenhum nível encontrado para esta Unidade de Informação.
          </p>
        ) : (
          arvore.map((raiz) => renderNoRecursivo(raiz, 0))
        )}
      </div>

      {/* Modal de Criação / Edição de Nível */}
      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-indigo-600" />
              {modoEdicao
                ? `Editar ${modoEdicao.nivelDescricao}: ${modoEdicao.titulo}`
                : paiSelecionado
                ? `Novo Subnível dentro de ${paiSelecionado.codearqCompleto}`
                : "Cadastrar Novo Fundo / Coleção na FCJA"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-sm">
            {!paiSelecionado && (!modoEdicao || !modoEdicao.parentId) && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Unidade de Informação FCJA</Label>
                  <Select
                    value={formUnidade}
                    onValueChange={(v) => {
                      setFormUnidade(v);
                      if (v === "BIBLIOTECA") setFormSetor("BIB");
                      else if (v === "MUSEU") setFormSetor("MUS");
                      else setFormSetor("AG");
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ARQUIVO">Arquivo (GEDA / Governadores / MDPB)</SelectItem>
                      <SelectItem value="BIBLIOTECA">Biblioteca &amp; Hemeroteca</SelectItem>
                      <SelectItem value="MUSEU">Museu Casa de José Américo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Sigla do Setor no CODEARQ</Label>
                  <Input
                    value={formSetor}
                    onChange={(e) => setFormSetor(e.target.value.toUpperCase())}
                    placeholder="Ex: AG, MDPB, AC, BIB, MUS"
                    className="font-mono"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Nível NOBRADE</Label>
                <Select value={formNivel} onValueChange={setFormNivel}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Fundo">Fundo</SelectItem>
                    <SelectItem value="Grupo">Grupo</SelectItem>
                    <SelectItem value="Subgrupo">Subgrupo</SelectItem>
                    <SelectItem value="Série">Série</SelectItem>
                    <SelectItem value="Subsérie">Subsérie</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Sigla Controlada (Apêndice 1)</Label>
                <Input
                  value={formSigla}
                  onChange={(e) => setFormSigla(e.target.value.toUpperCase())}
                  placeholder="Ex: AJAA, GPVP, SRCORR"
                  className="font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label>Datas Extremas</Label>
                <Input
                  value={formDatas}
                  onChange={(e) => setFormDatas(e.target.value)}
                  placeholder="Ex: 1930-1945"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Título do Nível</Label>
              <Input
                value={formTitulo}
                onChange={(e) => setFormTitulo(e.target.value)}
                placeholder="Ex: Correspondências Políticas e Literárias"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Âmbito e Conteúdo (NOBRADE)</Label>
              <Textarea
                rows={2}
                value={formAmbito}
                onChange={(e) => setFormAmbito(e.target.value)}
                placeholder="Resumo do conteúdo documental abrangido por este nível..."
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setModalAberto(false)}>
              Cancelar
            </Button>
            <Button type="button" onClick={handleSalvar} disabled={salvando}>
              {salvando ? "Salvando..." : "Salvar no Quadro de Arranjo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

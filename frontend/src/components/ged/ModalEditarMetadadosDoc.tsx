import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  FileText,
  FolderTree,
  Lock,
  Sliders,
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
  ANOS,
  NIVEIS_ACESSO_OPCOES,
  NUCLEOS,
  STATUS_DOCUMENTO_OPCOES,
  SUPORTES_FISICOS_OPCOES,
  type Doc,
} from "@/components/ged/data";
import { TIPOLOGIAS_MEIO } from "@/components/ged/codigos";
import type { DadosEdicaoDoc } from "@/hooks/useAcervoSigad";
import { buscarDossies, type DossieItem } from "@/lib/pcd-dossie-api";
import { buscarQuadroArranjo, type NoQuadroArranjoItem } from "@/lib/quadro-arranjo-api";
import {
  ACESSO_FISICO_OPCOES,
  PERFIS_QUADRO2_FALLBACK,
  SISTEMAS_ILUMINACAO_OPCOES,
} from "@/lib/digitalih-workflow-api";
import { BarraAutomacaoMetadadosIa } from "@/components/ged/BarraAutomacaoMetadadosIa";

interface ModalEditarMetadadosDocProps {
  doc: Doc | null;
  anosExistentes: number[];
  onFechar: () => void;
  onSolicitarSalvar: (doc: Doc, dados: DadosEdicaoDoc) => void;
}

const GENEROS_NOBRADE = [
  "Textual",
  "Iconográfico",
  "Sonoro",
  "Audiovisual",
  "Cartográfico",
  "Informático",
  "Textual / Tabular",
];

const NIVEIS_DESCRICAO_NOBRADE = [
  "Item",
  "Dossiê",
  "Subsérie",
  "Série",
  "Subgrupo",
  "Grupo",
  "Fundo",
];

export function ModalEditarMetadadosDoc({
  doc,
  anosExistentes,
  onFechar,
  onSolicitarSalvar,
}: ModalEditarMetadadosDocProps) {
  const [aba, setAba] = useState<"identificacao" | "arranjo" | "acesso" | "digitalih">("identificacao");

  // Dados auxiliares da API (Quadro de Arranjo & Dossiês)
  const [nosArranjo, setNosArranjo] = useState<NoQuadroArranjoItem[]>([]);
  const [dossies, setDossies] = useState<DossieItem[]>([]);

  // Aba 1: Identificação & Contexto (e-ARQ / NOBRADE)
  const [nome, setNome] = useState("");
  const [autor, setAutor] = useState("");
  const [redator, setRedator] = useState("");
  const [originador, setOriginador] = useState("");
  const [destinatario, setDestinatario] = useState("");
  const [categoria, setCategoria] = useState("");
  const [ano, setAno] = useState(2026);
  const [dataDocOriginal, setDataDocOriginal] = useState("");
  const [genero, setGenero] = useState("Textual");
  const [meio, setMeio] = useState("DIGITAL");
  const [descricao, setDescricao] = useState("");

  // Aba 2: Arranjo CODEARQ, PCD & Dossiê
  const [unidadeInformacao, setUnidadeInformacao] = useState("ARQUIVO");
  const [arranjoNoId, setArranjoNoId] = useState("NENHUM");
  const [nivelDescricao, setNivelDescricao] = useState("Item");
  const [tipoAtividade, setTipoAtividade] = useState("Atividade-Fim");
  const [codigoClassificacao, setCodigoClassificacao] = useState("");
  const [descricaoCodigo, setDescricaoCodigo] = useState("");
  const [nucleo, setNucleo] = useState("");
  const [sigla, setSigla] = useState("");
  const [dossieId, setDossieId] = useState("AVULSO");

  // Aba 3: Acesso (LAI/LGPD) & Físico (Quadro 4)
  const [statusDocumento, setStatusDocumento] = useState("ORIGINAL");
  const [nivelAcesso, setNivelAcesso] = useState("OSTENSIVO");
  const [hipoteseLegal, setHipoteseLegal] = useState("");
  const [previsaoDesclassificacao, setPrevisaoDesclassificacao] = useState("");
  const [direitosAutorais, setDireitosAutorais] = useState("");
  const [pontosAcesso, setPontosAcesso] = useState("");
  const [localizacaoFisica, setLocalizacaoFisica] = useState("");
  const [suporteFisico, setSuporteFisico] = useState("");
  const [quantidadeItensFisicos, setQuantidadeItensFisicos] = useState("");
  const [acessoFisicoPermitido, setAcessoFisicoPermitido] = useState("LIVRE_COM_SUPERVISAO");
  const [observacaoDescritiva, setObservacaoDescritiva] = useState("");

  // Aba 4: Digitalih & Metadados Técnicos (Quadros 1–3)
  const [estadoConservacao, setEstadoConservacao] = useState("Bom");
  const [higienizado, setHigienizado] = useState(true);
  const [perfilQuadro2, setPerfilQuadro2] = useState("TEXTO_IMPRESSO_COR");
  const [sistemaIluminacao, setSistemaIluminacao] = useState<string>(SISTEMAS_ILUMINACAO_OPCOES[0]);
  const [localDigitalizacao, setLocalDigitalizacao] = useState("");
  const [setorOrigem, setSetorOrigem] = useState("");
  const [softwareCaptura, setSoftwareCaptura] = useState("");
  const [softwareProcessamento, setSoftwareProcessamento] = useState("");

  useEffect(() => {
    if (!doc) return;
    setAba("identificacao");
    setNome(doc.nome || "");
    setAutor(doc.autor || "Fundação Casa de José Américo (FCJA)");
    setRedator(doc.redator || "");
    setOriginador(doc.originador || "");
    setDestinatario(doc.destinatario || "");
    setCategoria(doc.categoria || "Relatório");
    setAno(doc.ano || new Date().getFullYear());
    setDataDocOriginal(doc.dataDocumentoOriginal || String(doc.ano || ""));
    setGenero(doc.genero || "Textual");
    setMeio(doc.meio || "DIGITAL");
    setDescricao(doc.descricao || "");

    setUnidadeInformacao(doc.unidadeInformacao || "ARQUIVO");
    setArranjoNoId(doc.arranjoNoId || "NENHUM");
    setNivelDescricao(doc.nivelDescricao || "Item");
    setTipoAtividade(doc.tipoAtividade || "Atividade-Fim");
    setCodigoClassificacao(doc.codigoClassificacao || "");
    setDescricaoCodigo(doc.descricaoCodigo || "");
    setNucleo(doc.nucleo || "");
    setSigla(doc.sigla || "");
    setDossieId(doc.dossieId ? String(doc.dossieId) : "AVULSO");

    setStatusDocumento(doc.statusDocumento || "ORIGINAL");
    setNivelAcesso(doc.nivelAcesso || "OSTENSIVO");
    setHipoteseLegal(doc.hipoteseLegal || "");
    setPrevisaoDesclassificacao(doc.previsaoDesclassificacao || "");
    setDireitosAutorais(doc.direitosAutorais || "Custódia FCJA — Lei nº 9.610/1998");
    setPontosAcesso(doc.pontosAcesso || "");
    setLocalizacaoFisica(doc.localizacaoFisica || "");
    setSuporteFisico(doc.suporteFisico || "");
    setQuantidadeItensFisicos(doc.quantidadeItensFisicos || "");
    setAcessoFisicoPermitido(doc.acessoFisicoPermitido || "LIVRE_COM_SUPERVISAO");
    setObservacaoDescritiva(doc.observacaoDescritiva || "");

    setEstadoConservacao(doc.estadoConservacao || "Bom");
    setHigienizado(doc.higienizadoDesmetalizado !== false);
    setPerfilQuadro2(doc.perfilQuadro2 || "TEXTO_IMPRESSO_COR");
    setSistemaIluminacao(doc.sistemaIluminacao || SISTEMAS_ILUMINACAO_OPCOES[0]);
    setLocalDigitalizacao(doc.localDigitalizacao || "Laboratório Digitalih / GONGD / GEDA — FCJA");
    setSetorOrigem(doc.setorOrigem || "");
    setSoftwareCaptura(doc.softwareCaptura || "Estação Web SIGAD FCJA");
    setSoftwareProcessamento(doc.softwareProcessamentoImagem || "");
  }, [doc]);

  useEffect(() => {
    if (!doc) return;
    buscarQuadroArranjo()
      .then((r) => setNosArranjo(r.nos || []))
      .catch(() => setNosArranjo([]));
    buscarDossies()
      .then((lista) => setDossies(lista || []))
      .catch(() => setDossies([]));
  }, [doc]);

  const anosDisponiveis = useMemo(() => {
    const base = new Set<number>([...ANOS, ...anosExistentes, ano]);
    return [...base].sort((a, b) => a - b);
  }, [anosExistentes, ano]);

  const nosFiltradosUnidade = useMemo(() => {
    if (!unidadeInformacao || unidadeInformacao === "ADMINISTRATIVO_APEPB") return nosArranjo;
    const filtrados = nosArranjo.filter((n) => n.unidadeInformacao === unidadeInformacao);
    return filtrados.length > 0 ? filtrados : nosArranjo;
  }, [nosArranjo, unidadeInformacao]);

  const noArranjoSelecionado = useMemo(
    () => nosArranjo.find((n) => n.id === arranjoNoId) || null,
    [nosArranjo, arranjoNoId]
  );

  const qtdPalavrasChave = useMemo(
    () =>
      pontosAcesso
        .split(/[;,]/)
        .map((s) => s.trim())
        .filter((s) => s && s !== "000").length,
    [pontosAcesso]
  );

  function handleSubmeter() {
    if (!doc) return;
    const nomeLimpo = nome.trim();
    if (nomeLimpo.length < 3) {
      toast.error("Nome inválido", { description: "Informe ao menos 3 caracteres." });
      setAba("identificacao");
      return;
    }
    if (!categoria || !nucleo) {
      toast.error("Dados incompletos", { description: "Informe tipologia e núcleo de pesquisa." });
      return;
    }

    onSolicitarSalvar(doc, {
      nome: nomeLimpo,
      categoria,
      ano,
      nucleo,
      sigla: sigla.trim(),
      descricao: descricao.trim(),
      autor: autor.trim() || "Fundação Casa de José Américo (FCJA)",
      redator: redator.trim(),
      originador: originador.trim(),
      destinatario: destinatario.trim(),
      genero,
      statusDocumento,
      meio,
      nivelAcesso,
      hipoteseLegal: hipoteseLegal.trim(),
      previsaoDesclassificacao: previsaoDesclassificacao.trim(),
      tipoAtividade,
      codigoClassificacao: codigoClassificacao.trim(),
      descricaoCodigo: descricaoCodigo.trim(),
      dossieId: dossieId === "AVULSO" ? "" : dossieId,
      unidadeInformacao,
      arranjoNoId: arranjoNoId === "NENHUM" ? "" : arranjoNoId,
      nivelDescricao,
      dataDocumentoOriginal: dataDocOriginal.trim(),
      pontosAcesso: pontosAcesso.trim(),
      localizacaoFisica: localizacaoFisica.trim(),
      suporteFisico: suporteFisico.trim(),
      quantidadeItensFisicos: quantidadeItensFisicos.trim(),
      acessoFisicoPermitido,
      estadoConservacao,
      higienizadoDesmetalizado: higienizado,
      direitosAutorais: direitosAutorais.trim(),
      localDigitalizacao: localDigitalizacao.trim(),
      setorOrigem: setorOrigem.trim(),
      observacaoDescritiva: observacaoDescritiva.trim(),
      perfilQuadro2,
      sistemaIluminacao,
      softwareCaptura: softwareCaptura.trim(),
      softwareProcessamentoImagem: softwareProcessamento.trim(),
    });
  }

  return (
    <Dialog open={doc !== null} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>Retificar Metadados do Documento</span>
            {doc?.numeroProtocolo && (
              <span className="rounded bg-blue-50 border border-blue-200 px-2 py-0.5 font-mono text-xs font-semibold text-blue-800">
                {doc.numeroProtocolo}
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        {doc && (
          <BarraAutomacaoMetadadosIa
            alvo={{
              tipo: "documento_acervo",
              docId: doc.id,
              rotuloArquivo: doc.nome,
            }}
            arranjoNoIdAtual={arranjoNoId === "NENHUM" ? "" : arranjoNoId}
            onAplicarSugestoes={(s) => {
              if (s.tituloSugerido && !doc.nome.startsWith("BR_PB_FCJA")) setNome(s.tituloSugerido);
              if (s.anoProducao && s.anoProducao > 1800) setAno(s.anoProducao);
              if (s.dataDocumentoOriginal) setDataDocOriginal(s.dataDocumentoOriginal);
              if (s.tipologia) setCategoria(s.tipologia);
              if (s.genero) setGenero(s.genero);
              if (s.meio) setMeio(s.meio);
              if (s.autor) setAutor(s.autor);
              if (s.redator) setRedator(s.redator);
              if (s.originador) setOriginador(s.originador);
              if (s.destinatario) setDestinatario(s.destinatario);
              if (s.descricao) setDescricao(s.descricao);
              if (s.nucleo) {
                setNucleo(s.nucleo);
                if (s.sigla) setSigla(s.sigla.slice(0, 100));
              }
              if (s.tipoAtividade) setTipoAtividade(s.tipoAtividade);
              if (s.nivelDescricao) setNivelDescricao(s.nivelDescricao);
              if (s.dossieId) setDossieId(s.dossieId);
              if (s.arranjoNoId) {
                setArranjoNoId(s.arranjoNoId);
                if (s.unidadeInformacao) setUnidadeInformacao(s.unidadeInformacao);
                if (s.codearqCompleto) {
                  setCodigoClassificacao(s.codearqCompleto.slice(0, 50));
                  setSigla(s.codearqCompleto.slice(0, 100));
                }
                if (s.caminhoHierarquico) setDescricaoCodigo(s.caminhoHierarquico.slice(0, 255));
              } else if (s.codigoClassificacaoPcd) {
                setCodigoClassificacao(s.codigoClassificacaoPcd.slice(0, 50));
                if (s.descricaoCodigoPcd) setDescricaoCodigo(s.descricaoCodigoPcd.slice(0, 255));
              }
              if (s.statusDocumento) setStatusDocumento(s.statusDocumento);
              if (s.pontosAcesso) setPontosAcesso(s.pontosAcesso);
              if (s.nivelAcesso) setNivelAcesso(s.nivelAcesso);
              if (s.hipoteseLegal) setHipoteseLegal(s.hipoteseLegal);
              if (s.previsaoDesclassificacao) setPrevisaoDesclassificacao(s.previsaoDesclassificacao);
              if (s.localizacaoFisica) setLocalizacaoFisica(s.localizacaoFisica);
              if (s.suporteFisico) setSuporteFisico(s.suporteFisico);
              if (s.quantidadeItensFisicos) setQuantidadeItensFisicos(s.quantidadeItensFisicos);
              if (s.observacaoDescritiva) setObservacaoDescritiva(s.observacaoDescritiva);
              if (s.estadoConservacao) setEstadoConservacao(s.estadoConservacao);
              if (s.perfilQuadro2) setPerfilQuadro2(s.perfilQuadro2);
              if (s.setorOrigem) setSetorOrigem(s.setorOrigem);
              if (s.sistemaIluminacao) setSistemaIluminacao(s.sistemaIluminacao);
              if (typeof s.higienizadoDesmetalizado === "boolean") {
                setHigienizado(s.higienizadoDesmetalizado);
              }
            }}
          />
        )}

        {/* Navegação em 4 Abas */}
        <div className="flex flex-wrap gap-1.5 border-b pb-3">
          <Button
            type="button"
            size="sm"
            variant={aba === "identificacao" ? "default" : "outline"}
            onClick={() => setAba("identificacao")}
            className="gap-1.5 text-xs"
          >
            <FileText className="h-3.5 w-3.5" />
            1. Identificação &amp; Contexto
          </Button>
          <Button
            type="button"
            size="sm"
            variant={aba === "arranjo" ? "default" : "outline"}
            onClick={() => setAba("arranjo")}
            className="gap-1.5 text-xs"
          >
            <FolderTree className="h-3.5 w-3.5" />
            2. Arranjo, PCD &amp; Dossiê
          </Button>
          <Button
            type="button"
            size="sm"
            variant={aba === "acesso" ? "default" : "outline"}
            onClick={() => setAba("acesso")}
            className="gap-1.5 text-xs"
          >
            <Lock className="h-3.5 w-3.5" />
            3. Acesso (LAI/LGPD) &amp; Físico
          </Button>
          <Button
            type="button"
            size="sm"
            variant={aba === "digitalih" ? "default" : "outline"}
            onClick={() => setAba("digitalih")}
            className="gap-1.5 text-xs"
          >
            <Sliders className="h-3.5 w-3.5" />
            4. Digitalih &amp; Técnico (Q1–Q3)
          </Button>
        </div>

        {/* ABA 1: IDENTIFICAÇÃO & CONTEXTO */}
        {aba === "identificacao" && (
          <div className="space-y-3.5 text-xs">
            <div className="space-y-1.5">
              <Label htmlFor="edit-nome">Nome do arquivo / Título *</Label>
              <Input
                id="edit-nome"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-autor">Autor / Produtor Arquivístico (NOBRADE)</Label>
                <Input
                  id="edit-autor"
                  value={autor}
                  onChange={(e) => setAutor(e.target.value)}
                  placeholder="Ex: Fundação Casa de José Américo (FCJA)"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-redator">Redator / Responsável Intelectual</Label>
                <Input
                  id="edit-redator"
                  value={redator}
                  onChange={(e) => setRedator(e.target.value)}
                  placeholder="Opcional (e-ARQ 1.5)"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-originador">Originador</Label>
                <Input
                  id="edit-originador"
                  value={originador}
                  onChange={(e) => setOriginador(e.target.value)}
                  placeholder="Opcional (e-ARQ 1.6)"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-destinatario">Destinatário</Label>
                <Input
                  id="edit-destinatario"
                  value={destinatario}
                  onChange={(e) => setDestinatario(e.target.value)}
                  placeholder="Opcional (e-ARQ 1.7)"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Tipologia Documental *</Label>
                <Select value={categoria} onValueChange={setCategoria}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent className="max-h-60 overflow-y-auto">
                    {TIPOLOGIAS_MEIO.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Ano de Produção</Label>
                <Select value={String(ano)} onValueChange={(v) => setAno(Number(v))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {anosDisponiveis.map((a) => (
                      <SelectItem key={a} value={String(a)}>
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Data(s) do Original (Q4)</Label>
                <Input
                  value={dataDocOriginal}
                  onChange={(e) => setDataDocOriginal(e.target.value)}
                  placeholder="Ex: 1930, [1924?]"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Gênero Documental (Quadro 4 / NOBRADE)</Label>
                <Select value={genero} onValueChange={setGenero}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GENEROS_NOBRADE.map((g) => (
                      <SelectItem key={g} value={g}>
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Meio / Suporte Geral</Label>
                <Select value={meio} onValueChange={setMeio}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DIGITAL">Digital (Nato-digital ou Representante)</SelectItem>
                    <SelectItem value="HIBRIDO">Híbrido (Físico + Digital)</SelectItem>
                    <SelectItem value="NAO_DIGITAL">Não Digital (Apenas Físico)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-descricao">
                Descrição / Âmbito e Conteúdo (NOBRADE · <code>dc.description</code>)
              </Label>
              <Textarea
                id="edit-descricao"
                rows={3}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Contexto histórico, pessoas identificadas, local, evento, assunto..."
                className="resize-y"
              />
            </div>
          </div>
        )}

        {/* ABA 2: ARRANJO CODEARQ, PCD & DOSSIÊ */}
        {aba === "arranjo" && (
          <div className="space-y-3.5 text-xs">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Unidade de Informação FCJA</Label>
                <Select value={unidadeInformacao} onValueChange={setUnidadeInformacao}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ARQUIVO">Arquivo (AG / Memorial)</SelectItem>
                    <SelectItem value="BIBLIOTECA">Biblioteca &amp; Hemeroteca</SelectItem>
                    <SelectItem value="MUSEU">Museu Casa de José Américo</SelectItem>
                    <SelectItem value="ADMINISTRATIVO_APEPB">Administrativo (APEPB)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Nível de Descrição (NOBRADE · Q4)</Label>
                <Select value={nivelDescricao} onValueChange={setNivelDescricao}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NIVEIS_DESCRICAO_NOBRADE.map((nv) => (
                      <SelectItem key={nv} value={nv}>
                        {nv}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Tipo de Atividade (PCD)</Label>
                <Select value={tipoAtividade} onValueChange={setTipoAtividade}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Atividade-Fim">Atividade-Fim (Núcleos / Acervo)</SelectItem>
                    <SelectItem value="Atividade-Meio">Atividade-Meio (APEPB)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Nível do Quadro de Arranjo FCJA (CODEARQ)</Label>
              <Select
                value={arranjoNoId}
                onValueChange={(v) => {
                  setArranjoNoId(v);
                  const no = nosArranjo.find((n) => n.id === v);
                  if (no) {
                    setUnidadeInformacao(no.unidadeInformacao);
                    setCodigoClassificacao(no.codearqCompleto.slice(0, 50));
                    setDescricaoCodigo(no.caminhoHierarquico.slice(0, 255));
                    setSigla(no.codearqCompleto.slice(0, 100));
                  }
                }}
              >
                <SelectTrigger className="[&>span]:truncate">
                  <SelectValue placeholder="Selecione um nível do Quadro de Arranjo" />
                </SelectTrigger>
                <SelectContent className="max-h-72 max-w-[min(90vw,44rem)]">
                  <SelectItem value="NENHUM">Sem vínculo direto ao Quadro de Arranjo</SelectItem>
                  {nosFiltradosUnidade.map((n) => (
                    <SelectItem key={n.id} value={n.id} className="whitespace-normal">
                      [{n.nivelDescricao}] {n.codearqCompleto} — {n.titulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {noArranjoSelecionado && (
                <p className="rounded-md bg-indigo-50 border border-indigo-200 px-2.5 py-1.5 text-[11px] text-indigo-900">
                  <strong>CODEARQ:</strong> <span className="font-mono">{noArranjoSelecionado.codearqCompleto}</span>
                  <br />
                  <span>{noArranjoSelecionado.caminhoHierarquico}</span>
                </p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Código de Classificação (PCD / CODEARQ)</Label>
                <Input
                  value={codigoClassificacao}
                  onChange={(e) => setCodigoClassificacao(e.target.value)}
                  placeholder="Ex: FIM.100.01.001 ou BR_PB_FCJA..."
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Descrição da Classe / Arranjo</Label>
                <Input
                  value={descricaoCodigo}
                  onChange={(e) => setDescricaoCodigo(e.target.value)}
                  placeholder="Descrição da classe documental ou caminho hierárquico"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2 min-w-0">
                <Label>Núcleo de Pesquisa / Produtor *</Label>
                <Select value={nucleo} onValueChange={setNucleo}>
                  <SelectTrigger className="w-full [&>span]:truncate text-left">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent className="max-w-[min(90vw,42rem)]">
                    {NUCLEOS.filter((n) => n !== "Todos").map((n) => (
                      <SelectItem key={n} value={n} className="whitespace-normal">
                        {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Sigla NOBRADE / Núcleo</Label>
                <Input value={sigla} onChange={(e) => setSigla(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Dossiê / Processo (Unidade de Arquivamento)</Label>
              <Select value={dossieId} onValueChange={setDossieId}>
                <SelectTrigger className="[&>span]:truncate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-64 max-w-[min(90vw,42rem)]">
                  <SelectItem value="AVULSO">Documento Avulso (Sem juntada a Dossiê)</SelectItem>
                  {dossies.map((d) => (
                    <SelectItem key={d.id} value={String(d.id)}>
                      {d.codigoDossie} — {d.titulo} ({d.statusDossie})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        {/* ABA 3: ACESSO (LAI/LGPD) & FÍSICO (QUADRO 4) */}
        {aba === "acesso" && (
          <div className="space-y-3.5 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Status do Documento</Label>
                <Select value={statusDocumento} onValueChange={setStatusDocumento}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUS_DOCUMENTO_OPCOES.map((op) => (
                      <SelectItem key={op.valor} value={op.valor}>
                        {op.rotulo}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Nível de Acesso (LAI / LGPD)</Label>
                <Select value={nivelAcesso} onValueChange={setNivelAcesso}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NIVEIS_ACESSO_OPCOES.map((op) => (
                      <SelectItem key={op.valor} value={op.valor}>
                        {op.rotulo}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {nivelAcesso !== "OSTENSIVO" && (
              <div className="grid gap-3 sm:grid-cols-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-amber-950">Fundamentação / Hipótese Legal (LAI / LGPD)</Label>
                  <Input
                    value={hipoteseLegal}
                    onChange={(e) => setHipoteseLegal(e.target.value)}
                    placeholder="Ex: Art. 31 da Lei 12.527/2011 (Informação Pessoal)"
                    className="bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-amber-950">Previsão de Desclassificação</Label>
                  <Input
                    value={previsaoDesclassificacao}
                    onChange={(e) => setPrevisaoDesclassificacao(e.target.value)}
                    placeholder="Ex: 2046 ou Evento"
                    className="bg-white"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label>Pontos de Acesso / Palavras-chave (3 a 5 termos — Quadro 4)</Label>
                {qtdPalavrasChave > 0 && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      qtdPalavrasChave >= 3 && qtdPalavrasChave <= 5
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {qtdPalavrasChave} termo(s) {qtdPalavrasChave >= 3 && qtdPalavrasChave <= 5 ? "✓" : "(ideal: 3 a 5)"}
                  </span>
                )}
              </div>
              <Input
                value={pontosAcesso}
                onChange={(e) => setPontosAcesso(e.target.value)}
                placeholder="Ex: Revolução de 1930; João Pessoa; Correspondência política"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Direitos Autorais (Lei nº 9.610/1998)</Label>
                <Input
                  value={direitosAutorais}
                  onChange={(e) => setDireitosAutorais(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Possibilidade de Acesso Físico (Quadro 4)</Label>
                <Select value={acessoFisicoPermitido} onValueChange={setAcessoFisicoPermitido}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACESSO_FISICO_OPCOES.map((op) => (
                      <SelectItem key={op.valor} value={op.valor}>
                        {op.rotulo}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-3">
                <Label>Localização Física (Sala, Estante, Prateleira, Caixa, Capilha — Quadro 4)</Label>
                <Input
                  value={localizacaoFisica}
                  onChange={(e) => setLocalizacaoFisica(e.target.value)}
                  placeholder="Ex: Sala 02, Estante B, Prateleira 3, Caixa 14, Capilha 05"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Suporte Físico</Label>
                <Select
                  value={suporteFisico || "NAO_INFORMADO"}
                  onValueChange={(v) => setSuporteFisico(v === "NAO_INFORMADO" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o suporte físico" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NAO_INFORMADO">Não informado / Digital</SelectItem>
                    {SUPORTES_FISICOS_OPCOES.map((sup) => (
                      <SelectItem key={sup} value={sup}>
                        {sup}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Quantidade de Itens Físicos</Label>
                <Input
                  value={quantidadeItensFisicos}
                  onChange={(e) => setQuantidadeItensFisicos(e.target.value)}
                  placeholder="Ex: 12 fls., 1 foto"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Observação Descritiva (Quadro 4 — dados sensíveis, anexos, rasgos, notas)</Label>
              <Textarea
                rows={2}
                value={observacaoDescritiva}
                onChange={(e) => setObservacaoDescritiva(e.target.value)}
                placeholder="Outras observações relevantes sobre o original ou seu acesso..."
              />
            </div>
          </div>
        )}

        {/* ABA 4: DIGITALIH & METADADOS TÉCNICOS (QUADROS 1–3) */}
        {aba === "digitalih" && (
          <div className="space-y-3.5 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Estado de Conservação (Quadro 1 / Quadro 4)</Label>
                <Select value={estadoConservacao} onValueChange={setEstadoConservacao}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Bom">Bom</SelectItem>
                    <SelectItem value="Regular (Com manchas/dobras)">Regular (Manchas/Dobras)</SelectItem>
                    <SelectItem value="Frágil (Suporte delicado)">Frágil (Manuseio restrito)</SelectItem>
                    <SelectItem value="Em Restauração">Em Restauração</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Preparo Físico (Quadro 1)</Label>
                <label className="flex h-9 cursor-pointer items-center gap-2 rounded-md border bg-slate-50 px-3 text-xs font-medium text-slate-800">
                  <Checkbox
                    checked={higienizado}
                    onCheckedChange={(v) => setHigienizado(v === true)}
                  />
                  Documento higienizado e desmetalizado antes da digitalização
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Perfil de Matriz Digital (Quadro 2 — 11 Padrões FCJA)</Label>
              <Select value={perfilQuadro2} onValueChange={setPerfilQuadro2}>
                <SelectTrigger className="[&>span]:truncate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {PERFIS_QUADRO2_FALLBACK.map((p) => (
                    <SelectItem key={p.codigo} value={p.codigo}>
                      {p.rotulo} — {p.resumo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Ao salvar, o SIGAD reavalia automaticamente a conformidade do arquivo frente ao perfil selecionado do Quadro 2.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Sistema de Iluminação (Quadro 3)</Label>
                <Select value={sistemaIluminacao} onValueChange={setSistemaIluminacao}>
                  <SelectTrigger className="[&>span]:truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SISTEMAS_ILUMINACAO_OPCOES.map((ilum) => (
                      <SelectItem key={ilum} value={ilum}>
                        {ilum}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Setor de Origem (Quadro 1)</Label>
                <Input
                  value={setorOrigem}
                  onChange={(e) => setSetorOrigem(e.target.value)}
                  placeholder="Ex: Arquivo Geral / Hemeroteca / Museu"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Local da Digitalização (Quadro 4)</Label>
              <Input
                value={localDigitalizacao}
                onChange={(e) => setLocalDigitalizacao(e.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Software de Captura (Quadro 3)</Label>
                <Input
                  value={softwareCaptura}
                  onChange={(e) => setSoftwareCaptura(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Software de Processamento — Derivadas (Quadro 3)</Label>
                <Input
                  value={softwareProcessamento}
                  onChange={(e) => setSoftwareProcessamento(e.target.value)}
                  placeholder="Apenas derivadas (Matriz nunca é editada)"
                />
              </div>
            </div>

            {/* Resumo técnico imutável extraído automaticamente */}
            {doc && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1 text-[11px] text-slate-700">
                <p className="font-bold text-slate-900">Metadados Técnicos Imutáveis Extraídos do Arquivo (Quadro 3)</p>
                <p>
                  <strong>Resolução / Pixels:</strong> {doc.resolucaoDpi ? `${doc.resolucaoDpi} DPI` : "—"} ·{" "}
                  {doc.larguraPx && doc.alturaPx ? `${doc.larguraPx}×${doc.alturaPx} px` : "—"} ·{" "}
                  <strong>Dimensões:</strong> {doc.dimensoesFisicas || "—"}
                </p>
                <p>
                  <strong>Cor / Compressão:</strong> {doc.modoCor || "—"} {doc.profundidadeCor ? `(${doc.profundidadeCor})` : ""} ·{" "}
                  {doc.compressaoMatriz || "—"}
                </p>
                <p className="font-mono break-all">
                  <strong>SHA-256:</strong> {doc.hashSha256 || "—"}
                </p>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="pt-2 border-t">
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button onClick={handleSubmeter}>Salvar e Auditar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

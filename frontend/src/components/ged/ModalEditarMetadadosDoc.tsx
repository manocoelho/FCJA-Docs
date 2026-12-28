import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  FileText,
  FolderKanban,
  FolderTree,
  Layers,
  Lock,
  Sliders,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
  CLASSES_FIM_PADRAO,
  NIVEIS_ACESSO_OPCOES,
  NUCLEOS,
  SIGLA_POR_NUCLEO,
  STATUS_DOCUMENTO_OPCOES,
  SUPORTES_FISICOS_OPCOES,
  derivarAnoProtocoloSigad,
  obterTipologiasDocumentaisUnificadas,
  type Doc,
} from "@/components/ged/data";
import { TIPOLOGIAS_MEIO } from "@/components/ged/codigos";
import { SeletorHierarquico } from "@/components/ged/SeletorHierarquico";
import type { DadosEdicaoDoc } from "@/hooks/useAcervoSigad";
import {
  buscarClassesPcd,
  buscarDossies,
  type ClassePcdItem,
  type DossieItem,
} from "@/lib/pcd-dossie-api";
import {
  buscarQuadroArranjo,
  sugerirNomesLoteCodearq,
  sugerirNomesLoteSiglaNucleo,
  type NoQuadroArranjoItem,
} from "@/lib/quadro-arranjo-api";
import {
  ACESSO_FISICO_OPCOES,
  PERFIS_QUADRO2_FALLBACK,
  SISTEMAS_ILUMINACAO_OPCOES,
} from "@/lib/digitalih-workflow-api";
import { BarraAutomacaoMetadadosIa } from "@/components/ged/BarraAutomacaoMetadadosIa";

interface ModalEditarMetadadosDocProps {
  doc: Doc | null;
  anosExistentes?: number[];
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
  onFechar,
  onSolicitarSalvar,
}: ModalEditarMetadadosDocProps) {
  const [aba, setAba] = useState<"identificacao" | "arranjo" | "acesso" | "digitalih">(
    "identificacao"
  );

  const tipologiasBase = useMemo(
    () => obterTipologiasDocumentaisUnificadas(TIPOLOGIAS_MEIO),
    []
  );

  // Dados auxiliares da API (Quadro de Arranjo, Classes PCD-Fim & Dossiês)
  const [nosArranjo, setNosArranjo] = useState<NoQuadroArranjoItem[]>([]);
  const [dossies, setDossies] = useState<DossieItem[]>([]);
  const [classesFim, setClassesFim] = useState<
    ReadonlyArray<{
      codigo: string;
      titulo: string;
      destinacaoFinal: string;
      observacoesTtd?: string | undefined;
    }>
  >(CLASSES_FIM_PADRAO);

  // Aba 1: Identificação & Contexto (e-ARQ / NOBRADE — sem Ano ou Meio duplicados)
  const [nome, setNome] = useState("");
  const [autor, setAutor] = useState("");
  const [redator, setRedator] = useState("");
  const [originador, setOriginador] = useState("");
  const [destinatario, setDestinatario] = useState("");
  const [categoria, setCategoria] = useState("");
  const [dataDocOriginal, setDataDocOriginal] = useState("");
  const [genero, setGenero] = useState("Textual");
  const [descricao, setDescricao] = useState("");

  // Aba 2: Arranjo CODEARQ, PCD & Dossiê (3 Modos Unificados sem campos repetidos)
  const [modoClassificacao, setModoClassificacao] = useState<
    "ARRANJO_FCJA" | "PCD_FIM" | "PCD_MEIO"
  >("ARRANJO_FCJA");
  const [unidadeInformacao, setUnidadeInformacao] = useState("ARQUIVO");
  const [arranjoNoId, setArranjoNoId] = useState("");
  const [nivelDescricao, setNivelDescricao] = useState("Item");
  const [tipoAtividade, setTipoAtividade] = useState("Atividade-Fim");
  const [codigoClassificacao, setCodigoClassificacao] = useState("");
  const [descricaoCodigo, setDescricaoCodigo] = useState("");
  const [nucleo, setNucleo] = useState("");
  const [sigla, setSigla] = useState("");
  const [dossieId, setDossieId] = useState("AVULSO");

  // Aba 3: Acesso (LAI/LGPD) & Suporte Físico (Quadro 4)
  const [statusDocumento, setStatusDocumento] = useState("ORIGINAL");
  const [nivelAcesso, setNivelAcesso] = useState("OSTENSIVO");
  const [meio, setMeio] = useState("DIGITAL");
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
  const [sistemaIluminacao, setSistemaIluminacao] = useState<string>(
    SISTEMAS_ILUMINACAO_OPCOES[0]
  );
  const [localDigitalizacao, setLocalDigitalizacao] = useState("");
  const [setorOrigem, setSetorOrigem] = useState("");
  const [softwareCaptura, setSoftwareCaptura] = useState("");
  const [softwareProcessamento, setSoftwareProcessamento] = useState("");
  const [renomeandoPadrao, setRenomeandoPadrao] = useState(false);

  async function handleRenomearPelaSiglaNucleo() {
    if (!doc) return;
    const sigNuc = SIGLA_POR_NUCLEO[nucleo] || "";
    if (!sigNuc) {
      toast.error("Selecione um Núcleo Produtor válido na Aba 2 para renomear pela sigla.");
      return;
    }
    setRenomeandoPadrao(true);
    try {
      const arqRef = nome.trim() || doc.nome;
      const resp = await sugerirNomesLoteSiglaNucleo(sigNuc, [arqRef], nucleo);
      const novo = resp.sugestoes[0]?.padronizadoSiglaNucleo;
      if (novo) {
        setNome(novo);
        toast.success(`Nome padronizado pela Sigla do Núcleo: ${novo}`);
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao gerar nome pela sigla do núcleo.");
    } finally {
      setRenomeandoPadrao(false);
    }
  }

  async function handleRenomearPeloCodearq() {
    if (!doc || !noArranjoSelecionado) {
      toast.error("Selecione um nível do Quadro de Arranjo na Aba 2.");
      return;
    }
    setRenomeandoPadrao(true);
    try {
      const arqRef = nome.trim() || doc.nome;
      const resp = await sugerirNomesLoteCodearq(noArranjoSelecionado.id, [arqRef]);
      const novo = resp.sugestoes[0]?.padronizadoCodearq;
      if (novo) {
        setNome(novo);
        toast.success(`Nome padronizado pelo CODEARQ: ${novo}`);
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao gerar nome pelo CODEARQ.");
    } finally {
      setRenomeandoPadrao(false);
    }
  }

  useEffect(() => {
    if (!doc) return;
    setAba("identificacao");
    setNome(doc.nome || "");
    setAutor(doc.autor || "Fundação Casa de José Américo (FCJA)");
    setRedator(doc.redator || "");
    setOriginador(doc.originador || "");
    setDestinatario(doc.destinatario || "");
    setCategoria(doc.categoria || "Relatório");
    setDataDocOriginal(doc.dataDocumentoOriginal || String(doc.ano || new Date().getFullYear()));
    setGenero(doc.genero || "Textual");
    setDescricao(doc.descricao || "");

    const temArranjo =
      Boolean(doc.arranjoNoId && doc.arranjoNoId !== "NENHUM") ||
      (doc.codigoClassificacao || "").startsWith("BR_PB_FCJA");
    const ehMeio =
      !temArranjo &&
      (doc.tipoAtividade === "Atividade-Meio" ||
        doc.unidadeInformacao === "ADMINISTRATIVO_APEPB");

    setModoClassificacao(temArranjo ? "ARRANJO_FCJA" : ehMeio ? "PCD_MEIO" : "PCD_FIM");
    setUnidadeInformacao(doc.unidadeInformacao || "ARQUIVO");
    setArranjoNoId(doc.arranjoNoId || "");
    setNivelDescricao(doc.nivelDescricao || "Item");
    setTipoAtividade(ehMeio ? "Atividade-Meio" : "Atividade-Fim");
    setCodigoClassificacao(doc.codigoClassificacao || "");
    setDescricaoCodigo(doc.descricaoCodigo || "");
    setNucleo(doc.nucleo || "");
    setSigla(doc.sigla || SIGLA_POR_NUCLEO[doc.nucleo || ""] || "");
    setDossieId(doc.dossieId ? String(doc.dossieId) : "AVULSO");

    setStatusDocumento(doc.statusDocumento || "ORIGINAL");
    setNivelAcesso(doc.nivelAcesso || "OSTENSIVO");
    setMeio(doc.meio || "DIGITAL");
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
    setLocalDigitalizacao(
      doc.localDigitalizacao || "Laboratório Digitalih / GONGD / GEDA — FCJA"
    );
    setSetorOrigem(doc.setorOrigem || "");
    setSoftwareCaptura(doc.softwareCaptura || "Estação Web SIGAD FCJA");
    setSoftwareProcessamento(doc.softwareProcessamentoImagem || "");
  }, [doc]);

  useEffect(() => {
    if (!doc) return;
    buscarQuadroArranjo()
      .then((r) => {
        const lista = r.nos || [];
        setNosArranjo(lista);
        if (!doc.arranjoNoId && (doc.codigoClassificacao || "").startsWith("BR_PB_FCJA")) {
          const match = lista.find((n) => n.codearqCompleto === doc.codigoClassificacao);
          if (match) setArranjoNoId(match.id);
        }
      })
      .catch(() => setNosArranjo([]));
    buscarDossies()
      .then((lista) => setDossies(lista || []))
      .catch(() => setDossies([]));
    buscarClassesPcd("Atividade-Fim")
      .then((lista: ClassePcdItem[]) => {
        if (lista && lista.length > 0) {
          setClassesFim(
            lista.map((c) => ({
              codigo: c.codigo,
              titulo: c.titulo,
              destinacaoFinal: c.destinacaoFinal,
              observacoesTtd: c.observacoesTtd,
            }))
          );
        }
      })
      .catch(() => {});
  }, [doc]);

  const tipologiasDisponiveis = useMemo(() => {
    if (categoria && !tipologiasBase.includes(categoria)) {
      return [categoria, ...tipologiasBase];
    }
    return tipologiasBase;
  }, [categoria, tipologiasBase]);

  const nosFiltradosUnidade = useMemo(() => {
    if (!unidadeInformacao || unidadeInformacao === "TODAS" || unidadeInformacao === "ADMINISTRATIVO_APEPB") {
      return nosArranjo;
    }
    const filtrados = nosArranjo.filter((n) => n.unidadeInformacao === unidadeInformacao);
    return filtrados.length > 0 ? filtrados : nosArranjo;
  }, [nosArranjo, unidadeInformacao]);

  const noArranjoSelecionado = useMemo(
    () => nosArranjo.find((n) => n.id === arranjoNoId) || null,
    [nosArranjo, arranjoNoId]
  );

  const anoDerivado = useMemo(
    () => derivarAnoProtocoloSigad(dataDocOriginal, doc?.ano),
    [dataDocOriginal, doc?.ano]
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

    const siglaEfetiva =
      modoClassificacao === "ARRANJO_FCJA" && noArranjoSelecionado
        ? noArranjoSelecionado.codearqCompleto.slice(0, 100)
        : (SIGLA_POR_NUCLEO[nucleo] || sigla || "BR_PB_FCJA").slice(0, 100);

    const unidadeEfetiva =
      modoClassificacao === "ARRANJO_FCJA" && noArranjoSelecionado
        ? noArranjoSelecionado.unidadeInformacao
        : modoClassificacao === "PCD_MEIO"
        ? "ADMINISTRATIVO_APEPB"
        : unidadeInformacao === "TODAS" || unidadeInformacao === "ADMINISTRATIVO_APEPB"
        ? "ARQUIVO"
        : unidadeInformacao;

    onSolicitarSalvar(doc, {
      nome: nomeLimpo,
      categoria,
      ano: anoDerivado,
      nucleo,
      sigla: siglaEfetiva,
      descricao: descricao.trim(),
      autor: autor.trim() || "Fundação Casa de José Américo (FCJA)",
      redator: redator.trim(),
      originador: originador.trim(),
      destinatario: destinatario.trim(),
      genero,
      statusDocumento,
      meio,
      nivelAcesso,
      hipoteseLegal: nivelAcesso !== "OSTENSIVO" ? hipoteseLegal.trim() : "",
      previsaoDesclassificacao: nivelAcesso !== "OSTENSIVO" ? previsaoDesclassificacao.trim() : "",
      tipoAtividade: modoClassificacao === "PCD_MEIO" ? "Atividade-Meio" : "Atividade-Fim",
      codigoClassificacao: codigoClassificacao.trim(),
      descricaoCodigo: descricaoCodigo.trim(),
      dossieId: dossieId === "AVULSO" ? "" : dossieId,
      unidadeInformacao: unidadeEfetiva,
      arranjoNoId: modoClassificacao === "ARRANJO_FCJA" ? arranjoNoId : "",
      nivelDescricao,
      dataDocumentoOriginal: dataDocOriginal.trim() || String(anoDerivado),
      pontosAcesso: pontosAcesso.trim(),
      localizacaoFisica: meio !== "DIGITAL" ? localizacaoFisica.trim() : "",
      suporteFisico: meio !== "DIGITAL" ? suporteFisico.trim() : "",
      quantidadeItensFisicos: meio !== "DIGITAL" ? quantidadeItensFisicos.trim() : "",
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
            arranjoNoIdAtual={modoClassificacao === "ARRANJO_FCJA" ? arranjoNoId : ""}
            onAplicarSugestoes={(s) => {
              if (s.tituloSugerido && !doc.nome.startsWith("BR_PB_FCJA")) {
                setNome(s.tituloSugerido);
              }
              if (s.dataDocumentoOriginal) {
                setDataDocOriginal(s.dataDocumentoOriginal);
              } else if (s.anoProducao && s.anoProducao > 1800) {
                setDataDocOriginal(String(s.anoProducao));
              }
              if (s.tipologia) setCategoria(s.tipologia);
              if (s.genero) setGenero(s.genero);
              if (s.autor) setAutor(s.autor);
              if (s.redator) setRedator(s.redator);
              if (s.originador) setOriginador(s.originador);
              if (s.destinatario) setDestinatario(s.destinatario);
              if (s.descricao) setDescricao(s.descricao);
              if (s.nucleo) {
                setNucleo(s.nucleo);
                if (s.sigla) setSigla(s.sigla.slice(0, 100));
              }
              if (s.nivelDescricao) setNivelDescricao(s.nivelDescricao);
              if (s.dossieId) setDossieId(s.dossieId);
              if (s.arranjoNoId) {
                setModoClassificacao("ARRANJO_FCJA");
                setTipoAtividade("Atividade-Fim");
                setArranjoNoId(s.arranjoNoId);
                if (s.unidadeInformacao) setUnidadeInformacao(s.unidadeInformacao);
                if (s.codearqCompleto) {
                  setCodigoClassificacao(s.codearqCompleto.slice(0, 50));
                  setSigla(s.codearqCompleto.slice(0, 100));
                }
                if (s.caminhoHierarquico) setDescricaoCodigo(s.caminhoHierarquico.slice(0, 255));
              } else if (s.codigoClassificacaoPcd) {
                const tpAtiv = s.tipoAtividade || "Atividade-Fim";
                setTipoAtividade(tpAtiv);
                setModoClassificacao(tpAtiv === "Atividade-Meio" ? "PCD_MEIO" : "PCD_FIM");
                setCodigoClassificacao(s.codigoClassificacaoPcd.slice(0, 50));
                if (s.descricaoCodigoPcd) setDescricaoCodigo(s.descricaoCodigoPcd.slice(0, 255));
              }
              if (s.statusDocumento) setStatusDocumento(s.statusDocumento);
              if (s.meio) {
                setMeio(s.meio);
              } else if (s.localizacaoFisica || s.suporteFisico) {
                setMeio("HIBRIDO");
              }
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

        {/* Navegação em 4 Abas (Sem Campos Repetidos) */}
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
            3. Acesso (LAI/LGPD) &amp; Suporte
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="edit-nome">Nome do arquivo / Título *</Label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {SIGLA_POR_NUCLEO[nucleo] && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={renomeandoPadrao}
                      onClick={handleRenomearPelaSiglaNucleo}
                      className="h-6 gap-1 border-blue-300 bg-blue-50 px-2 text-[11px] font-semibold text-blue-900 hover:bg-blue-100"
                    >
                      <Wand2 className="h-3 w-3 text-blue-700" />
                      Renomear pela Sigla do Núcleo
                    </Button>
                  )}
                  {modoClassificacao === "ARRANJO_FCJA" && noArranjoSelecionado && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={renomeandoPadrao}
                      onClick={handleRenomearPeloCodearq}
                      className="h-6 gap-1 border-indigo-300 bg-indigo-50 px-2 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-100"
                    >
                      <Wand2 className="h-3 w-3 text-indigo-700" />
                      Renomear pelo CODEARQ
                    </Button>
                  )}
                </div>
              </div>
              <Input
                id="edit-nome"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <Label>Data(s) / Ano de Produção (Q4)</Label>
                  <span className="font-mono text-[10px] text-slate-500">NUP: {anoDerivado}</span>
                </div>
                <Input
                  value={dataDocOriginal}
                  onChange={(e) => setDataDocOriginal(e.target.value)}
                  placeholder="Ex: 2026, 1930, [1924?], 1921-1926"
                />
              </div>

              <div className="space-y-1.5">
                <Label>Tipologia Documental *</Label>
                <Select value={categoria} onValueChange={setCategoria}>
                  <SelectTrigger className="[&>span]:truncate">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent className="max-h-64 overflow-y-auto">
                    {tipologiasDisponiveis.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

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

            <div className="space-y-1.5">
              <Label htmlFor="edit-descricao">
                Descrição / Âmbito e Conteúdo (NOBRADE · <code>dc.description</code>)
              </Label>
              <Textarea
                id="edit-descricao"
                rows={3}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Resumo intelectual e contexto histórico (pessoas identificadas, local, evento ou assunto principal)..."
                className="resize-y"
              />
            </div>
          </div>
        )}

        {/* ABA 2: ARRANJO CODEARQ, PCD & DOSSIÊ (UNIFICADA SEM DUPLICAÇÕES) */}
        {aba === "arranjo" && (
          <div className="space-y-3.5 text-xs">
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="space-y-1.5 sm:col-span-6 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label>Núcleo de Pesquisa / Produtor *</Label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SIGLA_POR_NUCLEO[nucleo] && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                        {SIGLA_POR_NUCLEO[nucleo]}
                      </span>
                    )}
                    {SIGLA_POR_NUCLEO[nucleo] && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={renomeandoPadrao}
                        onClick={handleRenomearPelaSiglaNucleo}
                        className="h-6 gap-1 border-blue-300 bg-blue-50 px-2 text-[11px] font-semibold text-blue-900 hover:bg-blue-100"
                      >
                        <Wand2 className="h-3 w-3 text-blue-700" />
                        Renomear pela Sigla
                      </Button>
                    )}
                  </div>
                </div>
                <Select
                  value={nucleo}
                  onValueChange={(v) => {
                    setNucleo(v);
                    if (modoClassificacao !== "ARRANJO_FCJA") {
                      setSigla(SIGLA_POR_NUCLEO[v] || "");
                    }
                  }}
                >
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

              <div className="space-y-1.5 sm:col-span-2">
                <Label>Nível (Q4)</Label>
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

              <div className="space-y-1.5 sm:col-span-4 min-w-0">
                <Label className="flex items-center gap-1">
                  <FolderKanban className="h-3.5 w-3.5 text-purple-600" />
                  Dossiê / Processo
                </Label>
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

            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
              <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-600">
                <Layers className="h-3.5 w-3.5 text-blue-600" />
                Regime de Classificação Documental
              </div>

              <div className="inline-flex flex-wrap rounded-xl border bg-slate-100 p-1 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setModoClassificacao("ARRANJO_FCJA");
                    setTipoAtividade("Atividade-Fim");
                    const alvoNo =
                      noArranjoSelecionado ||
                      nosArranjo.find((n) => n.unidadeInformacao === "ARQUIVO") ||
                      nosArranjo[0];
                    if (alvoNo) {
                      setArranjoNoId(alvoNo.id);
                      setUnidadeInformacao(alvoNo.unidadeInformacao);
                      setCodigoClassificacao(alvoNo.codearqCompleto.slice(0, 50));
                      setDescricaoCodigo(alvoNo.caminhoHierarquico.slice(0, 255));
                      setSigla(alvoNo.codearqCompleto.slice(0, 100));
                    }
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all ${
                    modoClassificacao === "ARRANJO_FCJA"
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Quadro de Arranjo FCJA
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModoClassificacao("PCD_FIM");
                    setTipoAtividade("Atividade-Fim");
                    setSigla(SIGLA_POR_NUCLEO[nucleo] || "BR_PB_FCJA");
                    if (!codigoClassificacao.startsWith("FIM.") && classesFim[0]) {
                      setCodigoClassificacao(classesFim[0].codigo);
                      setDescricaoCodigo(classesFim[0].titulo);
                    }
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all ${
                    modoClassificacao === "PCD_FIM"
                      ? "bg-purple-600 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Atividade-Fim (Núcleos)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModoClassificacao("PCD_MEIO");
                    setTipoAtividade("Atividade-Meio");
                    setUnidadeInformacao("ADMINISTRATIVO_APEPB");
                    setSigla(SIGLA_POR_NUCLEO[nucleo] || "BR_PB_FCJA");
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all ${
                    modoClassificacao === "PCD_MEIO"
                      ? "bg-white text-blue-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Atividade-Meio (APEPB)
                </button>
              </div>
            </div>

            {modoClassificacao === "ARRANJO_FCJA" ? (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-12">
                  <div className="space-y-1.5 sm:col-span-4">
                    <Label className="font-semibold text-indigo-950">
                      Unidade de Informação FCJA
                    </Label>
                    <Select
                      value={
                        unidadeInformacao === "ADMINISTRATIVO_APEPB"
                          ? "ARQUIVO"
                          : unidadeInformacao
                      }
                      onValueChange={(u) => {
                        setUnidadeInformacao(u);
                        const candidato = nosArranjo.find(
                          (n) => u === "TODAS" || n.unidadeInformacao === u
                        );
                        if (candidato) {
                          setArranjoNoId(candidato.id);
                          setCodigoClassificacao(candidato.codearqCompleto.slice(0, 50));
                          setDescricaoCodigo(candidato.caminhoHierarquico.slice(0, 255));
                          setSigla(candidato.codearqCompleto.slice(0, 100));
                        }
                      }}
                    >
                      <SelectTrigger className="bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ARQUIVO">Arquivo (AG / Memorial)</SelectItem>
                        <SelectItem value="BIBLIOTECA">Biblioteca &amp; Hemeroteca</SelectItem>
                        <SelectItem value="MUSEU">Museu Casa de José Américo</SelectItem>
                        <SelectItem value="TODAS">Todas as Unidades</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 sm:col-span-8">
                    <Label className="font-semibold text-indigo-950">
                      Nível do Quadro de Arranjo FCJA (Fundo → Subsérie)
                    </Label>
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
                      <SelectTrigger className="[&>span]:truncate bg-white">
                        <SelectValue placeholder="Selecione um nível do Quadro de Arranjo..." />
                      </SelectTrigger>
                      <SelectContent className="max-h-72 max-w-[min(90vw,44rem)]">
                        {nosFiltradosUnidade.map((n) => (
                          <SelectItem key={n.id} value={n.id} className="whitespace-normal">
                            [{n.nivelDescricao}] {n.codearqCompleto} — {n.titulo}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {noArranjoSelecionado && (
                  <p className="rounded-md bg-white border border-indigo-200 px-3 py-2 text-[11px] text-indigo-900">
                    <strong>CODEARQ Selecionado:</strong>{" "}
                    <code className="font-mono font-bold">{noArranjoSelecionado.codearqCompleto}</code>
                    <span className="block text-slate-600 mt-0.5">
                      {noArranjoSelecionado.caminhoHierarquico}
                    </span>
                  </p>
                )}
              </div>
            ) : modoClassificacao === "PCD_MEIO" ? (
              <SeletorHierarquico
                codigoInicial={codigoClassificacao}
                onSelecionar={(cod, desc) => {
                  setCodigoClassificacao(cod);
                  setDescricaoCodigo(desc);
                }}
              />
            ) : (
              <div className="rounded-xl border border-purple-200 bg-purple-50/40 p-4 space-y-2">
                <Label className="font-semibold text-purple-950">
                  Classe de Atividade-Fim da FCJA (PCD / TTD — Guarda Permanente)
                </Label>
                <Select
                  value={codigoClassificacao || classesFim[0]?.codigo || "FIM.100.01.001"}
                  onValueChange={(cod) => {
                    const cl = classesFim.find((c) => c.codigo === cod);
                    setCodigoClassificacao(cod);
                    setDescricaoCodigo(cl?.titulo || "");
                  }}
                >
                  <SelectTrigger className="[&>span]:truncate bg-white">
                    <SelectValue placeholder="Selecione a classe finalística..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-72 max-w-[min(90vw,44rem)]">
                    {classesFim.map((c) => (
                      <SelectItem key={c.codigo} value={c.codigo} className="whitespace-normal">
                        {c.codigo} — {c.titulo}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-purple-800 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-purple-600 shrink-0" />
                  Guarda Permanente Automática (RDC-Arq / Archivematica).
                </p>
              </div>
            )}
          </div>
        )}

        {/* ABA 3: ACESSO (LAI/LGPD) & SUPORTE FÍSICO (QUADRO 4) */}
        {aba === "acesso" && (
          <div className="space-y-3.5 text-xs">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Status Diplomático</Label>
                <Select value={statusDocumento} onValueChange={setStatusDocumento}>
                  <SelectTrigger className="[&>span]:truncate">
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
                  <SelectTrigger className="[&>span]:truncate">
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

              <div className="space-y-1.5">
                <Label>Meio / Natureza do Suporte</Label>
                <Select
                  value={meio}
                  onValueChange={(v) => {
                    setMeio(v);
                    if (v !== "DIGITAL" && !suporteFisico) {
                      setSuporteFisico(SUPORTES_FISICOS_OPCOES[0]);
                    }
                  }}
                >
                  <SelectTrigger className="[&>span]:truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DIGITAL">Nato-Digital (Somente digital)</SelectItem>
                    <SelectItem value="HIBRIDO">Digitalizado / Híbrido (Com original físico)</SelectItem>
                    {(doc?.meio === "NAO_DIGITAL" || meio === "NAO_DIGITAL") && (
                      <SelectItem value="NAO_DIGITAL">Não Digital (Somente original físico)</SelectItem>
                    )}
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

            <div className="grid gap-3 sm:grid-cols-12">
              <div className="space-y-1.5 sm:col-span-7">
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

              <div className="space-y-1.5 sm:col-span-5">
                <Label>Direitos Autorais (Lei nº 9.610/1998)</Label>
                <Input
                  value={direitosAutorais}
                  onChange={(e) => setDireitosAutorais(e.target.value)}
                />
              </div>
            </div>

            {meio !== "DIGITAL" && (
              <div className="grid gap-3 sm:grid-cols-12 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="space-y-1.5 sm:col-span-5">
                  <Label>Suporte do Original Físico</Label>
                  <Select
                    value={suporteFisico || SUPORTES_FISICOS_OPCOES[0]}
                    onValueChange={setSuporteFisico}
                  >
                    <SelectTrigger className="bg-white [&>span]:truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SUPORTES_FISICOS_OPCOES.map((sup) => (
                        <SelectItem key={sup} value={sup}>
                          {sup}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 sm:col-span-3">
                  <Label>Qtd. / Extensão Física</Label>
                  <Input
                    value={quantidadeItensFisicos}
                    onChange={(e) => setQuantidadeItensFisicos(e.target.value)}
                    placeholder="Ex: 12 fls., 1 foto"
                    className="bg-white"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-4">
                  <Label>Acesso Físico (Quadro 4)</Label>
                  <Select value={acessoFisicoPermitido} onValueChange={setAcessoFisicoPermitido}>
                    <SelectTrigger className="bg-white [&>span]:truncate">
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

                <div className="space-y-1.5 sm:col-span-12">
                  <Label>
                    Localização Física do Original (Sala, Estante, Prateleira, Caixa, Capilha — Quadro 4)
                  </Label>
                  <Input
                    value={localizacaoFisica}
                    onChange={(e) => setLocalizacaoFisica(e.target.value)}
                    placeholder="Ex: Sala 02, Estante B, Prateleira 3, Caixa 14, Capilha 05"
                    className="bg-white"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>
                Notas Técnicas / Observações de Acesso ou Suporte (Quadro 4 — anexos, rasgos, ressalvas)
              </Label>
              <Textarea
                rows={2}
                value={observacaoDescritiva}
                onChange={(e) => setObservacaoDescritiva(e.target.value)}
                placeholder="Observações complementares sobre particularidades físicas, anexos ou restrições específicas..."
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
                <p className="font-bold text-slate-900">
                  Metadados Técnicos Imutáveis Extraídos do Arquivo (Quadro 3)
                </p>
                <p>
                  <strong>Resolução / Pixels:</strong>{" "}
                  {doc.resolucaoDpi ? `${doc.resolucaoDpi} DPI` : "—"} ·{" "}
                  {doc.larguraPx && doc.alturaPx ? `${doc.larguraPx}×${doc.alturaPx} px` : "—"} ·{" "}
                  <strong>Dimensões:</strong> {doc.dimensoesFisicas || "—"}
                </p>
                <p>
                  <strong>Cor / Compressão:</strong> {doc.modoCor || "—"}{" "}
                  {doc.profundidadeCor ? `(${doc.profundidadeCor})` : ""} ·{" "}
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

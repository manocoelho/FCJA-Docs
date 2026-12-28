import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bot,
  Check,
  Cpu,
  GitBranch,
  Loader2,
  Settings2,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  analisarArquivoUploadIa,
  analisarDocumentoCapturadoIa,
  analisarItemBandejaIa,
  buscarHerancaArquivistica,
  buscarStatusAutomacaoIa,
  obterUrlOllamaCustom,
  salvarUrlOllamaCustom,
  type HerancaArquivisticaRapida,
  type RespostaAnaliseAutomacaoIa,
  type StatusAutomacaoIa,
  type SugestoesMetadadosIa,
} from "@/lib/automacao-metadados-api";
import { listarOrdensDigitalih, type OrdemDigitalizacaoItem } from "@/lib/digitalih-workflow-api";

export interface AlvoAnaliseAutomacao {
  tipo: "upload_pc" | "bandeja_scanner" | "documento_acervo";
  file?: File;
  itemId?: string;
  docId?: string;
  rotuloArquivo: string;
}

interface BarraAutomacaoMetadadosIaProps {
  alvo: AlvoAnaliseAutomacao | null;
  arranjoNoIdAtual?: string;
  onAplicarSugestoes: (campos: Partial<SugestoesMetadadosIa>) => void;
  onAplicarHerancaOrdem?: (heranca: HerancaArquivisticaRapida) => void;
}

interface CampoRevisaoItem {
  chave: keyof SugestoesMetadadosIa;
  rotulo: string;
  aba: string;
  valorTexto: string;
}

export function BarraAutomacaoMetadadosIa({
  alvo,
  arranjoNoIdAtual = "",
  onAplicarSugestoes,
  onAplicarHerancaOrdem,
}: BarraAutomacaoMetadadosIaProps) {
  const [statusIa, setStatusIa] = useState<StatusAutomacaoIa | null>(null);
  const [ordensAtivas, setOrdensAtivas] = useState<OrdemDigitalizacaoItem[]>([]);
  const [ordemSelId, setOrdemSelId] = useState<string>("NENHUMA");
  const [modeloEscolhido, setModeloEscolhido] = useState<string>("AUTO");
  const [mostrarConfigOllama, setMostrarConfigOllama] = useState(false);
  const [urlCustom, setUrlCustom] = useState(() => obterUrlOllamaCustom());

  const [analisando, setAnalisando] = useState(false);
  const [resultado, setResultado] = useState<RespostaAnaliseAutomacaoIa | null>(null);
  const [chavesMarcadas, setChavesMarcadas] = useState<Record<string, boolean>>({});

  const carregarDiagnostico = useCallback(async (overrideUrl?: string) => {
    try {
      const [st, respOrdens] = await Promise.all([
        buscarStatusAutomacaoIa(overrideUrl),
        listarOrdensDigitalih().catch(() => ({ ordens: [] as OrdemDigitalizacaoItem[] })),
      ]);
      setStatusIa(st);
      const elegiveis = (respOrdens.ordens || []).filter(
        (o) =>
          o.statusEtapa !== "DEVOLVIDO_SETOR_ORIGEM" &&
          o.statusEtapa !== "DEVOLVIDO_ORIGINAIS"
      );
      setOrdensAtivas(elegiveis);
    } catch {
      // Silencioso para não poluir caso backend esteja reiniciando
    }
  }, []);

  useEffect(() => {
    carregarDiagnostico();
  }, [carregarDiagnostico]);

  async function handleSelecionarOrdemDigitalih(idOrdem: string) {
    setOrdemSelId(idOrdem);
    if (idOrdem === "NENHUMA") return;
    try {
      const heranca = await buscarHerancaArquivistica({
        nomeArquivo: alvo?.rotuloArquivo || "",
        arranjoNoId: arranjoNoIdAtual,
        ordemId: idOrdem,
      });
      if (onAplicarHerancaOrdem) {
        onAplicarHerancaOrdem(heranca);
      } else {
        const patch: Partial<SugestoesMetadadosIa> = {
          higienizadoDesmetalizado: heranca.higienizadoDesmetalizado,
        };
        if (heranca.arranjoNoId) patch.arranjoNoId = heranca.arranjoNoId;
        if (heranca.unidadeInformacao) patch.unidadeInformacao = heranca.unidadeInformacao;
        if (heranca.setorOrigem) patch.setorOrigem = heranca.setorOrigem;
        if (heranca.localAcomodacao) patch.localizacaoFisica = heranca.localAcomodacao;
        if (heranca.perfilQuadro2) patch.perfilQuadro2 = heranca.perfilQuadro2;
        if (heranca.sistemaIluminacao) patch.sistemaIluminacao = heranca.sistemaIluminacao;
        if (heranca.suporteFisico) patch.suporteFisico = heranca.suporteFisico;
        if (heranca.quantidadeItensFisicos) {
          patch.quantidadeItensFisicos = heranca.quantidadeItensFisicos;
        }
        onAplicarSugestoes(patch);
      }
      toast.success(`Metadados operacionais herdados da Ordem ${heranca.ordemCodigo} (Quadro 1)!`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao herdar dados da Ordem Digitalih.");
    }
  }

  async function handleAnalisarDocumento() {
    if (!alvo) {
      toast.error("Adicione ou selecione um arquivo na fila para analisar.");
      return;
    }
    setAnalisando(true);
    setResultado(null);
    try {
      const modParam = modeloEscolhido === "AUTO" ? "" : modeloEscolhido;
      const ordParam = ordemSelId === "NENHUMA" ? "" : ordemSelId;
      let resp: RespostaAnaliseAutomacaoIa;

      if (alvo.tipo === "upload_pc" && alvo.file) {
        resp = await analisarArquivoUploadIa({
          file: alvo.file,
          arranjoNoId: arranjoNoIdAtual,
          ordemId: ordParam,
          modeloOllama: modParam,
        });
      } else if (alvo.tipo === "bandeja_scanner" && alvo.itemId) {
        resp = await analisarItemBandejaIa({
          itemId: alvo.itemId,
          arranjoNoId: arranjoNoIdAtual,
          ordemId: ordParam,
          modeloOllama: modParam,
        });
      } else if (alvo.tipo === "documento_acervo" && alvo.docId) {
        resp = await analisarDocumentoCapturadoIa({
          docId: alvo.docId,
          arranjoNoId: arranjoNoIdAtual,
          ordemId: ordParam,
          modeloOllama: modParam,
        });
      } else {
        throw new Error("Arquivo de origem inválido para análise.");
      }

      setResultado(resp);
      const s = resp.sugestoes;
      const inicial: Record<string, boolean> = {};
      for (const k of Object.keys(s)) {
        const val = s[k as keyof SugestoesMetadadosIa];
        if (typeof val === "string" && val.trim()) {
          inicial[k] = k === "tituloSugerido" && alvo.rotuloArquivo.startsWith("BR_PB_FCJA") ? false : true;
        } else if (typeof val === "number" && val > 0 && k === "anoProducao") {
          inicial[k] = true;
        } else if (typeof val === "boolean" && k === "higienizadoDesmetalizado") {
          inicial[k] = true;
        }
      }
      setChavesMarcadas(inicial);
      toast.success("Análise concluída! Revise as sugestões antes de aplicar nas 4 abas.");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Falha durante a análise do documento.");
    } finally {
      setAnalisando(false);
    }
  }

  function construirListaCamposRevisao(s: SugestoesMetadadosIa): CampoRevisaoItem[] {
    const lista: CampoRevisaoItem[] = [];
    const add = (chave: keyof SugestoesMetadadosIa, rotulo: string, aba: string, val?: string | null) => {
      if (val && val.trim()) {
        lista.push({ chave, rotulo, aba, valorTexto: val.trim() });
      }
    };

    // Aba 1 — Identificação & Contexto (Data/Ano consolidado sem repetição)
    if (s.dataDocumentoOriginal && s.dataDocumentoOriginal.trim()) {
      add("dataDocumentoOriginal", "Data(s) / Ano de Produção", "Aba 1", s.dataDocumentoOriginal);
    } else if (s.anoProducao && s.anoProducao > 1800) {
      add("anoProducao", "Data(s) / Ano de Produção", "Aba 1", String(s.anoProducao));
    }
    add("tipologia", "Tipologia Documental", "Aba 1", s.tipologia);
    add("genero", "Gênero Documental", "Aba 1", s.genero);
    add("autor", "Autor / Produtor", "Aba 1", s.autor);
    add("redator", "Redator", "Aba 1", s.redator);
    add("originador", "Originador / Órgão Remetente", "Aba 1", s.originador);
    add("destinatario", "Destinatário", "Aba 1", s.destinatario);
    add("descricao", "Descrição / Âmbito e Conteúdo", "Aba 1", s.descricao);

    // Aba 2 — Arranjo, PCD, Núcleo & Dossiê
    if (s.nucleo) {
      add("nucleo", "Núcleo Produtor", "Aba 2", s.nucleo);
    }
    if (!(s.codearqCompleto && s.arranjoNoId) && !s.codigoClassificacaoPcd) {
      add("tipoAtividade", "Tipo de Atividade (PCD)", "Aba 2", s.tipoAtividade);
    }
    add("nivelDescricao", "Nível de Descrição (NOBRADE)", "Aba 2", s.nivelDescricao);
    if (s.codearqCompleto && s.arranjoNoId) {
      add(
        "arranjoNoId",
        s.detectadoPorCodearqNome ? "Quadro de Arranjo (Detectado pelo CODEARQ)" : "Quadro de Arranjo (Semântico)",
        "Aba 2",
        `${s.codearqCompleto} — ${s.caminhoHierarquico}`
      );
    } else if (s.codigoClassificacaoPcd) {
      add(
        "codigoClassificacaoPcd",
        "Classe PCD / TTD Sugerida",
        "Aba 2",
        `${s.codigoClassificacaoPcd} — ${s.descricaoCodigoPcd || ""}`
      );
    }
    if (s.dossieId) {
      add("dossieId", "Dossiê / Processo Aberto Compatível", "Aba 2", s.dossieRotulo || s.dossieId);
    }

    // Aba 3 — Acesso (LAI/LGPD) & Suporte Físico
    add("statusDocumento", "Status Diplomático", "Aba 3", s.statusDocumento);
    add(
      "meio",
      "Meio / Natureza do Suporte",
      "Aba 3",
      s.meio === "HIBRIDO" ? "Digitalizado / Híbrido (Com original físico)" : "Nato-Digital (Somente digital)"
    );
    add("pontosAcesso", "Pontos de Acesso (3–5 termos)", "Aba 3", s.pontosAcesso);
    if (s.indicioDadosPessoaisLgpd || s.nivelAcesso !== "OSTENSIVO") {
      add("nivelAcesso", "Nível de Acesso (LAI/LGPD)", "Aba 3", s.nivelAcesso);
      add("hipoteseLegal", "Hipótese Legal", "Aba 3", s.hipoteseLegal);
      add("previsaoDesclassificacao", "Previsão de Desclassificação", "Aba 3", s.previsaoDesclassificacao);
    }
    add("localizacaoFisica", "Localização Física", "Aba 3", s.localizacaoFisica);
    add("suporteFisico", "Suporte Físico", "Aba 3", s.suporteFisico);
    add("quantidadeItensFisicos", "Extensão / Qtd. Páginas", "Aba 3", s.quantidadeItensFisicos);
    add("observacaoDescritiva", "Observação Descritiva (Quadro 4)", "Aba 3", s.observacaoDescritiva);

    // Aba 4 — Digitalih & Técnico (Quadros 1–3)
    add("estadoConservacao", "Estado de Conservação", "Aba 4", s.estadoConservacao);
    add("perfilQuadro2", "Perfil de Matriz (Quadro 2)", "Aba 4", s.perfilQuadro2);
    add("setorOrigem", "Setor de Origem", "Aba 4", s.setorOrigem);
    add("sistemaIluminacao", "Sistema de Iluminação", "Aba 4", s.sistemaIluminacao);

    return lista;
  }

  function handleConfirmarRevisaoHumana() {
    if (!resultado) return;
    const s = resultado.sugestoes;
    const selecionados: Partial<SugestoesMetadadosIa> = {};

    for (const [k, ativo] of Object.entries(chavesMarcadas)) {
      if (!ativo) continue;
      const key = k as keyof SugestoesMetadadosIa;
      (selecionados as Record<string, unknown>)[key] = s[key];
      if (key === "dataDocumentoOriginal" && s.anoProducao) {
        selecionados.anoProducao = s.anoProducao;
      }
      if (key === "arranjoNoId") {
        selecionados.codearqCompleto = s.codearqCompleto;
        selecionados.caminhoHierarquico = s.caminhoHierarquico;
        selecionados.unidadeInformacao = s.unidadeInformacao;
        if (s.tipoAtividade) selecionados.tipoAtividade = s.tipoAtividade;
      }
      if (key === "nucleo" && s.sigla) {
        selecionados.sigla = s.sigla;
      }
      if (key === "codigoClassificacaoPcd") {
        if (s.descricaoCodigoPcd) selecionados.descricaoCodigoPcd = s.descricaoCodigoPcd;
        if (s.tipoAtividade) selecionados.tipoAtividade = s.tipoAtividade;
      }
      if (key === "dossieId" && s.dossieRotulo) {
        selecionados.dossieRotulo = s.dossieRotulo;
      }
    }

    onAplicarSugestoes(selecionados);
    setResultado(null);
    toast.success("Sugestões revisadas e aplicadas às 4 abas!");
  }

  async function handleSalvarUrlOllama() {
    salvarUrlOllamaCustom(urlCustom);
    await carregarDiagnostico(urlCustom);
    setMostrarConfigOllama(false);
    toast.info("Endereço do Ollama atualizado.");
  }

  const camposRevisao = resultado ? construirListaCamposRevisao(resultado.sugestoes) : [];

  return (
    <div className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50/70 via-white to-violet-50/60 p-3.5 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Identificação + Status do Motor Híbrido (Ollama + OCR + Herança) */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold text-indigo-950">
            <Bot className="h-4 w-4 text-indigo-600" />
            Preenchimento Assistido (Herança + IA Local)
          </span>

          {statusIa?.ollamaOnline ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900">
              <Cpu className="h-3 w-3 text-emerald-600" />
              Ollama Online ({statusIa.modelosVisao.length > 0 ? "Visão + Texto" : "Texto"})
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900"
              title="O preenchimento automático funciona mesmo sem Ollama via Herança CODEARQ, Ordem Digitalih, Metadados Binários e Detector LGPD."
            >
              <Cpu className="h-3 w-3 text-amber-600" />
              Modo Local (Herança + CODEARQ + LGPD)
            </span>
          )}

          {statusIa?.ocrTesseractDisponivel && (
            <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800">
              OCR Ativo
            </span>
          )}
        </div>

        {/* Controles: Herdar Ordem Digitalih + Modelo Ollama + Botão Analisar */}
        <div className="flex flex-wrap items-center gap-2">
          {ordensAtivas.length > 0 && (
            <Select value={ordemSelId} onValueChange={handleSelecionarOrdemDigitalih}>
              <SelectTrigger className="h-8 w-52 bg-white text-xs [&>span]:truncate" title="Herdar preparo físico, setor, escâner e localização de uma Ordem Digitalih ativa (Quadro 1)">
                <GitBranch className="h-3.5 w-3.5 text-indigo-600 mr-1 shrink-0" />
                <SelectValue placeholder="Herdar Ordem Digitalih" />
              </SelectTrigger>
              <SelectContent className="max-w-md">
                <SelectItem value="NENHUMA">Sem vínculo de Ordem Digitalih</SelectItem>
                {ordensAtivas.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.codigoOrdem} — {o.tituloConjunto}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {statusIa?.ollamaOnline && statusIa.modelosInstalados.length > 0 && (
            <Select value={modeloEscolhido} onValueChange={setModeloEscolhido}>
              <SelectTrigger className="h-8 w-44 bg-white text-xs [&>span]:truncate">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="AUTO">Roteador Automático</SelectItem>
                {statusIa.modelosInstalados.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setMostrarConfigOllama((v) => !v)}
            className="h-8 w-8 p-0 text-slate-600"
            title="Configurar endereço do Ollama local e guia rápido de modelos"
          >
            <Settings2 className="h-4 w-4" />
          </Button>

          <Button
            type="button"
            size="sm"
            disabled={analisando || !alvo}
            onClick={handleAnalisarDocumento}
            className="h-8 gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs"
          >
            {analisando ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Analisando...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                Sugerir Metadados{alvo ? ` (${alvo.rotuloArquivo.slice(0, 22)}${alvo.rotuloArquivo.length > 22 ? "…" : ""})` : ""}
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Painel de Configuração Rápida do Ollama Local */}
      {mostrarConfigOllama && (
        <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-slate-900">
              Conexão com Servidor Ollama na Rede Interna da FCJA (100% On-Premises / LGPD)
            </p>
            <button
              type="button"
              onClick={() => setMostrarConfigOllama(false)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={urlCustom}
              onChange={(e) => setUrlCustom(e.target.value)}
              placeholder={statusIa?.ollamaBaseUrl || "http://127.0.0.1:11434"}
              className="h-8 max-w-xs text-xs font-mono"
            />
            <Button type="button" size="sm" variant="outline" onClick={handleSalvarUrlOllama} className="h-8 text-xs">
              Testar &amp; Salvar URL
            </Button>
          </div>
          <p className="text-[11px] text-slate-600">
            Para habilitar IA visual e textual gratuita na estação/servidor, instale o{" "}
            <strong>Ollama</strong> e execute no terminal:{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-indigo-800">
              ollama pull qwen2.5:3b
            </code>{" "}
            (texto rápido) e{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-indigo-800">
              ollama pull qwen2.5vl:3b
            </code>{" "}
            (fotografias e manuscritos).
          </p>
        </div>
      )}

      {/* Painel de Revisão Humana Obrigatória antes de aplicar */}
      {resultado && (
        <div className="rounded-xl border border-indigo-300 bg-white p-3.5 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
            <div>
              <p className="font-bold text-indigo-950 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                Revisão Humana de Metadados Sugeridos — {resultado.arquivoAnalisado}
              </p>
              <p className="text-[11px] text-slate-500">
                Motor utilizado: <strong>{resultado.modoExecucao}</strong> · Fonte de leitura:{" "}
                <code>{resultado.fonteTexto}</code>. Desmarque qualquer item que não deseje aplicar.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setResultado(null)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {resultado.sugestoes.indicioDadosPessoaisLgpd && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-amber-950 flex items-start gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Alerta Preventivo LAI / LGPD Detectado</p>
                <p className="text-[11px]">
                  {resultado.sugestoes.motivosLgpd.join(" · ") || "Indício de dados pessoais no conteúdo."} — Foi sugerida a classificação{" "}
                  <strong>Restrito (LGPD)</strong> na Aba 3 para validação do arquivista.
                </p>
              </div>
            </div>
          )}

          {camposRevisao.length === 0 ? (
            <p className="text-slate-500 py-2 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Nenhum metadado adicional pôde ser inferido automaticamente deste arquivo.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 max-h-60 overflow-y-auto pr-1">
              {camposRevisao.map((item) => {
                const marcado = Boolean(chavesMarcadas[item.chave]);
                return (
                  <label
                    key={item.chave}
                    className={`flex items-start gap-2 rounded-lg border p-2 cursor-pointer transition-colors ${
                      marcado
                        ? "border-indigo-200 bg-indigo-50/40"
                        : "border-slate-200 bg-slate-50/50 opacity-70"
                    }`}
                  >
                    <Checkbox
                      checked={marcado}
                      onCheckedChange={(v) =>
                        setChavesMarcadas((prev) => ({ ...prev, [item.chave]: v === true }))
                      }
                      className="mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-slate-800">{item.rotulo}</span>
                        <span className="rounded bg-white border px-1.5 py-0.2 text-[10px] font-semibold text-indigo-700 shrink-0">
                          {item.aba}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-700 line-clamp-2 break-words">
                        {item.valorTexto}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t">
            <Button type="button" size="sm" variant="outline" onClick={() => setResultado(null)} className="h-7 text-xs">
              Descartar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={camposRevisao.length === 0}
              onClick={handleConfirmarRevisaoHumana}
              className="h-7 gap-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
            >
              <Check className="h-3.5 w-3.5" />
              Aplicar Selecionados nas 4 Abas
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { Archive, MapPin, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
  CLASSES_FIM_PADRAO,
  NIVEIS_ACESSO_OPCOES,
  NUCLEOS,
  SIGLA_POR_NUCLEO,
  STATUS_DOCUMENTO_OPCOES,
  SUPORTES_FISICOS_OPCOES,
  obterTipologiasDocumentaisUnificadas,
  type Doc,
} from "@/components/ged/data";
import { TIPOLOGIAS_MEIO } from "@/components/ged/codigos";
import {
  ModalConfirmacaoAcaoSigad,
  useConfirmacaoSigad,
} from "@/components/ged/ModalConfirmacaoAcaoSigad";
import { buscarClassesPcd, type ClassePcdItem, type DossieItem } from "@/lib/pcd-dossie-api";
import { capturarDocumentoFisicoHibrido } from "@/lib/sigad-api";

interface ModalCapturaFisicoHibridoProps {
  aberto: boolean;
  onFechar: () => void;
  dossiesAbertos: DossieItem[];
  onCapturado: (novoDoc: Doc) => void;
}

export function ModalCapturaFisicoHibrido({
  aberto,
  onFechar,
  dossiesAbertos,
  onCapturado,
}: ModalCapturaFisicoHibridoProps) {
  const [meio, setMeio] = useState<"NAO_DIGITAL" | "HIBRIDO">("NAO_DIGITAL");
  const [nome, setNome] = useState("");
  const [localizacaoFisica, setLocalizacaoFisica] = useState("");
  const [suporteFisico, setSuporteFisico] = useState<string>(SUPORTES_FISICOS_OPCOES[1]);
  const [quantidadeItens, setQuantidadeItens] = useState("1 documento / caderno");
  const [categoria, setCategoria] = useState("Manuscrito");
  const tipologiasUnificadas = obterTipologiasDocumentaisUnificadas(TIPOLOGIAS_MEIO);
  const [ano, setAno] = useState<string>(String(new Date().getFullYear()));
  const [nucleo, setNucleo] = useState<string>(NUCLEOS[1]!);
  const [codigoClasse, setCodigoClasse] = useState<string>("FIM.100.01.001");
  const [dossieId, setDossieId] = useState<string>("AVULSO");
  const [autor, setAutor] = useState("Fundação Casa de José Américo (FCJA)");
  const [statusDoc, setStatusDoc] = useState("ORIGINAL");
  const [nivelAcesso, setNivelAcesso] = useState("OSTENSIVO");
  const [hipoteseLegal, setHipoteseLegal] = useState("");
  const [descricao, setDescricao] = useState("");
  const [arquivoDigital, setArquivoDigital] = useState<File | null>(null);
  const [classesPcd, setClassesPcd] = useState<
    Array<{ codigo: string; titulo: string; tipoAtividade: string }>
  >(
    CLASSES_FIM_PADRAO.map((c) => ({
      codigo: c.codigo,
      titulo: c.titulo,
      tipoAtividade: "Atividade-Fim",
    }))
  );

  const {
    confirmacaoAtiva,
    processandoConfirmacao,
    solicitarConfirmacao,
    fecharConfirmacao,
    executarConfirmacao,
  } = useConfirmacaoSigad();

  useEffect(() => {
    if (aberto) {
      buscarClassesPcd("TODAS", true)
        .then((lista: ClassePcdItem[]) => {
          if (lista.length > 0) {
            setClassesPcd(
              lista.map((c) => ({
                codigo: c.codigo,
                titulo: c.titulo,
                tipoAtividade: c.tipoAtividade,
              }))
            );
          }
        })
        .catch(() => {});
    }
  }, [aberto]);

  function submeterFormulario(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) {
      toast.error("Informe o título/identificação do documento.");
      return;
    }
    if (localizacaoFisica.trim().length < 4) {
      toast.error("Localização Física obrigatória (e-ARQ 2.4.1 / 5.5.1)", {
        description:
          "Informe o endereço topográfico do suporte físico (ex.: Arquivo Central, Estante 4, Prateleira 2, Caixa 18).",
      });
      return;
    }

    const meioEfetivo = arquivoDigital ? "HIBRIDO" : meio;
    const classeSelecionada = classesPcd.find((c) => c.codigo === codigoClasse);

    solicitarConfirmacao({
      titulo: `Você deseja registrar este documento ${
        meioEfetivo === "HIBRIDO" ? "HÍBRIDO (Físico + Digital)" : "NÃO DIGITAL (Físico)"
      } no SIGAD?`,
      descricao:
        "O SIGAD atribuirá um Número Único de Protocolo (NUP), calculará automaticamente a temporalidade na TTD e registrará a topografia física na Trilha de Auditoria.",
      categoriaNormativa: "Captura de Documento Não Digital / Híbrido · e-ARQ Brasil v2 (Seções 2.4 e 5.5)",
      variante: "sucesso",
      rotuloConfirmar: "Sim, Protocolar no SIGAD",
      detalhesAlvo: [
        `Título: ${nome.trim()} (${meioEfetivo})`,
        `Localização Física: ${localizacaoFisica.trim()}`,
        `Suporte & Quantidade: ${suporteFisico} (${quantidadeItens.trim()})`,
        `Classe PCD: ${codigoClasse} — ${classeSelecionada?.titulo || ""}`,
        ...(arquivoDigital ? [`Representação Digital Anexa: ${arquivoDigital.name}`] : []),
      ],
      onConfirmar: async () => {
        try {
          const fd = new FormData();
          fd.append("nome", nome.trim());
          fd.append("meio", meioEfetivo);
          fd.append("localizacao_fisica", localizacaoFisica.trim());
          fd.append("suporte_fisico", suporteFisico);
          fd.append("quantidade_itens_fisicos", quantidadeItens.trim());
          fd.append(
            "tipo_atividade",
            classeSelecionada?.tipoAtividade ||
              (codigoClasse.startsWith("FIM") ? "Atividade-Fim" : "Atividade-Meio")
          );
          fd.append("codigo_classificacao", codigoClasse);
          fd.append("descricao_codigo", classeSelecionada?.titulo || "");
          fd.append("descricao", descricao.trim());
          fd.append("categoria", categoria.trim() || "Manuscrito / Acervo Físico");
          fd.append("ano", ano);
          fd.append("nucleo", nucleo);
          fd.append("sigla", SIGLA_POR_NUCLEO[nucleo] || "");
          fd.append("dossie_id", dossieId === "AVULSO" ? "" : dossieId);
          fd.append("autor", autor.trim() || "Fundação Casa de José Américo (FCJA)");
          fd.append("status_documento", statusDoc);
          fd.append("nivel_acesso", nivelAcesso);
          fd.append("hipotese_legal", hipoteseLegal.trim());
          if (arquivoDigital) {
            fd.append("file", arquivoDigital);
          }

          const resp = await capturarDocumentoFisicoHibrido(fd);
          const novoDoc: Doc = {
            id: String(resp["id"] || ""),
            numeroProtocolo: String(resp["numeroProtocolo"] || ""),
            dossieId: String(resp["dossieId"] || ""),
            codigoDossie: String(resp["codigoDossie"] || ""),
            numeroVolume: Number(resp["numeroVolume"] || 1),
            tipoAtividade:
              classeSelecionada?.tipoAtividade ||
              (codigoClasse.startsWith("FIM") ? "Atividade-Fim" : "Atividade-Meio"),
            codigoClassificacao: codigoClasse,
            descricaoCodigo: classeSelecionada?.titulo || "",
            descricao: String(resp["descricao"] || descricao.trim()),
            nome: String(resp["nome"] || nome.trim()),
            ext: (String(resp["ext"] || "pdf") as Doc["ext"]),
            categoria: String(resp["categoria"] || categoria),
            ano: Number(resp["ano"] || ano),
            nucleo,
            sigla: SIGLA_POR_NUCLEO[nucleo] || "",
            upload: String(resp["upload"] || ""),
            hora: String(resp["hora"] || ""),
            url: String(resp["url"] || ""),
            tamanho: Number(resp["tamanho"] || 0),
            autor: String(resp["autor"] || autor),
            statusDocumento: String(resp["statusDocumento"] || statusDoc),
            meio: String(resp["meio"] || meioEfetivo),
            faseArquivistica: String(resp["faseArquivistica"] || "CORRENTE"),
            prazoCorrenteAnos: Number(resp["prazoCorrenteAnos"] ?? 2),
            prazoIntermediariaAnos: Number(resp["prazoIntermediariaAnos"] ?? 0),
            anoDestinacaoFinal: Number(resp["anoDestinacaoFinal"] || Number(ano) + 2),
            destinacaoPrevista: String(resp["destinacaoPrevista"] || "GUARDA_PERMANENTE"),
            nivelAcesso: String(resp["nivelAcesso"] || nivelAcesso),
            hipoteseLegal: String(resp["hipoteseLegal"] || ""),
            hashSha256: String(resp["hashSha256"] || ""),
            fixidadeVerificada: true,
            localizacaoFisica: String(resp["localizacaoFisica"] || localizacaoFisica.trim()),
            suporteFisico: String(resp["suporteFisico"] || suporteFisico),
            quantidadeItensFisicos: String(resp["quantidadeItensFisicos"] || quantidadeItens),
            statusGuardaFisica: "DISPONIVEL_ACERVO",
            totalComponentes: Number(resp["totalComponentes"] ?? (arquivoDigital ? 1 : 0)),
          };

          onCapturado(novoDoc);
          window.dispatchEvent(new CustomEvent("fcja-acervo-atualizado"));
          toast.success(
            `Documento ${novoDoc.meio} protocolado sob ${novoDoc.numeroProtocolo}!`,
            { description: `Localização física: ${novoDoc.localizacaoFisica}` }
          );
          setNome("");
          setLocalizacaoFisica("");
          setDescricao("");
          setArquivoDigital(null);
          onFechar();
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : "Falha ao registrar documento físico";
          toast.error("Não foi possível concluir o registro", { description: msg });
        }
      },
    });
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-amber-900">
              <Archive className="h-3.5 w-3.5" /> Acervo Não Digital & Híbrido (e-ARQ 2.4 / 5.5)
            </span>
          </div>
          <DialogTitle className="mt-1">
            Registrar Documento Físico (Não Digital) ou Híbrido no SIGAD
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={submeterFormulario} className="space-y-4 py-1 text-sm">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label>Meio Arquivístico</Label>
              <Select
                value={meio}
                onValueChange={(v) => setMeio(v as "NAO_DIGITAL" | "HIBRIDO")}
              >
                <SelectTrigger className="bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NAO_DIGITAL">
                    Não Digital (Somente Suporte Físico)
                  </SelectItem>
                  <SelectItem value="HIBRIDO">
                    Híbrido (Suporte Físico + Parte Digital)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>
                Título / Identificação do Documento <span className="text-red-500">*</span>
              </Label>
              <Input
                required
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: Carta manuscrita de José Américo de Almeida a Alceu Amoroso Lima (1932)"
              />
            </div>
          </div>

          {/* Bloco Topográfico Obrigatório (earq.documento.localizacao) */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-3">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-900">
              <MapPin className="h-3.5 w-3.5 text-amber-700" />
              Topografia & Suporte Físico (Metadado Obrigatório earq.documento.localizacao — 2.4.1 / 5.5.1)
            </p>
            <div className="space-y-1">
              <Label className="text-xs">
                Localização Física no Depósito / Arquivo <span className="text-red-500">*</span>
              </Label>
              <Input
                required
                value={localizacaoFisica}
                onChange={(e) => setLocalizacaoFisica(e.target.value)}
                placeholder="Ex: Arquivo Central FCJA — Sala 02, Estante 04, Prateleira B, Caixa-Arquivo 18, Pasta 03"
                className="bg-white"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Suporte Físico</Label>
                <Select value={suporteFisico} onValueChange={setSuporteFisico}>
                  <SelectTrigger className="bg-white text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SUPORTES_FISICOS_OPCOES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Dimensão / Quantidade Física</Label>
                <Input
                  value={quantidadeItens}
                  onChange={(e) => setQuantidadeItens(e.target.value)}
                  placeholder="Ex: 14 folhas, 1 caderno..."
                  className="bg-white text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Tipologia Documental</Label>
                <Select value={categoria} onValueChange={setCategoria}>
                  <SelectTrigger className="bg-white text-xs [&>span]:truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-64">
                    {tipologiasUnificadas.map((t) => (
                      <SelectItem key={t} value={t} className="text-xs">
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Proveniência, PCD e Dossiê */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1 sm:col-span-2">
              <Label>Núcleo Produtor (NOBRADE)</Label>
              <Select value={nucleo} onValueChange={setNucleo}>
                <SelectTrigger className="bg-white [&>span]:truncate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-w-[min(90vw,36rem)]">
                  {NUCLEOS.filter((n) => n !== "Todos").map((n) => (
                    <SelectItem key={n} value={n}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Ano de Produção</Label>
              <Select value={ano} onValueChange={setAno}>
                <SelectTrigger className="bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1920, 1930, 1940, 1950, 1960, 1970, 1980, ...ANOS].map((a) => (
                    <SelectItem key={a} value={String(a)}>
                      {a}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Classe do Plano de Classificação (PCD / TTD — Req. 3.4.1)</Label>
              <Select value={codigoClasse} onValueChange={setCodigoClasse}>
                <SelectTrigger className="bg-white [&>span]:truncate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-w-[min(90vw,36rem)]">
                  {classesPcd.map((c) => (
                    <SelectItem key={c.codigo} value={c.codigo}>
                      {c.codigo} — {c.titulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Juntada em Dossiê / Processo (Volume Aberto)</Label>
              <Select value={dossieId} onValueChange={setDossieId}>
                <SelectTrigger className="bg-white [&>span]:truncate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="AVULSO">Documento Avulso (Sem juntada inicial)</SelectItem>
                  {dossiesAbertos.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.codigoDossie} (Vol. {d.volumeAtual}) — {d.titulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label>Autor / Produtor</Label>
              <Input value={autor} onChange={(e) => setAutor(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Status Diplomático</Label>
              <Select value={statusDoc} onValueChange={setStatusDoc}>
                <SelectTrigger className="bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_DOCUMENTO_OPCOES.map((s) => (
                    <SelectItem key={s.valor} value={s.valor}>
                      {s.rotulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Nível de Acesso (LAI / LGPD)</Label>
              <Select value={nivelAcesso} onValueChange={setNivelAcesso}>
                <SelectTrigger className="bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NIVEIS_ACESSO_OPCOES.map((n) => (
                    <SelectItem key={n.valor} value={n.valor}>
                      {n.rotulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {nivelAcesso !== "OSTENSIVO" && (
            <div className="space-y-1">
              <Label>Hipótese Legal de Restrição</Label>
              <Input
                value={hipoteseLegal}
                onChange={(e) => setHipoteseLegal(e.target.value)}
                placeholder="Ex: Art. 31 da Lei 12.527/2011 (Informação Pessoal)"
              />
            </div>
          )}

          {/* Componente Digital Opcional para Documento Híbrido */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 space-y-2">
            <Label className="flex items-center gap-1.5 text-xs font-bold text-blue-900">
              <Upload className="h-3.5 w-3.5 text-blue-700" />
              Componente Digital / Representação Digitalizada (Opcional — caracteriza Documento Híbrido)
            </Label>
            <Input
              type="file"
              accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.tif,.tiff"
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setArquivoDigital(f);
                if (f) setMeio("HIBRIDO");
              }}
              className="bg-white text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label>Descrição Contextual / Estado de Conservação (Âmbito e Conteúdo — NOBRADE)</Label>
            <Textarea
              rows={2}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Descreva o conteúdo, contexto histórico, marcas intrínsecas e estado físico de conservação..."
              className="resize-none"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onFechar}>
              Cancelar
            </Button>
            <Button type="submit">Protocolar Documento no SIGAD</Button>
          </DialogFooter>
        </form>
      </DialogContent>

      <ModalConfirmacaoAcaoSigad
        dados={confirmacaoAtiva}
        processando={processandoConfirmacao}
        onFechar={fecharConfirmacao}
        onConfirmar={executarConfirmacao}
      />
    </Dialog>
  );
}

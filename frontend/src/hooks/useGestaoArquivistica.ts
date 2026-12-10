import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  abrirNovoVolumeDossie,
  alternarStatusClassePcd,
  alterarStatusDossie,
  anexarOuApensarProcesso,
  buscarAvaliacaoTemporalAcervo,
  buscarClassesPcd,
  buscarDossies,
  criarClassePcd,
  criarDossie,
  desapensarProcesso,
  desentranharPecasDossie,
  desmembrarPecasEmNovoProcesso,
  editarClassePcd,
  excluirClassePcd,
  excluirDossie,
  juntarDocumentosAoDossie,
  reclassificarDossie,
  type AvaliacaoTemporalAcervo,
  type ClassePcdItem,
  type DossieItem,
} from "@/lib/pcd-dossie-api";

export function useGestaoArquivistica(onDocumentosAlterados?: (() => void) | undefined) {
  const [classesPcd, setClassesPcd] = useState<ClassePcdItem[]>([]);
  const [dossies, setDossies] = useState<DossieItem[]>([]);
  const [avaliacao, setAvaliacao] = useState<AvaliacaoTemporalAcervo | null>(null);
  const [filtroAtividadePcd, setFiltroAtividadePcd] = useState<string>("TODAS");
  const [carregando, setCarregando] = useState<boolean>(false);

  const recarregarGestao = useCallback(async () => {
    setCarregando(true);
    try {
      const [listaClasses, listaDossies, dadosAvaliacao] = await Promise.all([
        buscarClassesPcd(filtroAtividadePcd),
        buscarDossies(),
        buscarAvaliacaoTemporalAcervo(),
      ]);
      setClassesPcd(listaClasses);
      setDossies(listaDossies);
      setAvaliacao(dadosAvaliacao);
    } catch (erro) {
      console.error("Erro ao carregar dados de gestão arquivística:", erro);
    } finally {
      setCarregando(false);
    }
  }, [filtroAtividadePcd]);

  useEffect(() => {
    recarregarGestao();
  }, [recarregarGestao]);

  const adicionarClassePcd = useCallback(
    async (dados: {
      codigo: string;
      titulo: string;
      tipo_atividade: string;
      funcao: string;
      prazo_corrente_anos: number;
      prazo_intermediaria_anos: number;
      destinacao_final: string;
      observacoes_ttd?: string;
    }) => {
      try {
        const res = await criarClassePcd(dados);
        toast.success(`Classe ${res.classe.codigo} incluída no PCD/TTD!`);
        await recarregarGestao();
        return true;
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : "Erro ao criar classe";
        toast.error("Falha ao cadastrar classe", { description: msg });
        return false;
      }
    },
    [recarregarGestao]
  );

  const alternarClasseAtiva = useCallback(
    async (classeId: string) => {
      try {
        const res = await alternarStatusClassePcd(classeId);
        toast.success(
          `Classe ${res.classe.codigo} marcada como ${res.classe.ativa ? "ATIVA" : "INATIVA"}`
        );
        await recarregarGestao();
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : "Permissão insuficiente";
        toast.error("Não foi possível alterar a classe", { description: msg });
      }
    },
    [recarregarGestao]
  );

  const abrirNovoDossie = useCallback(
    async (dados: {
      titulo: string;
      tipo_unidade: string;
      nucleo: string;
      sigla_nucleo: string;
      codigo_classificacao: string;
      descricao_codigo: string;
      destinacao_prevista: string;
      ano: number;
      descricao: string;
    }) => {
      try {
        const res = await criarDossie(dados);
        toast.success(`Unidade de Arquivamento aberta: ${res.dossie.codigoDossie}`, {
          description: res.dossie.titulo,
        });
        await recarregarGestao();
        return true;
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : "Erro ao abrir dossiê";
        toast.error("Falha ao abrir Dossiê/Processo", { description: msg });
        return false;
      }
    },
    [recarregarGestao]
  );

  const mudarStatusDossie = useCallback(
    async (dossieId: string, status: "ABERTO" | "ENCERRADO" | "RECOLHIDO_ARCHIVEMATICA") => {
      try {
        await alterarStatusDossie(dossieId, status);
        toast.success(`Status do dossiê alterado para ${status}`);
        await recarregarGestao();
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : "Erro ao alterar status";
        toast.error("Falha na alteração", { description: msg });
      }
    },
    [recarregarGestao]
  );

  const executarJuntadaDossie = useCallback(
    async (dossieId: string, idsDocumentos: string[]) => {
      try {
        const res = await juntarDocumentosAoDossie(dossieId, idsDocumentos);
        toast.success(
          `Vínculo orgânico atualizado no dossiê ${res.juntada.codigoDossie}`,
          {
            description: `${res.juntada.documentosJuntados} peça(s) vinculada(s)${
              res.juntada.documentosDesvinculados
                ? ` · ${res.juntada.documentosDesvinculados} peça(s) retornada(s) a Avulso.`
                : "."
            }`,
          }
        );
        await recarregarGestao();
        onDocumentosAlterados?.();
        return true;
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : "Erro na juntada";
        toast.error("Falha ao realizar juntada", { description: msg });
        return false;
      }
    },
    [recarregarGestao, onDocumentosAlterados]
  );

  const removerDossie = useCallback(
    async (dossieId: string) => {
      try {
        const res = await excluirDossie(dossieId);
        toast.success(`Dossiê ${res.dossie.codigoDossie} excluído`, {
          description:
            res.dossie.documentosDesvinculados > 0
              ? `${res.dossie.documentosDesvinculados} documento(s) retornaram para Documento Avulso.`
              : "Unidade de arquivamento removida e auditada.",
        });
        await recarregarGestao();
        onDocumentosAlterados?.();
        return true;
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : "Erro ao excluir dossiê";
        toast.error("Falha ao excluir dossiê", { description: msg });
        return false;
      }
    },
    [recarregarGestao, onDocumentosAlterados]
  );

  const atualizarClassePcd = useCallback(
    async (
      classeId: string,
      dados: {
        codigo: string;
        titulo: string;
        tipo_atividade: string;
        funcao: string;
        prazo_corrente_anos: number;
        prazo_intermediaria_anos: number;
        destinacao_final: string;
        observacoes_ttd?: string;
      }
    ) => {
      try {
        const res = await editarClassePcd(classeId, dados);
        toast.success(`Classe ${res.classe.codigo} atualizada no PCD/TTD`, {
          description: `${res.classe.documentosPropagados} documento(s) e ${res.classe.dossiesPropagados} dossiê(s) tiveram a temporalidade recalculada automaticamente (e-ARQ 1.2.7).`,
        });
        await recarregarGestao();
        onDocumentosAlterados?.();
        return true;
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : "Erro ao editar classe";
        toast.error("Falha ao editar classe no PCD/TTD", { description: msg });
        return false;
      }
    },
    [recarregarGestao, onDocumentosAlterados]
  );

  const removerClasseInativaPcd = useCallback(
    async (classeId: string) => {
      try {
        const res = await excluirClassePcd(classeId);
        toast.success(res.mensagem);
        await recarregarGestao();
        return true;
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : "Erro ao excluir classe";
        toast.error("Exclusão de classe bloqueada (e-ARQ 1.1.8 / 1.1.9)", {
          description: msg,
        });
        return false;
      }
    },
    [recarregarGestao]
  );

  const executarReclassificacaoDossie = useCallback(
    async (
      dossieId: string,
      dados: {
        codigo_classificacao: string;
        descricao_codigo: string;
        destinacao_prevista: string;
        justificativa: string;
        propagar_documentos: boolean;
      }
    ) => {
      try {
        const res = await reclassificarDossie(dossieId, dados);
        toast.success(res.mensagem, {
          description: `${res.dossie.documentosPropagados} peça(s) vinculada(s) também foram reclassificadas e recalculadas na TTD.`,
        });
        await recarregarGestao();
        onDocumentosAlterados?.();
        return true;
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : "Erro ao reclassificar dossiê";
        toast.error("Falha na reclassificação do dossiê", { description: msg });
        return false;
      }
    },
    [recarregarGestao, onDocumentosAlterados]
  );

  const executarAberturaVolume = useCallback(
    async (dossieId: string, termoEncerramentoAnterior: string) => {
      try {
        const res = await abrirNovoVolumeDossie(dossieId, termoEncerramentoAnterior);
        toast.success(
          `Volume ${res.volumeEncerrado} encerrado e Volume ${res.volumeAtual} aberto!`,
          { description: `Unidade: ${res.codigoDossie} (e-ARQ 5.4.4 a 5.4.9)` }
        );
        await recarregarGestao();
        return true;
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : "Erro ao abrir novo volume";
        toast.error("Falha na abertura de volume", { description: msg });
        return false;
      }
    },
    [recarregarGestao]
  );

  const executarAnexacaoOuApensacao = useCallback(
    async (
      dossiePrincipalId: string,
      dossieAlvoId: string,
      tipoOperacao: "ANEXACAO" | "APENSACAO",
      justificativa: string
    ) => {
      try {
        const res = await anexarOuApensarProcesso(
          dossiePrincipalId,
          dossieAlvoId,
          tipoOperacao,
          justificativa
        );
        toast.success(
          `[${res.codigoEvento}] ${
            tipoOperacao === "ANEXACAO" ? "Anexação definitiva" : "Apensação provisória"
          } concluída!`,
          {
            description: `${res.processoAcessorio} vinculado ao processo principal ${res.processoPrincipal}.`,
          }
        );
        await recarregarGestao();
        return true;
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : "Erro na operação entre processos";
        toast.error("Operação não concluída", { description: msg });
        return false;
      }
    },
    [recarregarGestao]
  );

  const executarDesapensacao = useCallback(
    async (dossieApensadoId: string, justificativa: string) => {
      try {
        const res = await desapensarProcesso(dossieApensadoId, justificativa);
        toast.success(`[EPROC6] Processo ${res.codigoDossie} desapensado!`, {
          description: `Termo de Desapensação registrado referente a ${res.desapensadoDe}.`,
        });
        await recarregarGestao();
        return true;
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : "Erro ao desapensar";
        toast.error("Falha na desapensação", { description: msg });
        return false;
      }
    },
    [recarregarGestao]
  );

  const executarDesentranhamento = useCallback(
    async (dossieId: string, idsDocumentos: string[], justificativa: string) => {
      try {
        const res = await desentranharPecasDossie(dossieId, idsDocumentos, justificativa);
        toast.success(
          `[EPROC7] Termo de Desentranhamento emitido em ${res.codigoDossie}`,
          {
            description: `${res.pecasDesentranhadas} peça(s) retirada(s) formalmente e retornada(s) a Documento Avulso.`,
          }
        );
        await recarregarGestao();
        onDocumentosAlterados?.();
        return true;
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : "Erro no desentranhamento";
        toast.error("Falha no desentranhamento", { description: msg });
        return false;
      }
    },
    [recarregarGestao, onDocumentosAlterados]
  );

  const executarDesmembramento = useCallback(
    async (
      dossieOrigemId: string,
      idsDocumentos: string[],
      tituloNovoProcesso: string,
      justificativa: string
    ) => {
      try {
        const res = await desmembrarPecasEmNovoProcesso(
          dossieOrigemId,
          idsDocumentos,
          tituloNovoProcesso,
          justificativa
        );
        toast.success(
          `[EPROC8] Novo processo ${res.novoCodigoDossie} constituído por Desmembramento!`,
          {
            description: `${res.pecasDesmembradas} peça(s) transferida(s) de ${res.codigoOrigem}.`,
          }
        );
        await recarregarGestao();
        onDocumentosAlterados?.();
        return true;
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : "Erro no desmembramento";
        toast.error("Falha no desmembramento", { description: msg });
        return false;
      }
    },
    [recarregarGestao, onDocumentosAlterados]
  );

  return {
    classesPcd,
    dossies,
    avaliacao,
    filtroAtividadePcd,
    setFiltroAtividadePcd,
    carregando,
    recarregarGestao,
    adicionarClassePcd,
    alternarClasseAtiva,
    atualizarClassePcd,
    removerClasseInativaPcd,
    abrirNovoDossie,
    mudarStatusDossie,
    executarJuntadaDossie,
    removerDossie,
    executarReclassificacaoDossie,
    executarAberturaVolume,
    executarAnexacaoOuApensacao,
    executarDesapensacao,
    executarDesentranhamento,
    executarDesmembramento,
  };
}

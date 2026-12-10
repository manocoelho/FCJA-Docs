import { useCallback, useEffect, useState } from "react";
import {
  DatabaseBackup,
  Download,
  HardDriveUpload,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ModalConfirmacaoAcaoSigad,
  useConfirmacaoSigad,
} from "@/components/ged/ModalConfirmacaoAcaoSigad";
import { formatarHashCurto, formatarTamanho } from "@/lib/formatters";
import {
  baixarBackupSigad,
  gerarBackupSigad,
  listarBackupsSigad,
  restaurarBackupLocalSigad,
  restaurarBackupUploadSigad,
  type BackupSigadItem,
} from "@/lib/governanca-p3-api";

export function PainelBackupRestore() {
  const [backups, setBackups] = useState<BackupSigadItem[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [restaurando, setRestaurando] = useState(false);
  const [arquivoUpload, setArquivoUpload] = useState<File | null>(null);

  const {
    confirmacaoAtiva,
    processandoConfirmacao,
    solicitarConfirmacao,
    fecharConfirmacao,
    executarConfirmacao,
  } = useConfirmacaoSigad();

  const carregarBackups = useCallback(async () => {
    setCarregando(true);
    try {
      const lista = await listarBackupsSigad();
      setBackups(lista);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Erro ao carregar backups";
      toast.error("Falha ao listar cópias de segurança", { description: msg });
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregarBackups();
  }, [carregarBackups]);

  function acionarGerarBackup() {
    solicitarConfirmacao({
      titulo: "Você deseja gerar uma Cópia de Segurança Completa do SIGAD agora?",
      descricao:
        "O servidor empacotará o banco de dados integral (metadados, PCD/TTD, dossiês, tramitações e Trilha de Auditoria), todos os arquivos físicos do acervo e um manifesto criptográfico SHA-256 em formato .zip.",
      categoriaNormativa: "Cópias de Segurança & Preservação · e-ARQ Brasil v2 (Seção 7.1 / 8.2.1)",
      variante: "sucesso",
      rotuloConfirmar: "Sim, Gerar Backup Completo (.zip)",
      detalhesAlvo: [
        "Conteúdo: database_snapshot.json + arquivos/ + manifesto_sha256.json",
        "Registro automático na Trilha de Auditoria (BACKUP_COMPLETO_SIGAD_7_1)",
      ],
      onConfirmar: async () => {
        setGerando(true);
        try {
          const res = await gerarBackupSigad();
          toast.success(`Backup '${res.nomeArquivo}' gerado com sucesso!`, {
            description: `${formatarTamanho(res.tamanhoBytes)} · ${res.totalArquivosFisicos} arquivo(s) físico(s) · SHA-256 validado.`,
          });
          await carregarBackups();
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : "Erro ao gerar backup";
          toast.error("Falha ao gerar backup", { description: msg });
        } finally {
          setGerando(false);
        }
      },
    });
  }

  function acionarRestauracaoLocal(item: BackupSigadItem) {
    solicitarConfirmacao({
      titulo: `Você deseja restaurar o SIGAD a partir do backup '${item.nomeArquivo}'?`,
      descricao:
        "O servidor verificará todos os hashes SHA-256 do manifesto antes de restaurar os registros do banco de dados e os arquivos físicos do acervo. A operação é gravada na Trilha de Auditoria.",
      categoriaNormativa: "Restauração Consistente de Backup · e-ARQ Brasil v2 (Reqs. 7.1.4 a 7.1.9)",
      variante: "atencao",
      rotuloConfirmar: "Sim, Validar SHA-256 e Restaurar",
      detalhesAlvo: [
        `Pacote: ${item.nomeArquivo} (${formatarTamanho(item.tamanhoBytes)})`,
        `SHA-256: ${item.hashSha256}`,
      ],
      onConfirmar: async () => {
        setRestaurando(true);
        try {
          const res = await restaurarBackupLocalSigad(item.nomeArquivo);
          toast.success(res.mensagem);
          window.dispatchEvent(new CustomEvent("fcja-acervo-atualizado"));
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : "Erro na restauração";
          toast.error("Restauração bloqueada/falhou", { description: msg });
        } finally {
          setRestaurando(false);
        }
      },
    });
  }

  function acionarRestauracaoUpload() {
    if (!arquivoUpload) {
      toast.error("Selecione um arquivo .zip de backup do SIGAD.");
      return;
    }
    const alvo = arquivoUpload;
    solicitarConfirmacao({
      titulo: `Você deseja restaurar o SIGAD usando o pacote enviado '${alvo.name}'?`,
      descricao:
        "A integridade de todos os arquivos internos será validada contra manifesto_sha256.json antes de qualquer restauração.",
      categoriaNormativa: "Restauração Externa de Backup · e-ARQ Brasil v2 (7.1.6)",
      variante: "atencao",
      rotuloConfirmar: "Sim, Validar e Restaurar Pacote",
      detalhesAlvo: [`Arquivo enviado: ${alvo.name} (${formatarTamanho(alvo.size)})`],
      onConfirmar: async () => {
        setRestaurando(true);
        try {
          const res = await restaurarBackupUploadSigad(alvo);
          toast.success(res.mensagem);
          setArquivoUpload(null);
          window.dispatchEvent(new CustomEvent("fcja-acervo-atualizado"));
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : "Falha na restauração externa";
          toast.error("Restauração recusada", { description: msg });
        } finally {
          setRestaurando(false);
        }
      },
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Cópias de Segurança Consistentes & Restauração (e-ARQ Brasil v2 — Seção 7.1 e 8.2.1)
          </div>
          <p className="text-xs text-slate-600 max-w-2xl">
            Empacota integralmente o banco de dados, a Trilha de Auditoria Imutável e todos os
            componentes digitais físicos com manifesto de integridade SHA-256 para recuperação de
            desastres.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={carregarBackups}
            disabled={carregando}
            className="gap-1.5 bg-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${carregando ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button
            size="sm"
            onClick={acionarGerarBackup}
            disabled={gerando}
            className="gap-2 bg-emerald-600 text-white hover:bg-emerald-700"
          >
            <DatabaseBackup className="h-4 w-4" />
            {gerando ? "Empacotando Backup SHA-256..." : "Gerar Backup Completo Agora"}
          </Button>
        </div>
      </div>

      {/* Restauração via Upload de Pacote .zip */}
      <div className="rounded-2xl border bg-white p-5 shadow-sm space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <HardDriveUpload className="h-4 w-4 text-blue-600" />
          Restaurar a partir de Arquivo de Backup Externo (.zip)
        </h3>
        <div className="flex flex-wrap items-center gap-3">
          <Input
            type="file"
            accept=".zip"
            onChange={(e) => setArquivoUpload(e.target.files?.[0] || null)}
            className="max-w-md text-xs"
          />
          <Button
            variant="outline"
            size="sm"
            disabled={!arquivoUpload || restaurando}
            onClick={acionarRestauracaoUpload}
            className="gap-1.5"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Validar Manifesto & Restaurar
          </Button>
        </div>
      </div>

      {/* Lista de Backups Armazenados no Servidor */}
      <div className="rounded-2xl border bg-white p-5 shadow-sm space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">
          Backups Disponíveis no Servidor ({backups.length})
        </h3>
        {backups.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted-foreground">
            Nenhuma cópia de segurança foi gerada ainda. Clique em &ldquo;Gerar Backup Completo
            Agora&rdquo; acima.
          </p>
        ) : (
          <div className="divide-y divide-border">
            {backups.map((bkp) => (
              <div
                key={bkp.nomeArquivo}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-mono font-bold text-slate-900">{bkp.nomeArquivo}</p>
                  <p className="text-muted-foreground">
                    Gerado em {bkp.criadoEm} · {formatarTamanho(bkp.tamanhoBytes)} · SHA-256:{" "}
                    <code className="font-mono">{formatarHashCurto(bkp.hashSha256, 12)}</code>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      baixarBackupSigad(bkp.nomeArquivo).catch(() =>
                        toast.error("Falha ao baixar backup")
                      )
                    }
                    className="h-8 gap-1.5 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" /> Baixar .ZIP
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={restaurando}
                    onClick={() => acionarRestauracaoLocal(bkp)}
                    className="h-8 gap-1.5 text-xs border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Restaurar
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ModalConfirmacaoAcaoSigad
        dados={confirmacaoAtiva}
        processando={gerando || restaurando || processandoConfirmacao}
        onFechar={fecharConfirmacao}
        onConfirmar={executarConfirmacao}
      />
    </div>
  );
}

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { localApi } from "../core/api";
import { setAuthToken } from "../core/auth";
import type { AuthUser, ServerHealth } from "../core/types";
import { APP_VERSION } from "../core/version";

interface AuthScreenProps {
  health: ServerHealth | null;
  serverError: string | null;
  onRetryHealth: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Não foi possível ler o arquivo selecionado."));
      }
    };
    reader.onerror = () => reject(new Error("Erro ao ler o arquivo."));
    reader.readAsDataURL(file);
  });
}

export function AuthScreen({
  health,
  serverError,
  onRetryHealth,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [identifier, setIdentifier] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Configurações de banco antes do login (Turso ou Importar .db)
  const [dbModalOpen, setDbModalOpen] = useState(false);
  const [dbTab, setDbTab] = useState<"turso" | "import">("turso");
  const [tursoUrl, setTursoUrl] = useState("");
  const [tursoToken, setTursoToken] = useState("");
  const [tursoBusy, setTursoBusy] = useState<"test" | "connect" | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [dbFeedback, setDbFeedback] = useState<{
    variant: "success" | "danger" | "warning";
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleTestTurso = async () => {
    setTursoBusy("test");
    setDbFeedback(null);
    try {
      const ms = await localApi.preloginTestTurso(tursoUrl, tursoToken);
      setDbFeedback({
        variant: "success",
        text: `Conexão com o Turso bem-sucedida (${ms} ms).`,
      });
    } catch (err) {
      setDbFeedback({
        variant: "danger",
        text: err instanceof Error ? err.message : "Falha ao testar conexão com o Turso.",
      });
    } finally {
      setTursoBusy(null);
    }
  };

  const handleConnectTurso = async () => {
    setTursoBusy("connect");
    setDbFeedback(null);
    try {
      const res = await localApi.preloginConnectTurso(tursoUrl, tursoToken);
      const backupMsg = res.backup
        ? ` Backup do banco anterior salvo em "${res.backup.name}".`
        : "";
      setDbFeedback({
        variant: "success",
        text: `Turso conectado! ${res.syncResult.pulled} registro(s) sincronizado(s).${backupMsg} Agora você já pode entrar com sua conta.`,
      });
      onRetryHealth();
    } catch (err) {
      setDbFeedback({
        variant: "danger",
        text: err instanceof Error ? err.message : "Falha ao conectar e sincronizar com o Turso.",
      });
    } finally {
      setTursoBusy(null);
    }
  };

  const handleImportFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFileName(file.name);
    setImportBusy(true);
    setDbFeedback(null);
    try {
      const base64 = await readFileAsBase64(file);
      const res = await localApi.preloginImportDb(base64);
      const backupMsg = res.backup
        ? ` Backup de segurança do banco anterior criado: "${res.backup.name}".`
        : "";
      setDbFeedback({
        variant: "success",
        text: `${res.message}${backupMsg} Agora você já pode entrar com sua conta.`,
      });
      onRetryHealth();
    } catch (err) {
      setDbFeedback({
        variant: "danger",
        text: err instanceof Error ? err.message : "Falha ao importar arquivo .db.",
      });
    } finally {
      setImportBusy(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === "register") {
      if (password !== confirmPassword) {
        setError("As senhas informadas não coincidem.");
        return;
      }
      if (password.length < 6) {
        setError("A senha deve ter pelo menos 6 caracteres.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const res =
        mode === "login"
          ? await localApi.login(identifier.trim(), password)
          : await localApi.register(username.trim(), email.trim(), password);
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na autenticação.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="prometheus-themed min-h-[100dvh] flex flex-col items-center justify-center px-3 sm:px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] bg-app-bg dark:bg-night-bg text-slate-800 dark:text-slate-100">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-3">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-black/80 border border-white/15 p-2.5 flex items-center justify-center shadow-lg">
            <img
              src="/icon.png"
              alt="Prometheus"
              className="w-full h-full object-contain drop-shadow-[0_0_10px_rgba(255,120,0,0.75)]"
            />
          </div>
          <div>
            <div className="inline-flex items-center gap-2">
              <h1 className="font-display text-3xl font-bold tracking-wide uppercase">
                Prometheus
              </h1>
              <wa-tag size="s" variant="brand" appearance="outlined" className="font-mono">
                v{APP_VERSION}
              </wa-tag>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Workspace modular com isolamento de dados por conta
            </p>
          </div>
        </div>

        {serverError && (
          <wa-callout variant="warning" size="s">
            <wa-icon slot="icon" name="triangle-exclamation" />
            <div className="flex items-center justify-between gap-3 w-full">
              <span className="text-xs">Servidor local offline. Inicie o Prometheus antes de entrar.</span>
              <wa-button size="s" variant="warning" onClick={onRetryHealth}>
                Tentar
              </wa-button>
            </div>
          </wa-callout>
        )}

        <wa-card className="prometheus-surface w-full relative">
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1 min-w-0">
              <wa-tab-group
                active={mode}
                onwa-tab-show={(e: CustomEvent<{ name: String }>) => {
                  const next = String(e.detail?.name) === "register" ? "register" : "login";
                  setMode(next);
                  setError(null);
                }}
              >
                <wa-tab slot="nav" panel="login">
                  <wa-icon slot="start" name="right-to-bracket" />
                  Entrar
                </wa-tab>
                <wa-tab slot="nav" panel="register">
                  <wa-icon slot="start" name="user-plus" />
                  Criar Conta
                </wa-tab>

                <wa-tab-panel name="login" style={{ "--padding": "0" }} />
                <wa-tab-panel name="register" style={{ "--padding": "0" }} />
              </wa-tab-group>
            </div>

            <wa-tooltip for="btn-auth-db-config">Importar .db ou conectar Turso</wa-tooltip>
            <wa-button
              id="btn-auth-db-config"
              size="s"
              appearance="plain"
              variant="neutral"
              onClick={() => {
                setDbFeedback(null);
                setDbModalOpen(true);
              }}
              aria-label="Configurar banco de dados"
              title="Importar .db ou conectar Turso"
            >
              <wa-icon name="gear" />
            </wa-button>
          </div>

          <form onSubmit={handleSubmit} className="pt-4 space-y-4">
            {error && (
              <wa-callout variant="danger" size="s">
                <wa-icon slot="icon" name="circle-exclamation" />
                <span className="text-xs">{error}</span>
              </wa-callout>
            )}

            {mode === "login" ? (
              <wa-input
                label="Usuário ou E-mail"
                type="text"
                required
                value={identifier}
                onInput={(e: Event) =>
                  setIdentifier((e.target as HTMLInputElement).value)
                }
                placeholder="seu_usuario ou email@exemplo.com"
              >
                <wa-icon slot="start" name="user" />
              </wa-input>
            ) : (
              <>
                <wa-input
                  label="Nome de usuário"
                  type="text"
                  required
                  minlength={3}
                  value={username}
                  onInput={(e: Event) =>
                    setUsername((e.target as HTMLInputElement).value)
                  }
                  placeholder="ex: maria.silva"
                >
                  <wa-icon slot="start" name="user" />
                </wa-input>

                <wa-input
                  label="E-mail"
                  type="email"
                  required
                  value={email}
                  onInput={(e: Event) =>
                    setEmail((e.target as HTMLInputElement).value)
                  }
                  placeholder="email@exemplo.com"
                >
                  <wa-icon slot="start" name="envelope" />
                </wa-input>
              </>
            )}

            <wa-input
              label="Senha"
              type="password"
              password-toggle
              required
              value={password}
              onInput={(e: Event) =>
                setPassword((e.target as HTMLInputElement).value)
              }
              placeholder="••••••••"
            >
              <wa-icon slot="start" name="lock" />
            </wa-input>

            {mode === "register" && (
              <wa-input
                label="Confirmar Senha"
                type="password"
                password-toggle
                required
                value={confirmPassword}
                onInput={(e: Event) =>
                  setConfirmPassword((e.target as HTMLInputElement).value)
                }
                placeholder="••••••••"
                hint="Mínimo de 6 caracteres"
              >
                <wa-icon slot="start" name="lock" />
              </wa-input>
            )}

            <wa-button
              type="submit"
              variant="brand"
              loading={submitting}
              disabled={submitting || Boolean(serverError)}
              className="w-full"
            >
              <wa-icon slot="start" name={mode === "login" ? "right-to-bracket" : "user-plus"} />
              {mode === "login" ? "Entrar no Prometheus" : "Criar Conta e Acessar"}
            </wa-button>
          </form>
        </wa-card>

        <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
          {health?.ok
            ? `Servidor SQLite ativo em ${health.url}`
            : "Aguardando servidor local..."}
        </p>
      </div>

      <wa-dialog
        open={dbModalOpen}
        label="Banco de Dados & Sincronização"
        light-dismiss
        style={{ "--width": "32rem" }}
        onwa-hide={() => setDbModalOpen(false)}
      >
        <div className="space-y-4">
          <wa-tab-group
            active={dbTab}
            onwa-tab-show={(e: CustomEvent<{ name: String }>) => {
              const next = String(e.detail?.name) === "import" ? "import" : "turso";
              setDbTab(next);
              setDbFeedback(null);
            }}
          >
            <wa-tab slot="nav" panel="turso">
              <wa-icon slot="start" name="cloud" />
              Conectar Turso
            </wa-tab>
            <wa-tab slot="nav" panel="import">
              <wa-icon slot="start" name="file-import" />
              Importar .db
            </wa-tab>

            <wa-tab-panel name="turso" style={{ "--padding": "0" }} />
            <wa-tab-panel name="import" style={{ "--padding": "0" }} />
          </wa-tab-group>

          {dbTab === "turso" ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Informe a URL e o Token do seu banco <strong>Turso</strong> para puxar sua conta e
                seus dados para este dispositivo. Um backup automático do banco atual será gerado
                por segurança.
              </p>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  URL do Banco Turso
                </label>
                <input
                  type="text"
                  value={tursoUrl}
                  onChange={(e) => setTursoUrl(e.target.value)}
                  placeholder="libsql://meu-banco-usuario.turso.io"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-card text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[var(--brand-primary)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Token de Acesso (Auth Token)
                </label>
                <input
                  type="password"
                  value={tursoToken}
                  onChange={(e) => setTursoToken(e.target.value)}
                  placeholder="Cole seu token JWT do Turso"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-card text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[var(--brand-primary)]"
                />
              </div>

              <div className="flex items-center gap-2 flex-wrap pt-1">
                <wa-button
                  size="s"
                  variant="neutral"
                  appearance="outlined"
                  loading={tursoBusy === "test"}
                  disabled={tursoBusy !== null || !tursoUrl.trim() || Boolean(serverError)}
                  onClick={handleTestTurso}
                >
                  <wa-icon slot="start" name="plug" />
                  Testar Conexão
                </wa-button>

                <wa-button
                  size="s"
                  variant="brand"
                  loading={tursoBusy === "connect"}
                  disabled={tursoBusy !== null || !tursoUrl.trim() || Boolean(serverError)}
                  onClick={handleConnectTurso}
                >
                  <wa-icon slot="start" name="cloud-arrow-down" />
                  Conectar e Sincronizar
                </wa-button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Selecione um arquivo <code className="font-mono font-semibold">.db</code> do
                Prometheus para substituir o banco local. Por segurança, o banco anterior será
                preservado automaticamente na pasta de backups.
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept=".db,.sqlite,.sqlite3,application/octet-stream"
                onChange={handleImportFileChange}
                className="hidden"
              />

              <div className="rounded-xl border border-dashed border-slate-300 dark:border-night-line p-4 text-center space-y-2.5 bg-slate-50 dark:bg-night-bg">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {selectedFileName
                    ? `Arquivo selecionado: ${selectedFileName}`
                    : "Nenhum arquivo .db selecionado"}
                </div>
                <wa-button
                  size="s"
                  variant="brand"
                  loading={importBusy}
                  disabled={importBusy || Boolean(serverError)}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <wa-icon slot="start" name="folder-open" />
                  Selecionar e Importar .db
                </wa-button>
              </div>
            </div>
          )}

          {dbFeedback && (
            <wa-callout variant={dbFeedback.variant} size="s">
              <wa-icon
                slot="icon"
                name={dbFeedback.variant === "success" ? "circle-check" : "circle-exclamation"}
              />
              <span className="text-xs">{dbFeedback.text}</span>
            </wa-callout>
          )}
        </div>

        <div slot="footer">
          <wa-button variant="neutral" appearance="outlined" onClick={() => setDbModalOpen(false)}>
            Fechar
          </wa-button>
        </div>
      </wa-dialog>
    </div>
  );
}

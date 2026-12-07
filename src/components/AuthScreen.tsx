import { useState, type FormEvent } from "react";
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
    <div className="prometheus-themed min-h-screen flex flex-col items-center justify-center px-4 py-10 bg-app-bg dark:bg-night-bg text-slate-800 dark:text-slate-100">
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

        <wa-card className="prometheus-surface w-full">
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
    </div>
  );
}

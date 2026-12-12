import { useEffect, useState } from "react";
import { localApi, type TursoSyncConfig } from "../core/api";
import {
  DEFAULT_APPEARANCE,
  THEME_PRESETS,
  type AppearanceSettings,
  type BorderRadiusMode,
  type BorderStyleMode,
  type DensityMode,
  type FontScaleMode,
} from "../core/appearance";
import {
  APP_VERSION,
  GITHUB_REPO,
  GITHUB_REPO_URL,
  openExternalUrl,
  type UpdateCheckResult,
} from "../core/version";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  appearance: AppearanceSettings;
  onChangeAppearance: (next: AppearanceSettings) => void;
  updateInfo: UpdateCheckResult | null;
  checkingUpdate: boolean;
  updatingApp: boolean;
  onCheckUpdate: () => void;
  onInstallUpdate: () => void;
}

const RADIUS_OPTIONS: Array<{ id: BorderRadiusMode; label: string; sampleRadius: string }> = [
  { id: "sharp", label: "Reto (0px)", sampleRadius: "0px" },
  { id: "subtle", label: "Suave (6px)", sampleRadius: "5px" },
  { id: "rounded", label: "Arredondado", sampleRadius: "10px" },
  { id: "pill", label: "Extra Suave", sampleRadius: "18px" },
];

const BORDER_STYLE_OPTIONS: Array<{ id: BorderStyleMode; label: string; desc: string }> = [
  { id: "solid", label: "Padrão (1px)", desc: "Equilíbrio limpo entre borda e fundo" },
  { id: "contrast", label: "Alto Contraste", desc: "Contornos de 2px bem definidos" },
  { id: "elevated", label: "Elevado", desc: "Profundidade com sombras suaves" },
];

const DENSITY_OPTIONS: Array<{ id: DensityMode; label: string }> = [
  { id: "compact", label: "Compacto" },
  { id: "comfortable", label: "Confortável" },
  { id: "spacious", label: "Espaçoso" },
];

const FONT_SCALE_OPTIONS: Array<{ id: FontScaleMode; label: string }> = [
  { id: "sm", label: "Pequena" },
  { id: "md", label: "Normal" },
  { id: "lg", label: "Grande" },
];

export function SettingsModal({
  open,
  onClose,
  appearance,
  onChangeAppearance,
  updateInfo,
  checkingUpdate,
  updatingApp,
  onCheckUpdate,
  onInstallUpdate,
}: SettingsModalProps) {
  const update = <K extends keyof AppearanceSettings>(key: K, value: AppearanceSettings[K]) => {
    onChangeAppearance({ ...appearance, [key]: value });
  };

  const [tursoConfig, setTursoConfig] = useState<TursoSyncConfig | null>(null);
  const [tursoEnabled, setTursoEnabled] = useState(false);
  const [tursoUrl, setTursoUrl] = useState("");
  const [tursoToken, setTursoToken] = useState("");
  const [tursoBusy, setTursoBusy] = useState<"test" | "save" | "sync" | "disable" | null>(null);
  const [tursoFeedback, setTursoFeedback] = useState<{
    variant: "success" | "warning" | "danger";
    text: string;
  } | null>(null);

  const loadTurso = async () => {
    try {
      const cfg = await localApi.getTursoConfig();
      setTursoConfig(cfg);
      setTursoEnabled(cfg.enabled);
      setTursoUrl(cfg.url || "");
    } catch {
      // ignora caso servidor local ainda não esteja autenticado
    }
  };

  useEffect(() => {
    if (open) {
      setTursoFeedback(null);
      void loadTurso();
    }
  }, [open]);

  const handleTestTurso = async () => {
    setTursoBusy("test");
    setTursoFeedback(null);
    try {
      const ms = await localApi.testTursoConnection(tursoUrl, tursoToken || undefined);
      setTursoFeedback({
        variant: "success",
        text: `Conexão com o Turso bem-sucedida (${ms} ms).`,
      });
    } catch (err) {
      setTursoFeedback({
        variant: "danger",
        text: err instanceof Error ? err.message : "Falha ao conectar no Turso.",
      });
    } finally {
      setTursoBusy(null);
    }
  };

  const handleSaveTurso = async () => {
    setTursoBusy("save");
    setTursoFeedback(null);
    try {
      const res = await localApi.saveTursoConfig({
        enabled: true,
        url: tursoUrl,
        authToken: tursoToken || undefined,
      });
      setTursoConfig(res.config);
      setTursoEnabled(true);
      setTursoToken("");
      const s = res.syncResult;
      const summary = s
        ? s.seeded > 0
          ? `Tabelas configuradas e ${s.seeded} registro(s) inicial(is) enviados ao Turso.`
          : `Sincronizado (${s.pushed} enviado(s), ${s.pulled} recebido(s)).`
        : "Configuração salva.";
      setTursoFeedback({ variant: "success", text: summary });
    } catch (err) {
      await loadTurso();
      setTursoFeedback({
        variant: "warning",
        text: `Configuração salva, mas a sincronização falhou (modo offline ativo): ${
          err instanceof Error ? err.message : "erro de rede"
        }`,
      });
    } finally {
      setTursoBusy(null);
    }
  };

  const handleDisableTurso = async () => {
    setTursoBusy("disable");
    setTursoFeedback(null);
    try {
      const res = await localApi.saveTursoConfig({
        enabled: false,
        url: tursoUrl,
      });
      setTursoConfig(res.config);
      setTursoEnabled(false);
      setTursoFeedback({
        variant: "success",
        text: "Modo SQLite Local ativado. Seus dados continuam salvos localmente.",
      });
    } catch (err) {
      setTursoFeedback({
        variant: "danger",
        text: err instanceof Error ? err.message : "Falha ao alterar modo do banco.",
      });
    } finally {
      setTursoBusy(null);
    }
  };

  const handleSyncNow = async () => {
    setTursoBusy("sync");
    setTursoFeedback(null);
    try {
      const res = await localApi.syncTursoNow();
      if (res.config) setTursoConfig(res.config);
      const s = res.syncResult;
      setTursoFeedback({
        variant: "success",
        text: `Sincronização concluída: ${s.pushed} enviado(s), ${s.pulled} recebido(s)${
          s.seeded > 0 ? `, ${s.seeded} inicial(is)` : ""
        }.`,
      });
    } catch (err) {
      await loadTurso();
      setTursoFeedback({
        variant: "warning",
        text: `Sem conexão com o Turso no momento. Alterações continuam salvas no SQLite local.`,
      });
    } finally {
      setTursoBusy(null);
    }
  };

  return (
    <wa-dialog
      open={open}
      label="Configurações de Aparência"
      light-dismiss
      style={{ "--width": "44rem" }}
      onwa-hide={onClose}
    >
      <div className="space-y-6 text-xs">
        <p className="text-slate-500 dark:text-slate-400">
          Personalize tema, formato das bordas e proporções — aplicado no hub e em todos os plugins.
        </p>

        {/* 4 Temas */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            <wa-icon name="palette" className="text-[var(--brand-text)]" />
            Tema Visual (4 Paletas)
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {THEME_PRESETS.map((preset) => {
              const selected = appearance.theme === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => update("theme", preset.id)}
                  className={`p-3.5 rounded-xl border text-left transition cursor-pointer relative ${
                    selected
                      ? "border-[var(--brand-primary)] ring-2 ring-[var(--brand-border)] bg-slate-50 dark:bg-night-card2"
                      : "border-slate-200 dark:border-night-line hover:border-slate-400 dark:hover:border-slate-500 bg-white dark:bg-night-bg"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span className="font-bold text-sm text-slate-800 dark:text-slate-100">
                      {preset.name}
                    </span>
                    {selected && (
                      <wa-tag size="s" variant="brand">
                        <wa-icon name="check" />
                      </wa-tag>
                    )}
                  </div>

                  {/* Mini preview da paleta */}
                  <div
                    className="rounded-lg p-2 mb-2 border border-black/15 flex items-center gap-2"
                    style={{ backgroundColor: preset.swatches.bg }}
                  >
                    <div
                      className="w-6 h-6 rounded border border-white/10 shrink-0"
                      style={{ backgroundColor: preset.swatches.header }}
                    />
                    <div
                      className="flex-1 h-6 rounded border border-white/10 flex items-center px-1.5 gap-1.5"
                      style={{ backgroundColor: preset.swatches.card }}
                    >
                      <span
                        className="w-8 h-2.5 rounded-sm"
                        style={{ backgroundColor: preset.swatches.accent }}
                      />
                      <span className="flex-1 h-2 rounded-sm bg-slate-400/30" />
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Forma das Bordas */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            <wa-icon name="square" className="text-[var(--brand-text)]" />
            Formato das Bordas
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {RADIUS_OPTIONS.map((opt) => {
              const selected = appearance.radius === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update("radius", opt.id)}
                  className={`p-3 rounded-xl border text-center transition cursor-pointer flex flex-col items-center gap-2 ${
                    selected
                      ? "border-[var(--brand-primary)] ring-2 ring-[var(--brand-border)] bg-slate-50 dark:bg-night-card2"
                      : "border-slate-200 dark:border-night-line hover:bg-slate-50 dark:hover:bg-night-card2"
                  }`}
                >
                  <div
                    className="w-10 h-7 border-2 border-[var(--brand-primary)] bg-[var(--brand-soft)]"
                    style={{ borderRadius: opt.sampleRadius }}
                  />
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Estilo de Contorno / Superfície */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            <wa-icon name="sliders" className="text-[var(--brand-text)]" />
            Estilo de Contorno & Superfície
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {BORDER_STYLE_OPTIONS.map((opt) => {
              const selected = appearance.borderStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update("borderStyle", opt.id)}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    selected
                      ? "border-[var(--brand-primary)] ring-2 ring-[var(--brand-border)] bg-slate-50 dark:bg-night-card2"
                      : "border-slate-200 dark:border-night-line hover:bg-slate-50 dark:hover:bg-night-card2"
                  }`}
                >
                  <div className="font-bold text-slate-800 dark:text-slate-100">{opt.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {opt.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Densidade e Escala de Fonte */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Densidade de Espaçamento
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {DENSITY_OPTIONS.map((opt) => (
                <wa-button
                  key={opt.id}
                  size="s"
                  variant={appearance.density === opt.id ? "brand" : "neutral"}
                  appearance={appearance.density === opt.id ? "filled" : "outlined"}
                  onClick={() => update("density", opt.id)}
                >
                  {opt.label}
                </wa-button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              <wa-icon name="font" className="text-[var(--brand-text)]" />
              Escala da Fonte
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {FONT_SCALE_OPTIONS.map((opt) => (
                <wa-button
                  key={opt.id}
                  size="s"
                  variant={appearance.fontScale === opt.id ? "brand" : "neutral"}
                  appearance={appearance.fontScale === opt.id ? "filled" : "outlined"}
                  onClick={() => update("fontScale", opt.id)}
                >
                  {opt.label}
                </wa-button>
              ))}
            </div>
          </div>
        </div>

        <wa-divider />

        {/* Banco de Dados & Sincronização (SQLite Local / Turso) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              <wa-icon name="database" className="text-[var(--brand-text)]" />
              Banco de Dados (SQLite / Turso)
            </div>
            {tursoConfig?.enabled ? (
              tursoConfig.online && tursoConfig.pendingCount === 0 ? (
                <wa-tag size="s" variant="success">
                  <wa-icon slot="start" name="cloud-arrow-up" />
                  Turso Online • Sincronizado
                </wa-tag>
              ) : (
                <wa-tag size="s" variant="warning">
                  <wa-icon slot="start" name="cloud-slash" />
                  {tursoConfig.pendingCount > 0
                    ? `Offline • ${tursoConfig.pendingCount} pendente(s)`
                    : "Turso Offline (Local Ativo)"}
                </wa-tag>
              )
            ) : (
              <wa-tag size="s" variant="neutral">
                <wa-icon slot="start" name="hard-drive" />
                SQLite Local
              </wa-tag>
            )}
          </div>

          <div className="rounded-xl p-4 bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line space-y-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Sem configuração, o Prometheus usa apenas o <strong>SQLite local</strong>. Ao informar a
              URL e o Token do <strong>Turso</strong>, as tabelas e colunas são criadas automaticamente e
              suas alterações funcionam offline com sincronização automática ao voltar online.
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (tursoConfig?.enabled) {
                    void handleDisableTurso();
                  } else {
                    setTursoEnabled(false);
                  }
                }}
                disabled={tursoBusy !== null}
                className={`p-2.5 rounded-lg border text-left transition cursor-pointer ${
                  !tursoEnabled
                    ? "border-[var(--brand-primary)] bg-white dark:bg-night-card ring-1 ring-[var(--brand-border)]"
                    : "border-slate-200 dark:border-night-line hover:border-slate-400"
                }`}
              >
                <div className="font-semibold text-slate-800 dark:text-slate-100">SQLite Local</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Apenas neste dispositivo
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTursoEnabled(true)}
                disabled={tursoBusy !== null}
                className={`p-2.5 rounded-lg border text-left transition cursor-pointer ${
                  tursoEnabled
                    ? "border-[var(--brand-primary)] bg-white dark:bg-night-card ring-1 ring-[var(--brand-border)]"
                    : "border-slate-200 dark:border-night-line hover:border-slate-400"
                }`}
              >
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  Turso + Sync Local
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Nuvem com cache offline
                </div>
              </button>
            </div>

            {tursoEnabled && (
              <div className="space-y-2.5 pt-1">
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
                    placeholder={
                      tursoConfig?.hasToken
                        ? `Token salvo (${tursoConfig.tokenPreview}) — deixe vazio para manter`
                        : "Cole seu token JWT do Turso"
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-card text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[var(--brand-primary)]"
                  />
                </div>

                <div className="flex items-center gap-2 flex-wrap pt-1">
                  <wa-button
                    size="s"
                    variant="neutral"
                    appearance="outlined"
                    loading={tursoBusy === "test"}
                    disabled={tursoBusy !== null || !tursoUrl.trim()}
                    onClick={handleTestTurso}
                  >
                    <wa-icon slot="start" name="plug" />
                    Testar Conexão
                  </wa-button>

                  <wa-button
                    size="s"
                    variant="brand"
                    loading={tursoBusy === "save"}
                    disabled={tursoBusy !== null || !tursoUrl.trim()}
                    onClick={handleSaveTurso}
                  >
                    <wa-icon slot="start" name="floppy-disk" />
                    Salvar e Conectar
                  </wa-button>

                  {tursoConfig?.enabled && (
                    <wa-button
                      size="s"
                      variant="neutral"
                      appearance="outlined"
                      loading={tursoBusy === "sync"}
                      disabled={tursoBusy !== null}
                      onClick={handleSyncNow}
                    >
                      <wa-icon slot="start" name="arrows-rotate" />
                      Sincronizar Agora
                    </wa-button>
                  )}
                </div>

                {tursoConfig?.lastSyncAt && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Última sincronização:{" "}
                    {new Date(tursoConfig.lastSyncAt).toLocaleString("pt-BR")}
                  </div>
                )}
              </div>
            )}

            {tursoFeedback && (
              <wa-callout variant={tursoFeedback.variant} size="s">
                <wa-icon
                  slot="icon"
                  name={
                    tursoFeedback.variant === "success"
                      ? "circle-check"
                      : tursoFeedback.variant === "warning"
                      ? "triangle-exclamation"
                      : "circle-xmark"
                  }
                />
                <span className="text-[11px]">{tursoFeedback.text}</span>
              </wa-callout>
            )}
          </div>
        </div>

        <wa-divider />

        {/* Versão & Atualizações via GitHub */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              <wa-icon name="code-branch" className="text-[var(--brand-text)]" />
              Versão & Atualizações (GitHub)
            </div>
            <wa-button
              size="s"
              variant="neutral"
              appearance="outlined"
              loading={checkingUpdate}
              disabled={checkingUpdate}
              onClick={onCheckUpdate}
            >
              <wa-icon slot="start" name="arrows-rotate" />
              {checkingUpdate ? "Verificando..." : "Verificar atualizações"}
            </wa-button>
          </div>

          <div className="rounded-xl p-4 bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm text-slate-800 dark:text-slate-100">
                    Prometheus v{APP_VERSION}
                  </span>
                  {updateInfo?.status === "up-to-date" && (
                    <wa-tag size="s" variant="success">
                      <wa-icon slot="start" name="circle-check" />
                      Atualizado
                    </wa-tag>
                  )}
                  {updateInfo?.status === "update-available" && (
                    <wa-tag size="s" variant="warning">
                      <wa-icon slot="start" name="circle-arrow-up" />
                      Nova versão v{updateInfo.latestVersion}
                    </wa-tag>
                  )}
                </div>
                <a
                  href={GITHUB_REPO_URL}
                  onClick={(e) => {
                    e.preventDefault();
                    openExternalUrl(GITHUB_REPO_URL);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 hover:text-[var(--brand-text)] transition cursor-pointer"
                >
                  github.com/{GITHUB_REPO}
                  <wa-icon name="arrow-up-right-from-square" />
                </a>
              </div>

              {updateInfo?.status === "update-available" && (
                <div className="flex items-center gap-2 flex-wrap">
                  <wa-button
                    size="s"
                    variant="brand"
                    loading={updatingApp}
                    disabled={updatingApp}
                    onClick={onInstallUpdate}
                  >
                    <wa-icon slot="start" name="download" />
                    {updatingApp ? "Atualizando..." : "Atualizar"}
                  </wa-button>
                  <wa-button
                    size="s"
                    variant="neutral"
                    appearance="outlined"
                    onClick={() => openExternalUrl(updateInfo.releaseUrl)}
                  >
                    Ver Release
                    <wa-icon slot="end" name="arrow-up-right-from-square" />
                  </wa-button>
                </div>
              )}
            </div>

            {updateInfo?.status === "update-available" && updateInfo.releaseNotes && (
              <div className="p-2.5 rounded-lg bg-white dark:bg-night-card border border-slate-200 dark:border-night-line text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-wrap max-h-28 overflow-y-auto">
                {updateInfo.releaseNotes}
              </div>
            )}

            {updateInfo?.status === "error" && (
              <wa-callout variant="warning" size="s">
                <wa-icon slot="icon" name="triangle-exclamation" />
                <span className="text-[11px]">{updateInfo.errorMessage}</span>
              </wa-callout>
            )}
          </div>
        </div>
      </div>

      <div slot="footer" className="flex items-center justify-between gap-2 w-full">
        <wa-button
          size="s"
          appearance="plain"
          variant="neutral"
          onClick={() => onChangeAppearance(DEFAULT_APPEARANCE)}
        >
          <wa-icon slot="start" name="rotate-left" />
          Restaurar Padrões
        </wa-button>

        <wa-button size="s" variant="brand" onClick={onClose}>
          Concluir
        </wa-button>
      </div>
    </wa-dialog>
  );
}

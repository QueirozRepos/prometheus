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

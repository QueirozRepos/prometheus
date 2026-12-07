export type ThemeId =
  | "prometheus-fire"
  | "clean-light"
  | "midnight-ocean"
  | "emerald-carbon";

export type BorderRadiusMode = "sharp" | "subtle" | "rounded" | "pill";
export type BorderStyleMode = "solid" | "contrast" | "elevated";
export type DensityMode = "compact" | "comfortable" | "spacious";
export type FontScaleMode = "sm" | "md" | "lg";

export interface AppearanceSettings {
  theme: ThemeId;
  radius: BorderRadiusMode;
  borderStyle: BorderStyleMode;
  density: DensityMode;
  fontScale: FontScaleMode;
}

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  theme: "prometheus-fire",
  radius: "rounded",
  borderStyle: "solid",
  density: "comfortable",
  fontScale: "md",
};

export interface ThemePreset {
  id: ThemeId;
  name: string;
  description: string;
  isDark: boolean;
  swatches: {
    bg: string;
    card: string;
    header: string;
    accent: string;
  };
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "prometheus-fire",
    name: "Prometheus Fogo",
    description: "Obsidiana escura com acento quente em brasa e laranja.",
    isDark: true,
    swatches: {
      bg: "#0c0f15",
      card: "#141923",
      header: "#241310",
      accent: "#f97316",
    },
  },
  {
    id: "clean-light",
    name: "Claro Clássico",
    description: "Superfície clara de alto contraste com cabeçalho escuro e acento fogo.",
    isDark: false,
    swatches: {
      bg: "#f1f4f8",
      card: "#ffffff",
      header: "#1e2430",
      accent: "#ea580c",
    },
  },
  {
    id: "midnight-ocean",
    name: "Oceano Noturno",
    description: "Azul marinho profundo com destaques elétricos em safira e ciano.",
    isDark: true,
    swatches: {
      bg: "#08101e",
      card: "#0f1c31",
      header: "#0f294a",
      accent: "#3b82f6",
    },
  },
  {
    id: "emerald-carbon",
    name: "Carbono Esmeralda",
    description: "Grafite fosco minimalista com realces em verde esmeralda.",
    isDark: true,
    swatches: {
      bg: "#090e0c",
      card: "#111a16",
      header: "#0d281f",
      accent: "#10b981",
    },
  },
];

const STORAGE_KEY = "prometheus:appearance";

export function isThemeDark(theme: ThemeId): boolean {
  return THEME_PRESETS.find((t) => t.id === theme)?.isDark ?? true;
}

export function loadStoredAppearance(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<AppearanceSettings>;
    return normalizeAppearance(parsed);
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function normalizeAppearance(input?: Partial<AppearanceSettings> | null): AppearanceSettings {
  if (!input || typeof input !== "object") return DEFAULT_APPEARANCE;
  const validThemes: ThemeId[] = [
    "prometheus-fire",
    "clean-light",
    "midnight-ocean",
    "emerald-carbon",
  ];
  const validRadius: BorderRadiusMode[] = ["sharp", "subtle", "rounded", "pill"];
  const validBorder: BorderStyleMode[] = ["solid", "contrast", "elevated"];
  const validDensity: DensityMode[] = ["compact", "comfortable", "spacious"];
  const validScale: FontScaleMode[] = ["sm", "md", "lg"];

  return {
    theme: validThemes.includes(input.theme as ThemeId)
      ? (input.theme as ThemeId)
      : DEFAULT_APPEARANCE.theme,
    radius: validRadius.includes(input.radius as BorderRadiusMode)
      ? (input.radius as BorderRadiusMode)
      : DEFAULT_APPEARANCE.radius,
    borderStyle: validBorder.includes(input.borderStyle as BorderStyleMode)
      ? (input.borderStyle as BorderStyleMode)
      : DEFAULT_APPEARANCE.borderStyle,
    density: validDensity.includes(input.density as DensityMode)
      ? (input.density as DensityMode)
      : DEFAULT_APPEARANCE.density,
    fontScale: validScale.includes(input.fontScale as FontScaleMode)
      ? (input.fontScale as FontScaleMode)
      : DEFAULT_APPEARANCE.fontScale,
  };
}

export function applyAppearance(settings: AppearanceSettings): void {
  const root = document.documentElement;
  const dark = isThemeDark(settings.theme);

  root.classList.toggle("dark", dark);
  root.classList.toggle("wa-dark", dark);
  root.classList.toggle("wa-light", !dark);
  root.dataset.theme = settings.theme;
  root.dataset.radius = settings.radius;
  root.dataset.borderStyle = settings.borderStyle;
  root.dataset.density = settings.density;
  root.dataset.fontScale = settings.fontScale;

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {}
}

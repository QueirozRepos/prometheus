import { useMemo, useState } from "react";
import { Calculator, Copy, ShieldCheck, Sparkles } from "lucide-react";

interface CombinationsPanelProps {
  onCopy: (text: string, label?: string) => void;
}

const SYMBOLS_CHARSET = "!@#$%^&*()-_=+[]{};:,.<>?/|~";

const SCALE_NAMES_PT: Array<{ exp: number; singular: string; plural: string }> = [
  { exp: 33, singular: "decilhão", plural: "decilhões" },
  { exp: 30, singular: "nonilhão", plural: "nonilhões" },
  { exp: 27, singular: "octilhão", plural: "octilhões" },
  { exp: 24, singular: "septilhão", plural: "septilhões" },
  { exp: 21, singular: "sextilhão", plural: "sextilhões" },
  { exp: 18, singular: "quintilhão", plural: "quintilhões" },
  { exp: 15, singular: "quatrilhão", plural: "quatrilhões" },
  { exp: 12, singular: "trilhão", plural: "trilhões" },
  { exp: 9, singular: "bilhão", plural: "bilhões" },
  { exp: 6, singular: "milhão", plural: "milhões" },
  { exp: 3, singular: "mil", plural: "mil" },
];

function formatBigIntPtBr(value: bigint): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function formatScientific(value: bigint): string {
  const str = value.toString();
  if (str.length <= 4) return formatBigIntPtBr(value);
  const exp = str.length - 1;
  const lead = str[0];
  const decimals = str.slice(1, 3);
  return `${lead},${decimals} × 10^${exp}`;
}

function formatHumanScalePtBr(value: bigint): string {
  const str = value.toString();
  const digits = str.length;
  if (digits <= 3) return str;

  for (const scale of SCALE_NAMES_PT) {
    if (digits > scale.exp) {
      const intLen = digits - scale.exp;
      if (intLen > 3 && scale.exp === 33) {
        return formatScientific(value);
      }
      const intPart = str.slice(0, intLen);
      const fracPart = str.slice(intLen, intLen + 2).replace(/0+$/, "");
      const numStr = fracPart ? `${intPart},${fracPart}` : intPart;
      const label = intPart === "1" && !fracPart ? scale.singular : scale.plural;
      return `~${numStr} ${label}`;
    }
  }
  return str;
}

function formatCrackTime(totalCombinations: bigint, guessesPerSecond: bigint): string {
  if (totalCombinations <= 0n || guessesPerSecond <= 0n) return "—";
  // Tempo médio (50% do espaço de busca)
  const half = totalCombinations / 2n || 1n;
  const seconds = half / guessesPerSecond;

  if (seconds === 0n) return "< 1 segundo";
  if (seconds < 60n) return `${seconds} s`;

  const minutes = seconds / 60n;
  if (minutes < 60n) return `${minutes} min`;

  const hours = minutes / 60n;
  if (hours < 24n) return `${hours} h`;

  const days = hours / 24n;
  if (days < 365n) return `${days} dias`;

  const years = days / 365n;
  if (years < 1000n) return `${years} anos`;

  return `${formatHumanScalePtBr(years)} de anos`;
}

function bigIntFactorial(n: number): bigint {
  let acc = 1n;
  for (let i = 2n; i <= BigInt(n); i++) {
    acc *= i;
  }
  return acc;
}

function computeDistinctPermutations(text: string): bigint | null {
  const chars = Array.from(text);
  if (chars.length === 0 || chars.length > 200) return null;
  const freq = new Map<string, number>();
  for (const ch of chars) {
    freq.set(ch, (freq.get(ch) ?? 0) + 1);
  }
  let denom = 1n;
  for (const count of freq.values()) {
    if (count > 1) denom *= bigIntFactorial(count);
  }
  return bigIntFactorial(chars.length) / denom;
}

export function CombinationsPanel({ onCopy }: CombinationsPanelProps) {
  const [sampleWord, setSampleWord] = useState("");
  const [length, setLength] = useState(14);
  const [useLower, setUseLower] = useState(true);
  const [useUpper, setUseUpper] = useState(true);
  const [useNumbers, setUseNumbers] = useState(true);
  const [useSymbols, setUseSymbols] = useState(false);
  const [customChars, setCustomChars] = useState("");

  const charset = useMemo(() => {
    const pool = new Set<string>();
    if (useLower) {
      for (let c = 97; c <= 122; c++) pool.add(String.fromCharCode(c));
    }
    if (useUpper) {
      for (let c = 65; c <= 90; c++) pool.add(String.fromCharCode(c));
    }
    if (useNumbers) {
      for (let c = 48; c <= 57; c++) pool.add(String.fromCharCode(c));
    }
    if (useSymbols) {
      for (const ch of SYMBOLS_CHARSET) pool.add(ch);
    }
    if (customChars) {
      for (const ch of Array.from(customChars)) pool.add(ch);
    }
    return Array.from(pool);
  }, [useLower, useUpper, useNumbers, useSymbols, customChars]);

  const alphabetSize = charset.length;

  const stats = useMemo(() => {
    const safeLen = Math.max(1, Math.min(256, length || 1));
    if (alphabetSize === 0) {
      return {
        total: 0n,
        exactStr: "0",
        humanStr: "0",
        sciStr: "0",
        entropyBits: 0,
        safeLen,
      };
    }

    const total = BigInt(alphabetSize) ** BigInt(safeLen);
    const entropyBits = safeLen * Math.log2(alphabetSize);

    return {
      total,
      exactStr: formatBigIntPtBr(total),
      humanStr: formatHumanScalePtBr(total),
      sciStr: formatScientific(total),
      entropyBits,
      safeLen,
    };
  }, [alphabetSize, length]);

  const wordAnalysis = useMemo(() => {
    const chars = Array.from(sampleWord);
    if (chars.length === 0) return null;
    const hasLower = /[a-z]/.test(sampleWord);
    const hasUpper = /[A-Z]/.test(sampleWord);
    const hasNumbers = /[0-9]/.test(sampleWord);
    const hasSymbols = /[^a-zA-Z0-9]/.test(sampleWord);
    const permutations = computeDistinctPermutations(sampleWord);
    return {
      length: chars.length,
      hasLower,
      hasUpper,
      hasNumbers,
      hasSymbols,
      permutations,
    };
  }, [sampleWord]);

  const applyFromWord = () => {
    if (!wordAnalysis) return;
    setLength(Math.max(1, Math.min(256, wordAnalysis.length)));
    setUseLower(wordAnalysis.hasLower);
    setUseUpper(wordAnalysis.hasUpper);
    setUseNumbers(wordAnalysis.hasNumbers);
    setUseSymbols(wordAnalysis.hasSymbols);
  };

  const applyPreset = (len: number, lower: boolean, upper: boolean, num: boolean, sym: boolean) => {
    setLength(len);
    setUseLower(lower);
    setUseUpper(upper);
    setUseNumbers(num);
    setUseSymbols(sym);
  };

  const attackProfiles = [
    { label: "Online limitado (1.000/s)", rate: 1_000n },
    { label: "Hash lento / CPU (1M/s)", rate: 1_000_000n },
    { label: "Cluster GPU (10B/s)", rate: 10_000_000_000n },
    { label: "Supercomputador (10T/s)", rate: 10_000_000_000_000n },
  ];

  return (
    <div className="space-y-5">
      <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
        <div className="px-5 py-4 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <Calculator className="w-4 h-4 text-brand" />
              Contador de Combinações &amp; Entropia
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Calcule o total exato de combinações possíveis ($N^L$), entropia em bits e tempo estimado de força bruta.
            </p>
          </div>
          <span className="text-xs font-mono px-2.5 py-1 rounded prometheus-accent-badge font-bold">
            {alphabetSize} caracteres no alfabeto
          </span>
        </div>

        <div className="p-5 space-y-5">
          {/* Palavra de referência opcional */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Palavra / Senha de referência (opcional)
              </label>
              {wordAnalysis && (
                <button
                  type="button"
                  onClick={applyFromWord}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg prometheus-btn-primary text-xs font-bold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Usar tamanho ({wordAnalysis.length}) e classes da palavra
                </button>
              )}
            </div>
            <input
              type="text"
              value={sampleWord}
              onChange={(e) => setSampleWord(e.target.value)}
              placeholder="Cole ou digite uma palavra para detectar tamanho, classes e anagramas..."
              className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-white dark:bg-night-card border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
            />
            {wordAnalysis && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span className="px-2 py-0.5 rounded bg-white dark:bg-night-card border border-slate-200 dark:border-night-line font-mono">
                  Tamanho: <strong>{wordAnalysis.length}</strong>
                </span>
                {wordAnalysis.hasLower && (
                  <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-mono">
                    a-z
                  </span>
                )}
                {wordAnalysis.hasUpper && (
                  <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-mono">
                    A-Z
                  </span>
                )}
                {wordAnalysis.hasNumbers && (
                  <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-mono">
                    0-9
                  </span>
                )}
                {wordAnalysis.hasSymbols && (
                  <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-mono">
                    Símbolos
                  </span>
                )}
                {wordAnalysis.permutations !== null && (
                  <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-night-card2 font-mono">
                    Anagramas distintos desta palavra:{" "}
                    <strong>{formatHumanScalePtBr(wordAnalysis.permutations)}</strong>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Configurações: Comprimento + Conjuntos */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase text-slate-600 dark:text-slate-400">
                  Quantidade de Caracteres (L)
                </label>
                <input
                  type="number"
                  min={1}
                  max={256}
                  value={length}
                  onChange={(e) => setLength(Math.max(1, Math.min(256, Number(e.target.value) || 1)))}
                  className="w-20 px-2.5 py-1 text-sm font-mono font-bold text-center rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                />
              </div>
              <input
                type="range"
                min={1}
                max={64}
                value={Math.min(64, length)}
                onChange={(e) => setLength(Number(e.target.value))}
                className="w-full accent-brand cursor-pointer"
              />
              <div className="flex flex-wrap gap-1.5">
                {[6, 8, 12, 14, 16, 20, 32].map((presetLen) => (
                  <button
                    key={presetLen}
                    type="button"
                    onClick={() => setLength(presetLen)}
                    className={`px-2.5 py-1 rounded text-xs font-mono font-bold border transition cursor-pointer ${
                      length === presetLen
                        ? "prometheus-btn-primary border-transparent"
                        : "bg-slate-50 dark:bg-night-bg border-slate-200 dark:border-night-line text-slate-600 dark:text-slate-300 hover:border-brand"
                    }`}
                  >
                    {presetLen}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-slate-600 dark:text-slate-400">
                  Caracteres Permitidos (N = {alphabetSize})
                </span>
                <button
                  type="button"
                  onClick={() => applyPreset(14, true, true, true, false)}
                  className="text-[11px] font-bold text-brand hover:underline cursor-pointer"
                >
                  Padrão: 14 chars (a-z, A-Z, 0-9)
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useLower}
                    onChange={(e) => setUseLower(e.target.checked)}
                    className="accent-brand"
                  />
                  <span>
                    <strong className="font-mono">a-z</strong>{" "}
                    <span className="text-slate-400">(26)</span>
                  </span>
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useUpper}
                    onChange={(e) => setUseUpper(e.target.checked)}
                    className="accent-brand"
                  />
                  <span>
                    <strong className="font-mono">A-Z</strong>{" "}
                    <span className="text-slate-400">(26)</span>
                  </span>
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useNumbers}
                    onChange={(e) => setUseNumbers(e.target.checked)}
                    className="accent-brand"
                  />
                  <span>
                    <strong className="font-mono">0-9</strong>{" "}
                    <span className="text-slate-400">(10)</span>
                  </span>
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useSymbols}
                    onChange={(e) => setUseSymbols(e.target.checked)}
                    className="accent-brand"
                  />
                  <span>
                    <strong>Símbolos</strong>{" "}
                    <span className="text-slate-400">({SYMBOLS_CHARSET.length})</span>
                  </span>
                </label>
              </div>
              <input
                type="text"
                value={customChars}
                onChange={(e) => setCustomChars(e.target.value)}
                placeholder="Caracteres extras opcionais (ex: _-@#)"
                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Resultado Principal */}
          <div className="p-5 rounded-xl bg-slate-950 text-slate-100 border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                  Total de Combinações Possíveis ({alphabetSize}^{stats.safeLen})
                </div>
                <div className="text-2xl sm:text-3xl font-bold font-mono text-amber-300 mt-1">
                  {stats.humanStr}
                </div>
                <div className="text-xs font-mono text-slate-400 mt-0.5">
                  Notação científica: {stats.sciStr}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono">
                  Entropia: <strong className="text-emerald-400">{stats.entropyBits.toFixed(1)} bits</strong>
                </div>
                <button
                  type="button"
                  onClick={() => onCopy(stats.exactStr, "Total de combinações copiado!")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Copiar exato
                </button>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800 font-mono text-xs text-emerald-300 break-all max-h-28 overflow-y-auto">
              {stats.exactStr}
            </div>
          </div>

          {/* Estimativa de força bruta */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-brand" />
              Tempo médio estimado por força bruta (50% do espaço)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {attackProfiles.map((profile) => (
                <div
                  key={profile.label}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line"
                >
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{profile.label}</div>
                  <div className="text-sm font-bold font-mono text-slate-800 dark:text-slate-100 mt-1">
                    {formatCrackTime(stats.total, profile.rate)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}

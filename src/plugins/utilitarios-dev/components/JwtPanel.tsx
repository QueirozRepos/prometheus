import { useState } from "react";
import { BadgeCheck, CheckCircle2, Copy, Info, PenLine, Sparkles, XCircle } from "lucide-react";
import { bytesToHex, decodeJwt, randomBytes, signJwt, type JwtDecodeResult } from "../crypto-utils";

interface JwtPanelProps {
  onCopy: (text: string, label?: string) => void;
  onNotify: (msg: string, variant?: "info" | "success" | "error") => void;
}

const DEFAULT_PAYLOAD = `{
  "sub": "1042",
  "name": "Dev Prometheus",
  "role": "admin",
  "env": "development"
}`;

export function JwtPanel({ onCopy, onNotify }: JwtPanelProps) {
  const [mode, setMode] = useState<"decode" | "sign">("decode");

  // Decode state
  const [tokenInput, setTokenInput] = useState("");
  const [verifySecret, setVerifySecret] = useState("");
  const [decodeRes, setDecodeRes] = useState<JwtDecodeResult | null>(null);
  const [decodeErr, setDecodeErr] = useState<string | null>(null);

  // Sign state
  const [signAlg, setSignAlg] = useState<"HS256" | "HS384" | "HS512">("HS256");
  const [signExp, setSignExp] = useState(3600);
  const [signSecret, setSignSecret] = useState("");
  const [signPayload, setSignPayload] = useState(DEFAULT_PAYLOAD);
  const [signedToken, setSignedToken] = useState("");
  const [signErr, setSignErr] = useState<string | null>(null);

  const handleDecode = async (overrideToken?: string, overrideSecret?: string) => {
    const t = (overrideToken ?? tokenInput).trim();
    const s = overrideSecret ?? verifySecret;
    if (!t) {
      setDecodeRes(null);
      setDecodeErr(null);
      return;
    }
    try {
      const res = await decodeJwt(t, s);
      setDecodeRes(res);
      setDecodeErr(null);
    } catch (err) {
      setDecodeRes(null);
      setDecodeErr(err instanceof Error ? err.message : "Erro ao decodificar JWT.");
    }
  };

  const handleSign = async () => {
    try {
      const res = await signJwt(signPayload, signSecret, {
        algorithm: signAlg,
        expiresInSeconds: signExp,
      });
      setSignedToken(res.token);
      setSignErr(null);
      onNotify("JWT assinado com sucesso!", "success");
    } catch (err) {
      setSignedToken("");
      setSignErr(err instanceof Error ? err.message : "Erro ao assinar JWT.");
    }
  };

  return (
    <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
      <div className="px-5 py-4 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <BadgeCheck className="w-4 h-4 text-brand" />
            JWT Studio
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Decodifique, inspecione expiração, verifique assinaturas ou gere JWTs de teste.
          </p>
        </div>

        <div className="inline-flex rounded-lg overflow-hidden border border-slate-300 dark:border-night-line">
          <button
            type="button"
            onClick={() => setMode("decode")}
            className={`px-3 py-1.5 text-xs font-bold uppercase cursor-pointer ${
              mode === "decode"
                ? "prometheus-btn-primary"
                : "bg-white dark:bg-night-card2 text-slate-700 dark:text-slate-200"
            }`}
          >
            Decodificar
          </button>
          <button
            type="button"
            onClick={() => setMode("sign")}
            className={`px-3 py-1.5 text-xs font-bold uppercase cursor-pointer ${
              mode === "sign"
                ? "prometheus-btn-primary"
                : "bg-white dark:bg-night-card2 text-slate-700 dark:text-slate-200"
            }`}
          >
            Gerar / Assinar
          </button>
        </div>
      </div>

      {mode === "decode" ? (
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
              Token JWT (aceita prefixo Bearer)
            </label>
            <textarea
              rows={3}
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
              className="w-full p-3 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={verifySecret}
              onChange={(e) => setVerifySecret(e.target.value)}
              placeholder="Segredo opcional (HS256 / HS384 / HS512) para validar a assinatura..."
              className="flex-1 px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={() => handleDecode()}
              className="px-4 py-2 rounded-lg prometheus-btn-primary text-xs font-bold uppercase cursor-pointer"
            >
              Decodificar &amp; Verificar
            </button>
          </div>

          {decodeErr && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
              {decodeErr}
            </div>
          )}

          {decodeRes && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-2 py-1 rounded bg-slate-200 dark:bg-night-card2 font-mono font-bold">
                  alg: {String(decodeRes.header.alg || "?")}
                </span>
                {decodeRes.claims.iat && (
                  <span className="px-2 py-1 rounded bg-slate-100 dark:bg-night-bg border border-slate-300 dark:border-night-line font-mono">
                    iat: {new Date(decodeRes.claims.iat.unix * 1000).toLocaleString("pt-BR")}
                  </span>
                )}
                {decodeRes.claims.exp && (
                  <span
                    className={`px-2 py-1 rounded font-mono font-bold ${
                      decodeRes.claims.exp.expired
                        ? "bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300"
                        : "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                    }`}
                  >
                    exp: {new Date(decodeRes.claims.exp.unix * 1000).toLocaleString("pt-BR")} (
                    {decodeRes.claims.exp.expired ? "EXPIRADO" : "ATIVO"})
                  </span>
                )}
              </div>

              <div
                className={`p-3 rounded-lg text-xs font-bold border flex items-center gap-2 ${
                  !decodeRes.verification.checked
                    ? "bg-slate-50 dark:bg-night-bg border-slate-200 dark:border-night-line text-slate-600 dark:text-slate-300"
                    : decodeRes.verification.valid
                      ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300"
                      : "bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300"
                }`}
              >
                {!decodeRes.verification.checked ? (
                  <Info className="w-4 h-4 shrink-0" />
                ) : decodeRes.verification.valid ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0" />
                )}
                {decodeRes.verification.message}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="text-xs font-bold uppercase text-rose-600 dark:text-rose-400 mb-1">
                    Header
                  </div>
                  <pre className="p-3 rounded-lg bg-slate-950 text-rose-300 font-mono text-xs overflow-x-auto border border-slate-800">
                    {JSON.stringify(decodeRes.header, null, 2)}
                  </pre>
                </div>
                <div>
                  <div className="text-xs font-bold uppercase text-purple-600 dark:text-purple-400 mb-1">
                    Payload
                  </div>
                  <pre className="p-3 rounded-lg bg-slate-950 text-purple-300 font-mono text-xs overflow-x-auto border border-slate-800">
                    {JSON.stringify(decodeRes.payload, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                Algoritmo
              </label>
              <select
                value={signAlg}
                onChange={(e) => setSignAlg(e.target.value as "HS256" | "HS384" | "HS512")}
                className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
              >
                <option value="HS256">HS256</option>
                <option value="HS384">HS384</option>
                <option value="HS512">HS512</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                Expiração (exp)
              </label>
              <select
                value={signExp}
                onChange={(e) => setSignExp(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
              >
                <option value={900}>15 minutos</option>
                <option value={3600}>1 hora</option>
                <option value={86400}>24 horas</option>
                <option value={604800}>7 dias</option>
                <option value={0}>Sem expiração</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                Segredo (Secret)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={signSecret}
                  onChange={(e) => setSignSecret(e.target.value)}
                  placeholder="Chave secreta..."
                  className="flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSignSecret(bytesToHex(randomBytes(32)));
                    onNotify("Segredo JWT 256-bit gerado!", "success");
                  }}
                  title="Gerar segredo 256-bit"
                  className="px-3 py-2 rounded-lg bg-slate-200 dark:bg-night-card2 hover:bg-brand hover:text-white text-xs font-bold transition cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
              Payload (JSON)
            </label>
            <textarea
              rows={5}
              value={signPayload}
              onChange={(e) => setSignPayload(e.target.value)}
              className="w-full p-3 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
            />
          </div>

          <button
            type="button"
            onClick={handleSign}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg prometheus-btn-primary text-xs font-bold uppercase cursor-pointer"
          >
            <PenLine className="w-3.5 h-3.5" /> Gerar JWT Assinado
          </button>

          {signErr && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
              {signErr}
            </div>
          )}

          {signedToken && (
            <div className="rounded-lg bg-slate-950 border border-slate-800 p-4 space-y-2.5">
              <textarea
                readOnly
                rows={3}
                value={signedToken}
                className="w-full bg-transparent text-emerald-400 font-mono text-xs break-all focus:outline-none"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onCopy(signedToken, "JWT copiado!")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Copiar JWT
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTokenInput(signedToken);
                    setVerifySecret(signSecret);
                    setMode("decode");
                    handleDecode(signedToken, signSecret);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold uppercase cursor-pointer"
                >
                  Inspecionar no Decodificador
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

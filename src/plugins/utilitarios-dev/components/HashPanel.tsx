import { useEffect, useState } from "react";
import { CheckCircle2, Copy, Shield, Sparkles, XCircle } from "lucide-react";
import { bytesToHex, computeHashes, randomBytes, type HashResult } from "../crypto-utils";

interface HashPanelProps {
  onCopy: (text: string, label?: string) => void;
  onNotify: (msg: string, variant?: "info" | "success" | "error") => void;
}

export function HashPanel({ onCopy, onNotify }: HashPanelProps) {
  const [input, setInput] = useState("");
  const [encoding, setEncoding] = useState<"hex" | "base64">("hex");
  const [secret, setSecret] = useState("");
  const [hmacAlgo, setHmacAlgo] = useState<"sha256" | "sha512" | "sha384" | "sha1">("sha256");
  const [expected, setExpected] = useState("");
  const [data, setData] = useState<HashResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    computeHashes(input, {
      encoding,
      secret,
      hmacAlgorithm: hmacAlgo,
      expectedSignature: expected,
    }).then((res) => {
      if (!cancelled) setData(res);
    });
    return () => {
      cancelled = true;
    };
  }, [input, encoding, secret, hmacAlgo, expected]);

  const rows: Array<{ label: string; value: string; highlight?: boolean }> = [
    { label: "SHA-256", value: data?.hashes.sha256 || "—", highlight: true },
    { label: "SHA-512", value: data?.hashes.sha512 || "—", highlight: true },
    { label: "SHA-384", value: data?.hashes.sha384 || "—" },
    { label: "SHA-1", value: data?.hashes.sha1 || "—" },
    { label: "MD5", value: data?.hashes.md5 || "—" },
  ];

  return (
    <article className="prometheus-surface rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line overflow-hidden shadow-xs">
      <div className="px-5 py-4 bg-slate-50 dark:bg-night-bg border-b border-slate-200 dark:border-night-line flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Shield className="w-4 h-4 text-brand" />
            Gerador de Hash &amp; Assinatura HMAC
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Calcule MD5, SHA-1, SHA-256, SHA-384, SHA-512 e verifique assinaturas HMAC de webhooks.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Saída:</span>
          <select
            value={encoding}
            onChange={(e) => setEncoding(e.target.value as "hex" | "base64")}
            className="px-2.5 py-1 rounded-lg bg-white dark:bg-night-card2 border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 font-bold"
          >
            <option value="hex">Hexadecimal</option>
            <option value="base64">Base64</option>
          </select>
        </div>
      </div>

      <div className="p-5 space-y-5">
        <div>
          <div className="flex justify-between items-center mb-1">
            <label className="text-xs font-bold uppercase text-slate-600 dark:text-slate-400">
              Texto / Payload de Entrada
            </label>
            <span className="text-[11px] font-mono text-slate-500">
              {data?.inputBytes ?? 0} bytes
            </span>
          </div>
          <textarea
            rows={3}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Digite ou cole o texto ou JSON payload aqui..."
            className="w-full p-3 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
          />
        </div>

        {/* Tabela de Hashes */}
        <div className="space-y-2">
          {rows.map((r) => (
            <div
              key={r.label}
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line"
            >
              <span
                className={`w-16 shrink-0 text-xs font-bold uppercase ${
                  r.highlight ? "text-brand" : "text-slate-500 dark:text-slate-400"
                }`}
              >
                {r.label}
              </span>
              <input
                readOnly
                value={r.value}
                className="flex-1 bg-transparent font-mono text-xs text-slate-800 dark:text-slate-100 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => onCopy(r.value, `${r.label} copiado!`)}
                className="p-1.5 rounded-md bg-slate-200 dark:bg-night-card2 hover:bg-brand hover:text-white transition cursor-pointer"
                title={`Copiar ${r.label}`}
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        {/* Seção HMAC */}
        <div className="pt-4 border-t border-slate-200 dark:border-night-line space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Assinatura HMAC (Webhooks &amp; APIs)
          </h4>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                Chave Secreta (Secret)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder="Informe a chave secreta do webhook..."
                  className="flex-1 px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSecret(bytesToHex(randomBytes(32)));
                    onNotify("Chave HMAC 256-bit gerada!", "success");
                  }}
                  title="Gerar chave 256-bit"
                  className="px-3 py-2 rounded-lg bg-slate-200 dark:bg-night-card2 hover:bg-brand hover:text-white text-xs font-bold transition cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                Algoritmo
              </label>
              <select
                value={hmacAlgo}
                onChange={(e) =>
                  setHmacAlgo(e.target.value as "sha256" | "sha512" | "sha384" | "sha1")
                }
                className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100"
              >
                <option value="sha256">HMAC-SHA256</option>
                <option value="sha512">HMAC-SHA512</option>
                <option value="sha384">HMAC-SHA384</option>
                <option value="sha1">HMAC-SHA1</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
              Verificar Assinatura Recebida (Opcional — comparação constant-time)
            </label>
            <input
              type="text"
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
              placeholder="Cole a assinatura Hex ou Base64 recebida no header para validar..."
              className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-300 dark:border-night-line text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand"
            />
          </div>

          {data?.hmac && (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-600 dark:text-slate-400 shrink-0">
                  HMAC Hex:
                </span>
                <div className="flex items-center gap-2 flex-1 min-w-0 justify-end">
                  <input
                    readOnly
                    value={data.hmac.hex}
                    className="w-full bg-transparent font-mono text-right text-slate-800 dark:text-slate-100 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => onCopy(data.hmac!.hex, "HMAC Hex copiado!")}
                    className="p-1.5 rounded bg-slate-200 dark:bg-night-card2 hover:bg-brand hover:text-white cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-600 dark:text-slate-400 shrink-0">
                  HMAC Base64:
                </span>
                <div className="flex items-center gap-2 flex-1 min-w-0 justify-end">
                  <input
                    readOnly
                    value={data.hmac.base64}
                    className="w-full bg-transparent font-mono text-right text-slate-800 dark:text-slate-100 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => onCopy(data.hmac!.base64, "HMAC Base64 copiado!")}
                    className="p-1.5 rounded bg-slate-200 dark:bg-night-card2 hover:bg-brand hover:text-white cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {data.hmac.verified === true && (
                <div className="pt-2 border-t border-slate-200 dark:border-night-line font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Assinatura HMAC VÁLIDA
                </div>
              )}
              {data.hmac.verified === false && (
                <div className="pt-2 border-t border-slate-200 dark:border-night-line font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                  <XCircle className="w-4 h-4" /> Assinatura HMAC INVÁLIDA — não confere com a
                  chave/payload
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

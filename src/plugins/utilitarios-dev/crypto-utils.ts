// Motor criptográfico e utilitários Dev 100% local (Web Crypto API + RFC 1321 MD5)

const CROCKFORD_BASE32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const NANOID_ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-";

const CHARSETS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  numbers: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{}|;:,.<>?",
};

const AMBIGUOUS_REGEX = /[0Ol1I]/g;

export type TokenFormat =
  | "hex"
  | "hex-upper"
  | "base64url"
  | "base64"
  | "api-key"
  | "alphanumeric"
  | "password"
  | "bytes-array";

export const BYTE_FORMATS = new Set<TokenFormat>([
  "hex",
  "hex-upper",
  "base64",
  "base64url",
  "bytes-array",
]);

export interface TokenStrength {
  level: "militar" | "forte" | "boa" | "fraca";
  label: string;
  color: "emerald" | "blue" | "amber" | "red";
}

export interface TokenGenerationOptions {
  format: TokenFormat;
  bytes?: number;
  length?: number;
  count?: number;
  prefix?: string;
  envKey?: string;
  includeLower?: boolean;
  includeUpper?: boolean;
  includeNumbers?: boolean;
  includeSymbols?: boolean;
  excludeAmbiguous?: boolean;
}

export interface TokenGenerationResult {
  format: TokenFormat;
  count: number;
  length: number;
  entropyBits: number;
  strength: TokenStrength;
  tokens: string[];
  envOutput: string | null;
}

function clampInt(value: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export function randomBytes(size: number): Uint8Array {
  const buf = new Uint8Array(size);
  crypto.getRandomValues(buf);
  return buf;
}

/** CSPRNG unbiased integer in [0, max) */
export function randomInt(max: number): number {
  if (max <= 1) return 0;
  const maxUint32 = 0xffffffff;
  const limit = maxUint32 - ((maxUint32 + 1) % max);
  const arr = new Uint32Array(1);
  let val = 0;
  do {
    crypto.getRandomValues(arr);
    val = arr[0];
  } while (val > limit);
  return val % max;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function utf8ToBase64(str: string): string {
  return bytesToBase64(new TextEncoder().encode(str));
}

export function utf8ToBase64Url(str: string): string {
  return bytesToBase64Url(new TextEncoder().encode(str));
}

export function base64ToUtf8(b64: string): string {
  const clean = b64.trim();
  const binary = atob(clean);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function base64UrlToUtf8(b64u: string): string {
  let padded = b64u.trim().replace(/-/g, "+").replace(/_/g, "/");
  while (padded.length % 4) padded += "=";
  return base64ToUtf8(padded);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function randomFromCharset(length: number, charset: string): string {
  if (!charset.length) {
    throw new Error("O conjunto de caracteres não pode ser vazio.");
  }
  let out = "";
  for (let i = 0; i < length; i++) {
    out += charset[randomInt(charset.length)];
  }
  return out;
}

function evaluateStrength(entropyBits: number): TokenStrength {
  if (entropyBits >= 256)
    return { level: "militar", label: "Altíssima (256+ bits)", color: "emerald" };
  if (entropyBits >= 128)
    return { level: "forte", label: "Forte (128+ bits)", color: "blue" };
  if (entropyBits >= 80)
    return { level: "boa", label: "Boa (80+ bits)", color: "amber" };
  return { level: "fraca", label: "Baixa (< 80 bits)", color: "red" };
}

export function generateTokens(options: TokenGenerationOptions): TokenGenerationResult {
  const format = options.format || "hex";
  const count = clampInt(options.count, 1, 50, 1);
  const prefix = String(options.prefix || "").trim();
  const envKey = String(options.envKey || "")
    .trim()
    .replace(/[^A-Za-z0-9_]/g, "");

  const tokens: string[] = [];
  let entropyBits = 0;

  if (format === "hex" || format === "hex-upper") {
    const bytes = clampInt(options.bytes, 4, 256, 32);
    entropyBits = bytes * 8;
    for (let i = 0; i < count; i++) {
      let raw = bytesToHex(randomBytes(bytes));
      if (format === "hex-upper") raw = raw.toUpperCase();
      tokens.push(prefix ? `${prefix}${raw}` : raw);
    }
  } else if (format === "base64" || format === "base64url") {
    const bytes = clampInt(options.bytes, 4, 256, 32);
    entropyBits = bytes * 8;
    for (let i = 0; i < count; i++) {
      const b = randomBytes(bytes);
      const raw = format === "base64url" ? bytesToBase64Url(b) : bytesToBase64(b);
      tokens.push(prefix ? `${prefix}${raw}` : raw);
    }
  } else if (format === "bytes-array") {
    const bytes = clampInt(options.bytes, 4, 128, 32);
    entropyBits = bytes * 8;
    for (let i = 0; i < count; i++) {
      tokens.push(`[${Array.from(randomBytes(bytes)).join(", ")}]`);
    }
  } else {
    const length = clampInt(options.length, 8, 256, format === "api-key" ? 40 : 32);
    const includeLower = options.includeLower !== false;
    const includeUpper = options.includeUpper !== false;
    const includeNumbers = options.includeNumbers !== false;
    const includeSymbols =
      format === "password" ? options.includeSymbols !== false : Boolean(options.includeSymbols);
    const excludeAmbiguous = Boolean(options.excludeAmbiguous);

    let charset = "";
    if (includeLower) charset += CHARSETS.lower;
    if (includeUpper) charset += CHARSETS.upper;
    if (includeNumbers) charset += CHARSETS.numbers;
    if (includeSymbols) charset += CHARSETS.symbols;
    if (excludeAmbiguous) charset = charset.replace(AMBIGUOUS_REGEX, "");

    if (!charset) {
      throw new Error("Selecione ao menos um tipo de caractere para gerar o token.");
    }

    const uniqueCharset = [...new Set(charset.split(""))].join("");
    entropyBits = Math.round(length * Math.log2(uniqueCharset.length));
    const effectivePrefix = format === "api-key" ? prefix || "prm_live_" : prefix;

    for (let i = 0; i < count; i++) {
      const raw = randomFromCharset(length, uniqueCharset);
      tokens.push(effectivePrefix ? `${effectivePrefix}${raw}` : raw);
    }
  }

  const envOutput = envKey
    ? tokens.map((t, idx) => `${count > 1 ? `${envKey}_${idx + 1}` : envKey}=${t}`).join("\n")
    : null;

  return {
    format,
    count,
    length: tokens[0]?.length || 0,
    entropyBits,
    strength: evaluateStrength(entropyBits),
    tokens,
    envOutput,
  };
}

// ============================================================
// UUID v4 / UUID v7 / ULID / NanoID + Inspetor
// ============================================================

export type IdKind = "uuid-v4" | "uuid-v7" | "ulid" | "nanoid";

export function generateUuidV7(timestampMs = Date.now()): string {
  const bytes = randomBytes(16);
  const ts = BigInt(timestampMs);
  bytes[0] = Number((ts >> 40n) & 0xffn);
  bytes[1] = Number((ts >> 32n) & 0xffn);
  bytes[2] = Number((ts >> 24n) & 0xffn);
  bytes[3] = Number((ts >> 16n) & 0xffn);
  bytes[4] = Number((ts >> 8n) & 0xffn);
  bytes[5] = Number(ts & 0xffn);

  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = bytesToHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function generateUlid(timestampMs = Date.now()): string {
  let time = Math.floor(timestampMs);
  let timePart = "";
  for (let i = 0; i < 10; i++) {
    timePart = CROCKFORD_BASE32[time % 32] + timePart;
    time = Math.floor(time / 32);
  }
  let randPart = "";
  for (let i = 0; i < 16; i++) {
    randPart += CROCKFORD_BASE32[randomInt(32)];
  }
  return timePart + randPart;
}

export function generateIds(options: {
  type: IdKind;
  count?: number;
  uppercase?: boolean;
  noHyphens?: boolean;
  length?: number;
}): string[] {
  const count = clampInt(options.count, 1, 50, 5);
  const nanoidLength = clampInt(options.length, 6, 128, 21);
  const ids: string[] = [];

  for (let i = 0; i < count; i++) {
    let id = "";
    if (options.type === "uuid-v4") id = crypto.randomUUID();
    else if (options.type === "uuid-v7") id = generateUuidV7();
    else if (options.type === "ulid") id = generateUlid();
    else id = randomFromCharset(nanoidLength, NANOID_ALPHABET);

    if (options.noHyphens && (options.type === "uuid-v4" || options.type === "uuid-v7")) {
      id = id.replace(/-/g, "");
    }
    if (options.uppercase && options.type !== "nanoid") {
      id = id.toUpperCase();
    }
    ids.push(id);
  }
  return ids;
}

export interface IdInspectResult {
  valid: boolean;
  error?: string;
  kind?: "UUID" | "ULID";
  canonical?: string;
  version?: string;
  variant?: string;
  timestampMs?: number | null;
  timestampIso?: string | null;
}

export function inspectId(rawValue: string): IdInspectResult {
  const value = String(rawValue || "").trim();
  if (!value) {
    return { valid: false, error: "Informe um UUID ou ULID para inspecionar." };
  }

  const uuidClean = value.replace(/-/g, "").toLowerCase();
  const isUuidFormat =
    /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(value);

  if (isUuidFormat && uuidClean.length === 32) {
    const version = parseInt(uuidClean[12], 16);
    const variantNibble = parseInt(uuidClean[16], 16);
    let variant = "Desconhecida";
    if ((variantNibble & 0x8) === 0) variant = "NCS (legado)";
    else if ((variantNibble & 0xc) === 0x8) variant = "RFC 4122 / RFC 9562";
    else if ((variantNibble & 0xe) === 0xc) variant = "Microsoft GUID";
    else variant = "Reservada";

    let timestampMs: number | null = null;
    let timestampIso: string | null = null;
    if (version === 7) {
      timestampMs = parseInt(uuidClean.slice(0, 12), 16);
      timestampIso = new Date(timestampMs).toISOString();
    }

    const canonical = `${uuidClean.slice(0, 8)}-${uuidClean.slice(8, 12)}-${uuidClean.slice(12, 16)}-${uuidClean.slice(16, 20)}-${uuidClean.slice(20)}`;
    return {
      valid: true,
      kind: "UUID",
      canonical,
      version: `v${version}`,
      variant,
      timestampMs,
      timestampIso,
    };
  }

  const ulidUpper = value.toUpperCase();
  if (/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(ulidUpper)) {
    let timestampMs = 0;
    for (let i = 0; i < 10; i++) {
      timestampMs = timestampMs * 32 + CROCKFORD_BASE32.indexOf(ulidUpper[i]);
    }
    return {
      valid: true,
      kind: "ULID",
      canonical: ulidUpper,
      version: "Crockford Base32 (128-bit)",
      variant: "Monotônico / Ordenável por tempo",
      timestampMs,
      timestampIso: new Date(timestampMs).toISOString(),
    };
  }

  return { valid: false, error: "Formato não reconhecido como UUID ou ULID válido." };
}

// ============================================================
// MD5 (RFC 1321 puro TS) + SHA-1/256/384/512 + HMAC (Web Crypto)
// ============================================================

const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9,
  14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];
const MD5_K = Array.from({ length: 64 }, (_, i) =>
  Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0
);

export function md5Bytes(input: Uint8Array): Uint8Array {
  const origBitLen = input.length * 8;
  const padLen = (56 - ((input.length + 1) % 64) + 64) % 64;
  const padded = new Uint8Array(input.length + 1 + padLen + 8);
  padded.set(input);
  padded[input.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, origBitLen >>> 0, true);
  view.setUint32(padded.length - 4, Math.floor(origBitLen / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < padded.length; offset += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j++) M[j] = view.getUint32(offset + j * 4, true);

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F = 0;
      let g = 0;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + MD5_K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      const s = MD5_S[i];
      B = (B + ((F << s) | (F >>> (32 - s)))) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return out;
}

async function digestSubtle(algo: "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512", data: Uint8Array) {
  const buf = await crypto.subtle.digest(algo, data as BufferSource);
  return new Uint8Array(buf);
}

async function hmacSubtle(
  algo: "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512",
  secret: string,
  message: string
): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: { name: algo } },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return new Uint8Array(sig);
}

export interface HashResult {
  inputBytes: number;
  encoding: "hex" | "base64";
  hashes: {
    md5: string;
    sha1: string;
    sha256: string;
    sha384: string;
    sha512: string;
  };
  hmac: {
    algorithm: string;
    hex: string;
    base64: string;
    verified: boolean | null;
  } | null;
}

export async function computeHashes(
  input: string,
  options: {
    encoding?: "hex" | "base64";
    secret?: string;
    hmacAlgorithm?: "sha256" | "sha512" | "sha384" | "sha1";
    expectedSignature?: string;
  } = {}
): Promise<HashResult> {
  const encoding = options.encoding === "base64" ? "base64" : "hex";
  const data = new TextEncoder().encode(input);
  const fmt = (b: Uint8Array) => (encoding === "base64" ? bytesToBase64(b) : bytesToHex(b));

  const [sha1B, sha256B, sha384B, sha512B] = await Promise.all([
    digestSubtle("SHA-1", data),
    digestSubtle("SHA-256", data),
    digestSubtle("SHA-384", data),
    digestSubtle("SHA-512", data),
  ]);
  const md5B = md5Bytes(data);

  let hmac: HashResult["hmac"] = null;
  const secret = options.secret || "";
  if (secret.length > 0) {
    const algoMap: Record<string, "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512"> = {
      sha1: "SHA-1",
      sha256: "SHA-256",
      sha384: "SHA-384",
      sha512: "SHA-512",
    };
    const keyAlgo = options.hmacAlgorithm || "sha256";
    const subtleAlgo = algoMap[keyAlgo] || "SHA-256";
    const sigBytes = await hmacSubtle(subtleAlgo, secret, input);
    const hexDigest = bytesToHex(sigBytes);
    const base64Digest = bytesToBase64(sigBytes);

    let verified: boolean | null = null;
    const expected = (options.expectedSignature || "").trim();
    if (expected) {
      verified =
        constantTimeEqual(expected.toLowerCase(), hexDigest.toLowerCase()) ||
        constantTimeEqual(expected, base64Digest);
    }

    hmac = {
      algorithm: keyAlgo.toUpperCase(),
      hex: hexDigest,
      base64: base64Digest,
      verified,
    };
  }

  return {
    inputBytes: data.length,
    encoding,
    hashes: {
      md5: fmt(md5B),
      sha1: fmt(sha1B),
      sha256: fmt(sha256B),
      sha384: fmt(sha384B),
      sha512: fmt(sha512B),
    },
    hmac,
  };
}

// ============================================================
// JWT STUDIO (Decode, Verify & Sign HS256 / HS384 / HS512)
// ============================================================

const JWT_ALGO_MAP: Record<string, "SHA-256" | "SHA-384" | "SHA-512"> = {
  HS256: "SHA-256",
  HS384: "SHA-384",
  HS512: "SHA-512",
};

export interface JwtDecodeResult {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: string;
  claims: {
    iat?: { unix: number; iso: string };
    nbf?: { unix: number; iso: string; active: boolean };
    exp?: { unix: number; iso: string; expired: boolean; remainingSeconds: number };
  };
  verification: {
    checked: boolean;
    valid: boolean | null;
    message: string;
  };
}

export async function decodeJwt(token: string, secret = ""): Promise<JwtDecodeResult> {
  const raw = String(token || "")
    .trim()
    .replace(/^Bearer\s+/i, "");
  const parts = raw.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1]) {
    throw new Error(
      "JWT inválido: o token deve possuir exatamente 3 segmentos separados por ponto (header.payload.signature)."
    );
  }

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(base64UrlToUtf8(parts[0]));
  } catch {
    throw new Error("JWT inválido: não foi possível decodificar o Header JSON.");
  }
  try {
    payload = JSON.parse(base64UrlToUtf8(parts[1]));
  } catch {
    throw new Error("JWT inválido: não foi possível decodificar o Payload JSON.");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const claims: JwtDecodeResult["claims"] = {};
  if (typeof payload.iat === "number") {
    claims.iat = { unix: payload.iat, iso: new Date(payload.iat * 1000).toISOString() };
  }
  if (typeof payload.nbf === "number") {
    claims.nbf = {
      unix: payload.nbf,
      iso: new Date(payload.nbf * 1000).toISOString(),
      active: nowSec >= payload.nbf,
    };
  }
  if (typeof payload.exp === "number") {
    const remainingSeconds = payload.exp - nowSec;
    claims.exp = {
      unix: payload.exp,
      iso: new Date(payload.exp * 1000).toISOString(),
      expired: remainingSeconds <= 0,
      remainingSeconds,
    };
  }

  let verification: JwtDecodeResult["verification"] = {
    checked: false,
    valid: null,
    message: "Informe o segredo para validar a assinatura.",
  };

  if (secret) {
    const alg = String(header.alg || "").toUpperCase();
    const subtleAlgo = JWT_ALGO_MAP[alg];
    if (!subtleAlgo) {
      verification = {
        checked: true,
        valid: false,
        message: `Verificação por segredo suportada apenas para HS256, HS384 e HS512 (algoritmo atual: ${alg || "desconhecido"}).`,
      };
    } else {
      const sigBytes = await hmacSubtle(subtleAlgo, secret, `${parts[0]}.${parts[1]}`);
      const expectedSig = bytesToBase64Url(sigBytes);
      const valid = constantTimeEqual(parts[2], expectedSig);
      verification = {
        checked: true,
        valid,
        message: valid
          ? `Assinatura ${alg} válida e íntegra.`
          : `Assinatura ${alg} inválida para o segredo informado.`,
      };
    }
  }

  return { header, payload, signature: parts[2], claims, verification };
}

export async function signJwt(
  payloadText: string,
  secret: string,
  options: { algorithm: "HS256" | "HS384" | "HS512"; expiresInSeconds?: number }
): Promise<{ token: string; header: Record<string, unknown>; payload: Record<string, unknown> }> {
  const subtleAlgo = JWT_ALGO_MAP[options.algorithm];
  if (!subtleAlgo) {
    throw new Error(`Algoritmo não suportado: ${options.algorithm}.`);
  }
  if (!secret) {
    throw new Error("Informe uma chave secreta (secret) para assinar o JWT.");
  }

  let payloadObj: unknown;
  try {
    payloadObj = JSON.parse(payloadText);
  } catch {
    throw new Error("O payload deve ser um objeto JSON válido.");
  }
  if (!payloadObj || typeof payloadObj !== "object" || Array.isArray(payloadObj)) {
    throw new Error("O payload deve ser um objeto JSON.");
  }

  const finalPayload: Record<string, unknown> = { ...(payloadObj as Record<string, unknown>) };
  const nowSec = Math.floor(Date.now() / 1000);
  if (finalPayload.iat === undefined) finalPayload.iat = nowSec;
  if (
    options.expiresInSeconds &&
    options.expiresInSeconds > 0 &&
    finalPayload.exp === undefined
  ) {
    finalPayload.exp = nowSec + Math.floor(options.expiresInSeconds);
  }

  const header = { alg: options.algorithm, typ: "JWT" };
  const encodedHeader = utf8ToBase64Url(JSON.stringify(header));
  const encodedPayload = utf8ToBase64Url(JSON.stringify(finalPayload));
  const sigBytes = await hmacSubtle(subtleAlgo, secret, `${encodedHeader}.${encodedPayload}`);
  const signature = bytesToBase64Url(sigBytes);

  return {
    token: `${encodedHeader}.${encodedPayload}.${signature}`,
    header,
    payload: finalPayload,
  };
}

// ============================================================
// CODIFICADORES & CONVERSORES
// ============================================================

export type EncodeMode = "base64" | "base64url" | "url" | "hex" | "html";

export function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function runEncodeDecode(
  mode: EncodeMode,
  direction: "encode" | "decode",
  input: string
): string {
  if (mode === "base64") {
    return direction === "encode" ? utf8ToBase64(input) : base64ToUtf8(input);
  }
  if (mode === "base64url") {
    return direction === "encode" ? utf8ToBase64Url(input) : base64UrlToUtf8(input);
  }
  if (mode === "url") {
    return direction === "encode" ? encodeURIComponent(input) : decodeURIComponent(input);
  }
  if (mode === "hex") {
    if (direction === "encode") {
      return bytesToHex(new TextEncoder().encode(input));
    }
    const clean = input.replace(/\s+/g, "");
    if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
      throw new Error(
        "Hexadecimal inválido (precisa ter comprimento par e dígitos 0-9/a-f)."
      );
    }
    const bytes = new Uint8Array(clean.length / 2);
    for (let i = 0; i < clean.length; i += 2) {
      bytes[i / 2] = parseInt(clean.slice(i, i + 2), 16);
    }
    return new TextDecoder().decode(bytes);
  }
  if (direction === "encode") {
    return escapeHtml(input);
  }
  const doc = new DOMParser().parseFromString(input, "text/html");
  return doc.documentElement.textContent || "";
}

// ============================================================
// JSON HELPERS
// ============================================================

export function sortObjectKeysDeep(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(sortObjectKeysDeep);
  if (val && typeof val === "object") {
    const obj = val as Record<string, unknown>;
    return Object.keys(obj)
      .sort((a, b) => a.localeCompare(b))
      .reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = sortObjectKeysDeep(obj[k]);
        return acc;
      }, {});
  }
  return val;
}

export function measureJsonStats(value: unknown): {
  rootType: string;
  keys: number;
  maxDepth: number;
} {
  let keys = 0;
  function walk(node: unknown, depth: number): number {
    if (Array.isArray(node)) {
      return node.reduce<number>((max, item) => Math.max(max, walk(item, depth + 1)), depth);
    }
    if (node && typeof node === "object") {
      const entries = Object.values(node as Record<string, unknown>);
      keys += entries.length;
      return entries.reduce<number>((max, item) => Math.max(max, walk(item, depth + 1)), depth);
    }
    return depth;
  }
  const maxDepth = walk(value, 0);
  const rootType = Array.isArray(value)
    ? `Array (${value.length} itens)`
    : value === null
      ? "null"
      : typeof value;
  return { rootType, keys, maxDepth };
}

// ============================================================
// TIMESTAMP & CPF/CNPJ (BR DOCS)
// ============================================================

export function formatRelativeTime(diffSec: number): string {
  const abs = Math.abs(diffSec);
  const prefix = diffSec > 0 ? "em " : "há ";
  if (abs < 60) return `${prefix}${Math.round(abs)}s`;
  if (abs < 3600) return `${prefix}${Math.round(abs / 60)} min`;
  if (abs < 86400) return `${prefix}${Math.round(abs / 3600)} h`;
  return `${prefix}${Math.round(abs / 86400)} dia(s)`;
}

function generateSingleCpf(formatted: boolean): string {
  const digits: number[] = [];
  for (let i = 0; i < 9; i++) digits.push(randomInt(10));
  if (digits.every((d) => d === digits[0])) digits[8] = (digits[8] + 1) % 10;

  let sum1 = 0;
  for (let i = 0; i < 9; i++) sum1 += digits[i] * (10 - i);
  let d1 = 11 - (sum1 % 11);
  if (d1 >= 10) d1 = 0;
  digits.push(d1);

  let sum2 = 0;
  for (let i = 0; i < 10; i++) sum2 += digits[i] * (11 - i);
  let d2 = 11 - (sum2 % 11);
  if (d2 >= 10) d2 = 0;
  digits.push(d2);

  const raw = digits.join("");
  return formatted
    ? `${raw.slice(0, 3)}.${raw.slice(3, 6)}.${raw.slice(6, 9)}-${raw.slice(9)}`
    : raw;
}

function generateSingleCnpj(formatted: boolean): string {
  const digits: number[] = [];
  for (let i = 0; i < 8; i++) digits.push(randomInt(10));
  digits.push(0, 0, 0, 1);

  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum1 = 0;
  for (let i = 0; i < 12; i++) sum1 += digits[i] * w1[i];
  const r1 = sum1 % 11;
  digits.push(r1 < 2 ? 0 : 11 - r1);

  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum2 = 0;
  for (let i = 0; i < 13; i++) sum2 += digits[i] * w2[i];
  const r2 = sum2 % 11;
  digits.push(r2 < 2 ? 0 : 11 - r2);

  const raw = digits.join("");
  return formatted
    ? `${raw.slice(0, 2)}.${raw.slice(2, 5)}.${raw.slice(5, 8)}/${raw.slice(8, 12)}-${raw.slice(12)}`
    : raw;
}

export function generateBrDocs(type: "cpf" | "cnpj", count = 5, formatted = true): string[] {
  const safeCount = clampInt(count, 1, 50, 5);
  return Array.from({ length: safeCount }, () =>
    type === "cpf" ? generateSingleCpf(formatted) : generateSingleCnpj(formatted)
  );
}

export interface BrDocValidation {
  type: "CPF" | "CNPJ" | "DESCONHECIDO";
  valid: boolean;
  clean: string;
  formatted: string | null;
  reason: string;
}

export function validateBrDoc(value: string): BrDocValidation {
  const clean = String(value || "").replace(/\D/g, "");
  if (clean.length === 11) {
    if (/^(\d)\1{10}$/.test(clean)) {
      return {
        type: "CPF",
        valid: false,
        clean,
        formatted: null,
        reason: "Sequência de dígitos repetidos.",
      };
    }
    const nums = clean.split("").map(Number);
    let sum1 = 0;
    for (let i = 0; i < 9; i++) sum1 += nums[i] * (10 - i);
    let d1 = 11 - (sum1 % 11);
    if (d1 >= 10) d1 = 0;

    let sum2 = 0;
    for (let i = 0; i < 10; i++) sum2 += nums[i] * (11 - i);
    let d2 = 11 - (sum2 % 11);
    if (d2 >= 10) d2 = 0;

    const valid = nums[9] === d1 && nums[10] === d2;
    return {
      type: "CPF",
      valid,
      clean,
      formatted: `${clean.slice(0, 3)}.${clean.slice(3, 6)}.${clean.slice(6, 9)}-${clean.slice(9)}`,
      reason: valid ? "Dígitos verificadores válidos." : "Dígitos verificadores inválidos.",
    };
  }

  if (clean.length === 14) {
    if (/^(\d)\1{13}$/.test(clean)) {
      return {
        type: "CNPJ",
        valid: false,
        clean,
        formatted: null,
        reason: "Sequência de dígitos repetidos.",
      };
    }
    const nums = clean.split("").map(Number);
    const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum1 = 0;
    for (let i = 0; i < 12; i++) sum1 += nums[i] * w1[i];
    const r1 = sum1 % 11;
    const d1 = r1 < 2 ? 0 : 11 - r1;

    const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum2 = 0;
    for (let i = 0; i < 13; i++) sum2 += nums[i] * w2[i];
    const r2 = sum2 % 11;
    const d2 = r2 < 2 ? 0 : 11 - r2;

    const valid = nums[12] === d1 && nums[13] === d2;
    return {
      type: "CNPJ",
      valid,
      clean,
      formatted: `${clean.slice(0, 2)}.${clean.slice(2, 5)}.${clean.slice(5, 8)}/${clean.slice(8, 12)}-${clean.slice(12)}`,
      reason: valid ? "Dígitos verificadores válidos." : "Dígitos verificadores inválidos.",
    };
  }

  return {
    type: "DESCONHECIDO",
    valid: false,
    clean,
    formatted: null,
    reason: "Informe 11 dígitos para CPF ou 14 dígitos para CNPJ.",
  };
}

// ============================================================
// TEXTO — CONVERSOR DE CAIXA & CONTADOR
// ============================================================

export type TextCaseMode =
  | "upper"
  | "lower"
  | "toggle"
  | "title"
  | "sentence"
  | "camel"
  | "pascal"
  | "snake"
  | "kebab"
  | "constant"
  | "slug"
  | "no-accents"
  | "trim-spaces";

function removeAccents(str: string): string {
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function splitToWords(str: string): string[] {
  return removeAccents(str)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export function transformTextCase(text: string, mode: TextCaseMode): string {
  if (!text) return "";
  if (mode === "upper") return text.toLocaleUpperCase("pt-BR");
  if (mode === "lower") return text.toLocaleLowerCase("pt-BR");
  if (mode === "toggle") {
    return Array.from(text)
      .map((ch) => {
        const up = ch.toLocaleUpperCase("pt-BR");
        const low = ch.toLocaleLowerCase("pt-BR");
        return ch === up ? low : up;
      })
      .join("");
  }
  if (mode === "title") {
    return text
      .toLocaleLowerCase("pt-BR")
      .replace(
        /(^|[\s\-_/(\["'])(\p{L})/gu,
        (_m, sep: string, letter: string) => sep + letter.toLocaleUpperCase("pt-BR")
      );
  }
  if (mode === "sentence") {
    return text
      .toLocaleLowerCase("pt-BR")
      .replace(
        /(^\s*|[.!?]\s+|\n\s*)(\p{L})/gu,
        (_m, sep: string, letter: string) => sep + letter.toLocaleUpperCase("pt-BR")
      );
  }
  if (mode === "no-accents") return removeAccents(text);
  if (mode === "trim-spaces") {
    return text
      .split("\n")
      .map((line) => line.trim().replace(/\s+/g, " "))
      .join("\n")
      .trim();
  }

  return text
    .split("\n")
    .map((line) => {
      if (!line.trim()) return "";
      const words = splitToWords(line).map((w) => w.toLowerCase());
      if (words.length === 0) return "";
      if (mode === "camel") {
        return words[0] + words.slice(1).map((w) => w[0].toUpperCase() + w.slice(1)).join("");
      }
      if (mode === "pascal") {
        return words.map((w) => w[0].toUpperCase() + w.slice(1)).join("");
      }
      if (mode === "snake") return words.join("_");
      if (mode === "kebab" || mode === "slug") return words.join("-");
      if (mode === "constant") return words.join("_").toUpperCase();
      return line;
    })
    .join("\n");
}

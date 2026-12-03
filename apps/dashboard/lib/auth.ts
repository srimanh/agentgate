/**
 * DSH-7: dashboard password gate session helpers.
 *
 * Uses Web Crypto APIs only so `createSession` and `verifySession` run identically
 * in Next.js Edge middleware and Node.js API routes without external dependencies.
 */

export const SESSION_COOKIE_NAME = "agentgate_session";
export const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;
export const DEFAULT_DASHBOARD_PATH = "/dashboard";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function getSessionSecret(): string | null {
  const secret = process.env.DASHBOARD_SESSION_SECRET;
  if (!secret || secret.trim().length === 0) return null;
  return secret;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const padded =
    value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importSigningKey(secret: string, usage: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    usage,
  );
}

/**
 * Create an HMAC-SHA256 signed session token containing an expiry timestamp.
 * Fails closed by throwing when `DASHBOARD_SESSION_SECRET` is missing.
 */
export async function createSession(nowMs: number = Date.now()): Promise<string> {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error("DASHBOARD_SESSION_SECRET is not configured");
  }

  const nonceBytes = crypto.getRandomValues(new Uint8Array(16));
  const payload = {
    exp: nowMs + SESSION_MAX_AGE_SECONDS * 1000,
    jti: toBase64Url(nonceBytes),
  };

  const payloadPart = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importSigningKey(secret, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payloadPart));
  return `${payloadPart}.${toBase64Url(new Uint8Array(signature))}`;
}

/**
 * Verify a signed session token's HMAC-SHA256 signature and expiry timestamp.
 * Fails closed (returns false) on missing secret, malformed token, bad signature, or expiry.
 */
export async function verifySession(
  token: string | null | undefined,
  nowMs: number = Date.now(),
): Promise<boolean> {
  const secret = getSessionSecret();
  if (!secret || !token || typeof token !== "string") return false;

  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const [payloadPart, signaturePart] = parts;

  const signatureBytes = fromBase64Url(signaturePart);
  if (!signatureBytes) return false;

  try {
    const key = await importSigningKey(secret, ["verify"]);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      signatureBytes,
      encoder.encode(payloadPart),
    );
    if (!valid) return false;

    const payloadBytes = fromBase64Url(payloadPart);
    if (!payloadBytes) return false;

    const parsed = JSON.parse(decoder.decode(payloadBytes)) as { exp?: unknown };
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp)
    ) {
      return false;
    }

    return parsed.exp > nowMs;
  } catch {
    return false;
  }
}

/** Cookie options shared between login (set) and logout (clear). */
export function getSessionCookieOptions(maxAgeSeconds: number = SESSION_MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

/**
 * Validate `next` redirect targets to prevent open redirects.
 * Allows only same-origin relative paths starting with a single `/`.
 */
export function sanitizeNextPath(raw: unknown): string {
  if (typeof raw !== "string" || raw.length === 0) return DEFAULT_DASHBOARD_PATH;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return DEFAULT_DASHBOARD_PATH;
  }
  if (/[\x00-\x1f\x7f]/.test(raw)) {
    return DEFAULT_DASHBOARD_PATH;
  }
  try {
    const parsed = new URL(raw, "http://localhost");
    if (parsed.origin !== "http://localhost" || parsed.pathname.startsWith("//")) {
      return DEFAULT_DASHBOARD_PATH;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return DEFAULT_DASHBOARD_PATH;
  }
}

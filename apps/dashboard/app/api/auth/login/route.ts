import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { NO_STORE_HEADERS } from "@/lib/approvals";
import {
  createSession,
  getSessionCookieOptions,
  sanitizeNextPath,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";

export const runtime = "nodejs";

const MAX_LOGIN_BODY_BYTES = 4 * 1024;

function passwordMatches(given: string, expected: string): boolean {
  const givenDigest = createHash("sha256").update(given, "utf8").digest();
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(givenDigest, expectedDigest);
}

async function readBoundedText(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; status: 400 | 413 }> {
  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { ok: false, status: 413 };
  }

  if (!req.body) {
    return { ok: false, status: 400 };
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => undefined);
    return { ok: false, status: 400 };
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    return { ok: false, status: 400 };
  }

  return { ok: true, text: Buffer.concat(chunks, totalBytes).toString("utf8") };
}

function failResponse(req: Request, isForm: boolean, status: number, message: string) {
  if (isForm) {
    return NextResponse.redirect(new URL("/login?error=1", req.url), {
      status: 303,
      headers: NO_STORE_HEADERS,
    });
  }
  return NextResponse.json({ error: message }, { status, headers: NO_STORE_HEADERS });
}

function parseLoginCredentials(
  rawText: string,
  isForm: boolean,
): { ok: true; password: string; next: unknown } | { ok: false; message: string } {
  if (isForm) {
    const params = new URLSearchParams(rawText);
    const password = params.get("password");
    if (!password) {
      return { ok: false, message: "Password is required." };
    }
    return { ok: true, password, next: params.get("next") };
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return { ok: false, message: "Invalid request." };
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, message: "Invalid request." };
  }

  const record = body as Record<string, unknown>;
  if (typeof record.password !== "string" || record.password.length === 0) {
    return { ok: false, message: "Password is required." };
  }

  return { ok: true, password: record.password, next: record.next };
}

/** DSH-7: verify dashboard password and issue an HTTP-only HMAC-signed session cookie. */
export async function POST(req: Request) {
  const contentType = (req.headers.get("content-type") ?? "").toLowerCase();
  const isForm = contentType.includes("application/x-www-form-urlencoded");

  const expectedPassword = process.env.DASHBOARD_PASSWORD;
  const sessionSecret = process.env.DASHBOARD_SESSION_SECRET;
  if (!expectedPassword || !sessionSecret || sessionSecret.trim().length === 0) {
    return failResponse(req, isForm, 503, "Dashboard authentication is not configured.");
  }

  const bodyRead = await readBoundedText(req, MAX_LOGIN_BODY_BYTES);
  if (!bodyRead.ok) {
    return failResponse(
      req,
      isForm,
      bodyRead.status,
      bodyRead.status === 413 ? "Request body too large." : "Invalid request.",
    );
  }

  const parsed = parseLoginCredentials(bodyRead.text, isForm);
  if (!parsed.ok) {
    return failResponse(req, isForm, 400, parsed.message);
  }

  if (!passwordMatches(parsed.password, expectedPassword)) {
    return failResponse(req, isForm, 401, "Invalid password.");
  }

  try {
    const redirectTo = sanitizeNextPath(parsed.next);
    const token = await createSession();
    const res = isForm
      ? NextResponse.redirect(new URL(redirectTo, req.url), {
          status: 303,
          headers: NO_STORE_HEADERS,
        })
      : NextResponse.json({ ok: true, redirectTo }, { status: 200, headers: NO_STORE_HEADERS });
    res.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return res;
  } catch (e) {
    console.error("[api/auth/login] session creation failed:", e instanceof Error ? e.message : e);
    return failResponse(req, isForm, 500, "Failed to create session.");
  }
}

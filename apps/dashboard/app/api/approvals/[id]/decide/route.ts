import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { decideApproval, isValidUuid, NO_STORE_HEADERS } from "@/lib/approvals";
import { SESSION_COOKIE_NAME, verifySession } from "@/lib/auth";

// DSH-4: dashboard-authenticated human approval decision endpoint.
export const runtime = "nodejs";

const MAX_BODY_BYTES = 4 * 1024;

function firstHeaderValue(value: string | null): string | null {
  if (!value) return null;
  const first = value.split(",")[0]?.trim();
  return first && first.length > 0 ? first : null;
}

function extractHttpOrigin(parsed: URL): string | null {
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }
  if (
    parsed.username ||
    parsed.password ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash
  ) {
    return null;
  }
  return parsed.origin;
}

function parseOriginHeader(rawOrigin: string | null): string | null {
  if (!rawOrigin) return null;
  const trimmed = rawOrigin.trim();
  if (!trimmed || trimmed.toLowerCase() === "null" || trimmed.endsWith("/")) {
    return null;
  }

  try {
    return extractHttpOrigin(new URL(trimmed));
  } catch {
    return null;
  }
}

function getExpectedOrigin(req: Request): string | null {
  let requestUrl: URL;
  try {
    requestUrl = new URL(req.url);
  } catch {
    return null;
  }

  const forwardedProto = firstHeaderValue(req.headers.get("x-forwarded-proto"))?.toLowerCase();
  let protocol = requestUrl.protocol;
  if (forwardedProto !== undefined) {
    if (forwardedProto !== "http" && forwardedProto !== "https") {
      return null;
    }
    protocol = `${forwardedProto}:`;
  } else if (protocol !== "http:" && protocol !== "https:") {
    return null;
  }

  const host =
    firstHeaderValue(req.headers.get("x-forwarded-host")) ??
    firstHeaderValue(req.headers.get("host")) ??
    requestUrl.host;
  if (!host || /[\s/@?\\#]/.test(host)) {
    return null;
  }

  try {
    return extractHttpOrigin(new URL(`${protocol}//${host}`));
  } catch {
    return null;
  }
}

function isSameOriginRequest(req: Request): boolean {
  const secFetchSite = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite !== undefined && secFetchSite !== "same-origin") {
    return false;
  }

  const requestOrigin = parseOriginHeader(req.headers.get("origin"));
  const expectedOrigin = getExpectedOrigin(req);
  if (!requestOrigin || !expectedOrigin) {
    return false;
  }

  return requestOrigin === expectedOrigin;
}

function isJsonContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  const mediaType = contentType.split(";", 1)[0]?.trim().toLowerCase();
  return mediaType === "application/json";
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

function jsonResponse(body: object, status: number): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOriginRequest(req)) {
    return jsonResponse({ error: "Cross-origin requests are not allowed" }, 403);
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!(await verifySession(token))) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  if (!isJsonContentType(req.headers.get("content-type"))) {
    return jsonResponse({ error: "Content-Type must be application/json" }, 415);
  }

  const { id } = await params;
  if (!isValidUuid(id)) {
    return jsonResponse({ error: "Invalid approval id" }, 400);
  }

  const bodyRead = await readBoundedText(req, MAX_BODY_BYTES);
  if (!bodyRead.ok) {
    return jsonResponse(
      { error: bodyRead.status === 413 ? "Request body too large" : "Invalid JSON body" },
      bodyRead.status,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyRead.text);
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const action = (parsed as Record<string, unknown>).action;
  if (action !== "approve" && action !== "deny") {
    return jsonResponse({ error: 'action must be "approve" or "deny"' }, 400);
  }

  try {
    const result = await decideApproval(id, action, "dashboard");
    if (!result.ok) {
      if (result.reason === "not_found") {
        return jsonResponse({ error: "Approval not found" }, 404);
      }
      if (result.reason === "expired") {
        return jsonResponse({ error: "Approval has expired" }, 409);
      }
      if (result.reason === "already_decided") {
        return jsonResponse({ error: "Approval already decided" }, 409);
      }
      return jsonResponse({ error: "Invalid approval request" }, 400);
    }

    return jsonResponse({ ok: true, approval: result.approval }, 200);
  } catch (e) {
    console.error("[api/approvals/decide] decision failed:", e instanceof Error ? e.message : e);
    return jsonResponse({ error: "Failed to record decision" }, 500);
  }
}

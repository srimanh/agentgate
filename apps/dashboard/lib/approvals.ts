/**
 * API-3: approval request creation and polling helpers.
 *
 * Keeps HTTP validation, authentication, timeout calculation, and Slack
 * notification wiring cleanly testable outside Next.js route exports.
 */
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { parseEvent, type EventRow } from "@/lib/events";
import { serverDb } from "@/lib/supabase";

export const MAX_BODY_BYTES = 16 * 1024;
export const DEFAULT_APPROVAL_TIMEOUT_SECONDS = 120;
export const MAX_APPROVAL_TIMEOUT_SECONDS = 86400;
export const NO_STORE_HEADERS = { "cache-control": "no-store" } as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ApprovalStatus = "pending" | "approved" | "denied" | "expired";

export interface ApprovalRecord {
  id: string;
  status: ApprovalStatus;
  decided_by: string | null;
  decided_at: string | null;
  created_at?: string;
}

export type ApprovalNotifier = (event: EventRow, approvalId: string) => Promise<void>;

export interface ApprovalDeps {
  notify?: ApprovalNotifier;
  now?: () => number;
}

function jsonError(
  status: number,
  message: string,
  extra: object = {},
  headers?: HeadersInit,
): NextResponse {
  return NextResponse.json({ error: message, ...extra }, { status, headers });
}

/** Constant-time API key comparison (matches API-1 /api/events). */
export function keyMatches(given: string | null, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Verify x-agentgate-key before any DB access. Returns an error response or null. */
export function authenticateRequest(req: Request, headers?: HeadersInit): NextResponse | null {
  const expected = process.env.AGENTGATE_PROJECT_KEY;
  if (!expected) return jsonError(503, "not configured", {}, headers);
  if (!keyMatches(req.headers.get("x-agentgate-key"), expected)) {
    return jsonError(401, "unauthorized", {}, headers);
  }
  return null;
}

export function serverProject(): string {
  return process.env.AGENTGATE_PROJECT || "default";
}

export function isValidUuid(id: string): boolean {
  return UUID_RE.test(id);
}

/**
 * Parse AGENTGATE_APPROVAL_TIMEOUT_SECONDS strictly (positive bounded integer,
 * default 120s). Invalid configured values fail closed instead of falling back.
 */
export function getApprovalTimeoutSeconds(): number {
  const raw = process.env.AGENTGATE_APPROVAL_TIMEOUT_SECONDS;
  if (raw === undefined || raw === "") return DEFAULT_APPROVAL_TIMEOUT_SECONDS;
  if (!/^\d+$/.test(raw)) {
    throw new Error("AGENTGATE_APPROVAL_TIMEOUT_SECONDS must be a positive integer");
  }
  const n = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(n) || n < 1 || n > MAX_APPROVAL_TIMEOUT_SECONDS) {
    throw new Error(
      `AGENTGATE_APPROVAL_TIMEOUT_SECONDS must be between 1 and ${MAX_APPROVAL_TIMEOUT_SECONDS}`,
    );
  }
  return n;
}

export function computeExpiresAt(createdAtIso: string, timeoutSeconds: number): string {
  const createdMs = Date.parse(createdAtIso);
  if (!Number.isFinite(createdMs)) {
    throw new Error("invalid approval created_at timestamp");
  }
  return new Date(createdMs + timeoutSeconds * 1000).toISOString();
}

export function isApprovalExpired(
  createdAtIso: string,
  timeoutSeconds: number,
  nowMs: number,
): boolean {
  const createdMs = Date.parse(createdAtIso);
  if (!Number.isFinite(createdMs)) {
    throw new Error("invalid approval created_at timestamp");
  }
  return nowMs - createdMs >= timeoutSeconds * 1000;
}

/**
 * Validate POST /api/approvals body using parseEvent's field whitelist,
 * additionally requiring decision === "ask". Unknown keys (status, id, eventId,
 * decidedBy, decidedAt, project) are never forwarded to Postgres.
 */
export function parseApprovalRequest(body: unknown, project: string) {
  const parsed = parseEvent(body, project);
  if (!parsed.ok) return parsed;
  if (parsed.row.decision !== "ask") {
    return {
      ok: false as const,
      errors: ['decision must be "ask" for approval requests'],
    };
  }
  return parsed;
}

/**
 * Minimal integration seam for SLK-1 (`apps/dashboard/lib/slack.ts`).
 * While Slack is unconfigured (no bot token / channel), warns without claiming
 * delivery; if Slack credentials are set without SLK-1 wired yet, fails with
 * an explicit error (triggering HTTP 502) instead of faking success.
 */
export const defaultNotifyApproval: ApprovalNotifier = async (_event, approvalId) => {
  const hasToken = Boolean(process.env.SLACK_BOT_TOKEN);
  const hasChannel = Boolean(process.env.SLACK_CHANNEL_ID);
  if (!hasToken && !hasChannel) {
    console.warn(
      `[api/approvals] Slack notification skipped for ${approvalId}: SLK-1 unconfigured`,
    );
    return;
  }
  throw new Error("Slack integration (SLK-1) not yet connected");
};

function toStatusPayload(row: ApprovalRecord) {
  return {
    id: row.id,
    status: row.status,
    decidedBy: row.decided_by ?? null,
    decidedAt: row.decided_at ?? null,
  };
}

/** POST /api/approvals handler. */
export async function handleCreateApproval(
  req: Request,
  deps: ApprovalDeps = {},
): Promise<NextResponse> {
  const authError = authenticateRequest(req);
  if (authError) return authError;

  let timeoutSeconds: number;
  try {
    timeoutSeconds = getApprovalTimeoutSeconds();
  } catch (e) {
    console.error("[api/approvals] invalid timeout config:", e instanceof Error ? e.message : e);
    return jsonError(500, "invalid server configuration");
  }

  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return jsonError(413, "body too large");
  }
  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) {
    return jsonError(413, "body too large");
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return jsonError(400, "invalid body", { errors: ["body must be valid JSON"] });
  }

  const parsed = parseApprovalRequest(body, serverProject());
  if (!parsed.ok) {
    return jsonError(400, "invalid body", { errors: parsed.errors });
  }

  let eventId: string;
  let approvalRow: ApprovalRecord & { created_at: string };
  let expiresAt: string;

  try {
    const db = serverDb();
    const { data: eventData, error: eventErr } = await db
      .from("events")
      .insert(parsed.row)
      .select("id")
      .single();
    if (eventErr || !eventData) {
      throw new Error(eventErr?.message ?? "no event row returned");
    }
    eventId = eventData.id;

    // Separate PostgREST insert: if this fails, keep the audit event row intact.
    const { data: createdApproval, error: approvalErr } = await db
      .from("approvals")
      .insert({ event_id: eventId, status: "pending" })
      .select("id, status, created_at")
      .single();
    if (approvalErr || !createdApproval) {
      throw new Error(approvalErr?.message ?? "no approval row returned");
    }
    approvalRow = createdApproval as ApprovalRecord & { created_at: string };
    expiresAt = computeExpiresAt(approvalRow.created_at, timeoutSeconds);
  } catch (e) {
    console.error("[api/approvals] create failed:", e instanceof Error ? e.message : e);
    return jsonError(500, "failed to create approval");
  }

  const notify = deps.notify ?? defaultNotifyApproval;
  try {
    await notify(parsed.row, approvalRow.id);
  } catch (e) {
    console.error("[api/approvals] slack notify failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      {
        error: "failed to notify slack",
        id: approvalRow.id,
        eventId,
        status: approvalRow.status,
        expiresAt,
      },
      { status: 502 },
    );
  }

  return NextResponse.json(
    {
      id: approvalRow.id,
      eventId,
      status: approvalRow.status,
      expiresAt,
    },
    { status: 201 },
  );
}

/** GET /api/approvals/:id handler. */
export async function handleGetApproval(
  req: Request,
  id: string,
  deps: ApprovalDeps = {},
): Promise<NextResponse> {
  const authError = authenticateRequest(req, NO_STORE_HEADERS);
  if (authError) return authError;

  let timeoutSeconds: number;
  try {
    timeoutSeconds = getApprovalTimeoutSeconds();
  } catch (e) {
    console.error("[api/approvals] invalid timeout config:", e instanceof Error ? e.message : e);
    return jsonError(500, "invalid server configuration", {}, NO_STORE_HEADERS);
  }

  if (!isValidUuid(id)) {
    return jsonError(400, "invalid approval id", {}, NO_STORE_HEADERS);
  }

  const project = serverProject();
  const nowMs = (deps.now ?? Date.now)();

  try {
    const db = serverDb();
    const { data: row, error: fetchErr } = await db
      .from("approvals")
      .select("id, status, decided_by, decided_at, created_at, events!inner(project)")
      .eq("id", id)
      .eq("events.project", project)
      .maybeSingle();

    if (fetchErr) throw new Error(fetchErr.message);
    if (!row) return jsonError(404, "approval not found", {}, NO_STORE_HEADERS);

    const record = row as unknown as ApprovalRecord & { created_at: string };
    if (
      record.status === "pending" &&
      isApprovalExpired(record.created_at, timeoutSeconds, nowMs)
    ) {
      // Atomic conditional transition prevents overwriting a concurrent SLK-2 decision.
      const { data: expiredRow, error: expireErr } = await db
        .from("approvals")
        .update({ status: "expired" })
        .eq("id", record.id)
        .eq("status", "pending")
        .select("id, status, decided_by, decided_at")
        .maybeSingle();
      if (expireErr) throw new Error(expireErr.message);
      if (expiredRow) {
        return NextResponse.json(toStatusPayload(expiredRow as unknown as ApprovalRecord), {
          status: 200,
          headers: NO_STORE_HEADERS,
        });
      }

      // Re-read authorized row when conditional update matched 0 rows (lost race to concurrent writer).
      const { data: latestRow, error: rereadErr } = await db
        .from("approvals")
        .select("id, status, decided_by, decided_at, events!inner(project)")
        .eq("id", id)
        .eq("events.project", project)
        .maybeSingle();
      if (rereadErr) throw new Error(rereadErr.message);
      if (!latestRow) return jsonError(404, "approval not found", {}, NO_STORE_HEADERS);
      return NextResponse.json(toStatusPayload(latestRow as unknown as ApprovalRecord), {
        status: 200,
        headers: NO_STORE_HEADERS,
      });
    }

    return NextResponse.json(toStatusPayload(record), { status: 200, headers: NO_STORE_HEADERS });
  } catch (e) {
    console.error("[api/approvals] fetch failed:", e instanceof Error ? e.message : e);
    return jsonError(500, "failed to fetch approval", {}, NO_STORE_HEADERS);
  }
}

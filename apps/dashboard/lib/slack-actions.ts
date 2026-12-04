/**
 * SLK-2 / SLK-4: secure Slack interactive button handler helpers.
 *
 * Verifies Slack v0 HMAC-SHA256 signatures over the raw request body before any
 * payload parsing, validates `block_actions` payloads, atomically records
 * approve/deny decisions in Supabase, and replaces the original Slack message.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  decideApproval,
  isValidUuid,
  NO_STORE_HEADERS,
  type ApprovalAction,
  type DecideApprovalResult,
} from "@/lib/approvals";
import { clean, MAX_SHORT } from "@/lib/events";

export const SLACK_REPLAY_WINDOW_SECONDS = 5 * 60;
export const SLACK_REPLACEMENT_TIMEOUT_MS = 5000;
const ALLOWED_RESPONSE_HOSTS = ["hooks.slack.com", "hooks.slack-gov.com"] as const;

export type SlackDecisionAction = ApprovalAction;

export interface ParsedSlackAction {
  action: SlackDecisionAction;
  approvalId: string;
  decidedBy: string;
  responseUrl: string | null;
  originalCommand: string | null;
}

export interface SlackActionDeps {
  afterResponse: (task: () => Promise<void>) => void;
  now?: () => number;
  fetch?: typeof fetch;
}

export interface SlackReplacementPayload {
  replace_original: true;
  text: string;
  blocks: Array<{
    type: "section";
    text: {
      type: "mrkdwn";
      text: string;
    };
  }>;
}

const escMrkdwn = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Strictly validate Slack `response_url` to prevent SSRF:
 * HTTPS only, no credentials or custom ports, and host must match Slack response domains.
 */
export function validateSlackResponseUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password || parsed.port !== "") return null;

  const host = parsed.hostname.toLowerCase();
  if (!host || host.split(".").some((label) => label.length === 0)) return null;

  const allowed = ALLOWED_RESPONSE_HOSTS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  );
  if (!allowed) return null;

  return parsed.toString();
}

/** Extract the original command from Slack `message.blocks` (SLK-1 layout) or fallback `text`. */
export function extractOriginalCommand(message: unknown): string | null {
  if (!isPlainObject(message)) return null;

  if (Array.isArray(message.blocks)) {
    for (const block of message.blocks) {
      if (!isPlainObject(block) || block.type !== "section") continue;
      if (!isPlainObject(block.text) || typeof block.text.text !== "string") continue;
      const text = block.text.text;
      if (text.startsWith("*Command*")) {
        let cmd = text.replace(/^\*Command\*\s*\n?/, "").trim();
        if (cmd.startsWith("```") && cmd.endsWith("```") && cmd.length >= 6) {
          cmd = cmd.slice(3, -3).trim();
        }
        return cmd || null;
      }
    }

    for (const block of message.blocks) {
      if (!isPlainObject(block) || block.type !== "section") continue;
      if (!isPlainObject(block.text) || typeof block.text.text !== "string") continue;
      const match = block.text.text.match(/```([\s\S]*?)```/);
      if (match && match[1].trim()) {
        return match[1].trim();
      }
    }
  }

  if (typeof message.text === "string" && message.text.trim()) {
    return message.text.trim();
  }

  return null;
}

/** Build the Slack `replace_original` message payload without interactive action buttons. */
export function buildDecisionMessagePayload({
  status,
  decidedBy,
  decidedAt,
  command,
}: {
  status: "approved" | "denied" | "expired";
  decidedBy: string | null;
  decidedAt: string | null;
  command: string | null;
}): SlackReplacementPayload {
  let summary: string;
  if (status === "expired") {
    summary = decidedAt ? `⏱️ Expired at ${decidedAt}` : "⏱️ Expired (approval timed out)";
  } else {
    const statusLabel = status === "approved" ? "✅ Approved" : "❌ Denied";
    const actorPart = decidedBy ? ` by ${escMrkdwn(decidedBy)}` : "";
    const timePart = decidedAt ? ` at ${decidedAt}` : "";
    summary = `${statusLabel}${actorPart}${timePart}`;
  }

  const blocks: SlackReplacementPayload["blocks"] = [
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: summary,
      },
    },
  ];

  if (command) {
    const safeCommand = command.replace(/```/g, "`\u200b``");
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Command*\n\`\`\`${safeCommand}\`\`\``,
      },
    });
  }

  return {
    replace_original: true,
    text: command ? `${summary} — ${command}` : summary,
    blocks,
  };
}

async function postSlackReplacement(
  responseUrl: string | null,
  payload: SlackReplacementPayload,
  fetchFn: typeof fetch,
): Promise<void> {
  if (responseUrl === null) return;
  const validResponseUrl = validateSlackResponseUrl(responseUrl);
  if (!validResponseUrl) {
    console.error("[api/slack/actions] rejected untrusted Slack response_url");
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error("Slack message replacement timed out"));
  }, SLACK_REPLACEMENT_TIMEOUT_MS);

  try {
    const slackRes = await fetchFn(validResponseUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload),
      redirect: "error",
      signal: controller.signal,
    });
    if (!slackRes.ok) {
      console.error(`[api/slack/actions] Slack message update failed: HTTP ${slackRes.status}`);
    }
  } catch (updateErr) {
    const msg =
      updateErr instanceof Error
        ? updateErr.message.replace(/https?:\/\/\S+/gi, "[redacted-url]")
        : "unknown error";
    console.error("[api/slack/actions] Slack message update failed:", msg);
  } finally {
    clearTimeout(timer);
  }
}

function jsonError(status: number, message: string): NextResponse {
  return NextResponse.json({ error: message }, { status, headers: NO_STORE_HEADERS });
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Verify Slack v0 HMAC-SHA256 signature and 5-minute replay window against raw request text.
 * Fails closed (returns false) on missing secret, missing headers, or malformed timestamps.
 */
export function verifySlackSignature(
  rawBody: string,
  headers: Headers,
  nowMs: number = Date.now(),
): boolean {
  const signingSecret = process.env.SLACK_SIGNING_SECRET;
  if (!signingSecret) return false;

  const timestampHeader = headers.get("x-slack-request-timestamp");
  const signatureHeader = headers.get("x-slack-signature");
  if (!timestampHeader || !signatureHeader) return false;

  if (!/^\d+$/.test(timestampHeader)) return false;
  const timestampSeconds = Number.parseInt(timestampHeader, 10);
  if (!Number.isSafeInteger(timestampSeconds)) return false;

  const nowSeconds = Math.floor(nowMs / 1000);
  if (Math.abs(nowSeconds - timestampSeconds) > SLACK_REPLAY_WINDOW_SECONDS) {
    return false;
  }

  const baseString = `v0:${timestampHeader}:${rawBody}`;
  const expectedSignature =
    "v0=" + createHmac("sha256", signingSecret).update(baseString, "utf8").digest("hex");

  const actualBuf = Buffer.from(signatureHeader, "utf8");
  const expectedBuf = Buffer.from(expectedSignature, "utf8");
  return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Parse form-encoded Slack `block_actions` payload after signature verification.
 * Accepts only `approve` / `deny` actions with a valid UUID approval ID.
 */
export function parseSlackActionPayload(
  rawBody: string,
): { ok: true; data: ParsedSlackAction } | { ok: false; error: string } {
  const params = new URLSearchParams(rawBody);
  const payloads = params.getAll("payload");
  if (payloads.length !== 1 || !payloads[0]) {
    return { ok: false, error: "missing payload field" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(payloads[0]);
  } catch {
    return { ok: false, error: "payload must be valid JSON" };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: "payload must be a JSON object" };
  }

  if (parsed.type !== "block_actions") {
    return { ok: false, error: "unsupported interaction type" };
  }

  if (!Array.isArray(parsed.actions) || parsed.actions.length === 0) {
    return { ok: false, error: "missing actions" };
  }

  const firstAction = parsed.actions[0];
  if (!isPlainObject(firstAction)) {
    return { ok: false, error: "invalid action entry" };
  }

  const actionId = firstAction.action_id;
  if (actionId !== "approve" && actionId !== "deny") {
    return { ok: false, error: "unsupported action" };
  }

  const approvalId = firstAction.value;
  if (typeof approvalId !== "string" || !isValidUuid(approvalId)) {
    return { ok: false, error: "invalid approval id" };
  }

  if (!isPlainObject(parsed.user)) {
    return { ok: false, error: "missing user" };
  }

  const rawName = typeof parsed.user.name === "string" ? parsed.user.name.trim() : "";
  const rawId = typeof parsed.user.id === "string" ? parsed.user.id.trim() : "";
  const actor = rawName || rawId;
  if (!actor) {
    return { ok: false, error: "missing user identifier" };
  }

  const responseUrl = typeof parsed.response_url === "string" ? parsed.response_url.trim() : null;

  return {
    ok: true,
    data: {
      action: actionId,
      approvalId,
      decidedBy: clean(actor, MAX_SHORT),
      responseUrl: responseUrl || null,
      originalCommand: extractOriginalCommand(parsed.message),
    },
  };
}

/** POST /api/slack/actions handler. */
export async function handleSlackAction(
  req: Request,
  deps: SlackActionDeps,
): Promise<NextResponse> {
  const rawBody = await req.text();
  const nowFn = deps.now ?? Date.now;
  const fetchFn = deps.fetch ?? fetch;

  if (!verifySlackSignature(rawBody, req.headers, nowFn())) {
    return jsonError(401, "unauthorized");
  }

  const parsed = parseSlackActionPayload(rawBody);
  if (!parsed.ok) {
    return jsonError(400, parsed.error);
  }

  const { action, approvalId, decidedBy, responseUrl, originalCommand } = parsed.data;

  let result: DecideApprovalResult;
  try {
    result = await decideApproval(approvalId, action, decidedBy, { now: nowFn });
  } catch (e) {
    console.error(
      "[api/slack/actions] action handling failed:",
      e instanceof Error ? e.message : e,
    );
    return jsonError(500, "failed to process slack action");
  }

  if (!result.ok && result.reason !== "expired" && result.reason !== "already_decided") {
    if (result.reason === "not_found") return jsonError(404, "approval not found");
    return jsonError(400, "invalid approval request");
  }

  // A stale click is safe to acknowledge. Refresh it with persisted state, never
  // with the stale click's action or actor. The ACK does not wait for Slack's webhook.
  const approval = result.approval;
  if (responseUrl && approval && approval.status !== "pending") {
    const { status, decided_by: actor, decided_at: decidedAt } = approval;
    try {
      deps.afterResponse(() =>
        postSlackReplacement(
          responseUrl,
          buildDecisionMessagePayload({
            status,
            decidedBy: actor,
            decidedAt,
            command: originalCommand,
          }),
          fetchFn,
        ),
      );
    } catch {
      // A scheduler failure must not turn a completed decision into a failed click.
      console.error("[api/slack/actions] could not schedule Slack message update");
    }
  }

  return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
}

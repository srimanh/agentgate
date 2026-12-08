import type { EventRow } from "./events";

const SLACK_API_URL = "https://slack.com/api/chat.postMessage";
const SLACK_POST_TIMEOUT_MS = 5000;
const ALERT_COMMAND_MAX_CHARS = 200;
const ALERT_COLOR = "#dc2626";

const RISK_RANK: Record<EventRow["risk"], number> = {
  low: 1,
  medium: 2,
  high: 3,
};

const SECRET_PATTERNS: Array<{ re: RegExp; replacement: string }> = [
  { re: /(?<![A-Za-z0-9])sk-(?:ant-)?[A-Za-z0-9_-]{16,}/g, replacement: "[REDACTED]" },
  { re: /(?<![A-Za-z0-9])gh[pousr]_[A-Za-z0-9]{20,}/g, replacement: "[REDACTED]" },
  { re: /github_pat_[A-Za-z0-9_]{20,}/g, replacement: "[REDACTED]" },
  { re: /AKIA[0-9A-Z]{16}/g, replacement: "[REDACTED]" },
  { re: /xox[bpa]-[A-Za-z0-9-]{10,}/g, replacement: "[REDACTED]" },
  { re: /sb_secret_[A-Za-z0-9_-]{10,}/g, replacement: "[REDACTED]" },
  { re: /AIza[0-9A-Za-z_-]{30,}/g, replacement: "[REDACTED]" },
  {
    re: /eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g,
    replacement: "[REDACTED]",
  },
  { re: /(\bBearer\s+)[A-Za-z0-9._~+/-]{12,}=*/gi, replacement: "$1[REDACTED]" },
  { re: /(https?:\/\/[^:\s/@]+:)[^@\s/]+(@)/gi, replacement: "$1[REDACTED]$2" },
  {
    re: /([?&](?:api[_-]?key|token|secret|password|passwd|auth|key)=)[^&\s]+/gi,
    replacement: "$1[REDACTED]",
  },
];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function formatCommandBlock(raw: string, maxChars: number, withEllipsis = false): string {
  const chars = Array.from(raw);
  const sliced =
    chars.length > maxChars
      ? withEllipsis
        ? `${chars.slice(0, Math.max(0, maxChars - 1)).join("")}…`
        : chars.slice(0, maxChars).join("")
      : raw;
  return esc(sliced).replace(/```/g, "`\u200b``");
}

function redactSecrets(text: string): string {
  let out = text;
  for (const { re, replacement } of SECRET_PATTERNS) {
    out = out.replace(re, replacement);
  }
  return out;
}

function normalizeHttpOrigin(candidate: string | undefined): string | null {
  if (!candidate) return null;
  const trimmed = candidate.trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function resolveDashboardBaseUrl(explicitBaseUrl?: string): string {
  const candidates = [
    process.env.AGENTGATE_DASHBOARD_URL,
    explicitBaseUrl,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
    process.env.AGENTGATE_API_URL,
  ];
  for (const candidate of candidates) {
    const origin = normalizeHttpOrigin(candidate);
    if (origin) return origin;
  }
  return "http://localhost:3000";
}

function buildEventUrl(eventId?: string, baseUrl?: string): string {
  const origin = resolveDashboardBaseUrl(baseUrl);
  return eventId ? `${origin}/events/${encodeURIComponent(eventId)}` : `${origin}/dashboard`;
}

interface SlackResponse {
  ok: boolean;
  ts?: string;
  error?: string;
}

export interface SlackPostResult {
  ok: boolean;
  ts?: string;
  error?: string;
}

export type AlertEvent = EventRow & { id?: string };

export interface SendAlertOptions {
  baseUrl?: string;
}

/**
 * Resolve minimum risk level required for SLK-3 block alerts via `SLACK_ALERT_MIN_RISK`.
 * Defaults to `"high"` (fail closed to high-risk-only if unset or unrecognized).
 */
export function getAlertMinRisk(): EventRow["risk"] {
  const raw = process.env.SLACK_ALERT_MIN_RISK?.trim().toLowerCase();
  if (raw === "low" || raw === "medium" || raw === "high") {
    return raw;
  }
  return "high";
}

/** Return true only for blocked events meeting the configured minimum risk threshold. */
export function shouldSendBlockAlert(event: Pick<EventRow, "decision" | "risk">): boolean {
  if (event.decision !== "block") return false;
  return RISK_RANK[event.risk] >= RISK_RANK[getAlertMinRisk()];
}

async function postSlackMessage(
  buildPayload: (channel: string) => Record<string, unknown>,
): Promise<SlackPostResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SLACK_POST_TIMEOUT_MS);

  try {
    const token = process.env.SLACK_BOT_TOKEN;
    const channel = process.env.SLACK_CHANNEL_ID;

    if (!token || !channel) {
      return { ok: false, error: "Missing Slack environment variables" };
    }

    const response = await fetch(SLACK_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=utf-8",
      },
      body: JSON.stringify(buildPayload(channel)),
      signal: controller.signal,
      redirect: "error",
    });

    let result: SlackResponse | null = null;
    try {
      result = (await response.json()) as SlackResponse;
    } catch {
      result = null;
    }

    if (!response.ok || !result?.ok) {
      return {
        ok: false,
        error: result?.error ?? response.statusText ?? `Slack HTTP ${response.status}`,
      };
    }

    return { ok: true, ts: result.ts };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Unknown Slack error",
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendApproval(event: EventRow, approvalId: string): Promise<SlackPostResult> {
  const command = formatCommandBlock(event.input, 500);
  const user = esc(event.user);
  const target = esc(event.target ?? "—");
  const rule = esc(event.rule);

  return postSlackMessage((channel) => ({
    channel,
    text: `AgentGate approval needed: ${event.tool} for ${target}`,
    blocks: [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: "AgentGate approval needed",
        },
      },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: `*User*\n${user}` },
          { type: "mrkdwn", text: `*Tool*\n${event.tool}` },
          { type: "mrkdwn", text: `*Target*\n${target}` },
          { type: "mrkdwn", text: `*Risk*\n${event.risk}` },
          { type: "mrkdwn", text: `*Rule*\n${rule}` },
        ],
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*Command*\n\`\`\`${command}\`\`\``,
        },
      },
      {
        type: "actions",
        elements: [
          {
            type: "button",
            text: { type: "plain_text", text: "Approve" },
            style: "primary",
            action_id: "approve",
            value: approvalId,
          },
          {
            type: "button",
            text: { type: "plain_text", text: "Deny" },
            style: "danger",
            action_id: "deny",
            value: approvalId,
          },
        ],
      },
    ],
  }));
}

/** SLK-3: post a red Slack alert for blocked events with secret hygiene and a dashboard link. */
export async function sendAlert(
  event: AlertEvent,
  options?: SendAlertOptions,
): Promise<SlackPostResult> {
  const rule = esc(event.rule);
  const target = esc(redactSecrets(event.target ?? "—"));
  const reason = esc(redactSecrets(event.reason));
  const rawCommand = event.rule.startsWith("secrets.")
    ? "[redacted — secret rule triggered]"
    : redactSecrets(event.input);
  const command = formatCommandBlock(rawCommand, ALERT_COMMAND_MAX_CHARS, true);
  const eventUrl = buildEventUrl(event.id, options?.baseUrl);
  const heading =
    event.risk === "high" ? "AgentGate blocked high-risk action" : "AgentGate blocked action";

  return postSlackMessage((channel) => ({
    channel,
    text: `${heading} (${rule}): ${eventUrl}`,
    attachments: [
      {
        color: ALERT_COLOR,
        fallback: `${heading} — rule ${event.rule} — ${eventUrl}`,
        blocks: [
          {
            type: "header",
            text: {
              type: "plain_text",
              text: heading,
            },
          },
          {
            type: "section",
            fields: [
              { type: "mrkdwn", text: `*Rule*\n${rule}` },
              { type: "mrkdwn", text: `*Target*\n${target}` },
            ],
          },
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: `*Reason*\n${reason}`,
            },
          },
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: `*Command*\n\`\`\`${command}\`\`\``,
            },
          },
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: `<${eventUrl}|View event in dashboard>`,
            },
          },
        ],
      },
    ],
  }));
}

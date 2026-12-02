import type { EventRow } from "./events";

const SLACK_API_URL = "https://slack.com/api/chat.postMessage";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

interface SlackResponse {
  ok: boolean;
  ts?: string;
  error?: string;
}

export async function sendApproval(
  event: EventRow,
  approvalId: string,
): Promise<{ ok: boolean; ts?: string; error?: string }> {
  try {
    const token = process.env.SLACK_BOT_TOKEN;
    const channel = process.env.SLACK_CHANNEL_ID;

    if (!token || !channel) {
      return { ok: false, error: "Missing Slack environment variables" };
    }

    const command = esc(Array.from(event.input).slice(0, 500).join("")).replace(
      /```/g,
      "`\u200b``",
    );
    const user = esc(event.user);
    const target = esc(event.target ?? "—");
    const rule = esc(event.rule);

    const payload = {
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
    };

    const response = await fetch(SLACK_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=utf-8",
      },
      body: JSON.stringify(payload),
    });

    const result = (await response.json()) as SlackResponse;

    if (!response.ok || !result.ok) {
      return {
        ok: false,
        error: result.error ?? response.statusText ?? "Slack request failed",
      };
    }

    return { ok: true, ts: result.ts };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Unknown Slack error",
    };
  }
}

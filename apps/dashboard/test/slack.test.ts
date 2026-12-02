import { afterEach, describe, expect, it, vi } from "vitest";
import { sendApproval } from "@/lib/slack";

const event = {
  project: "agentgate",
  session_id: "session-1",
  user: "Deva",
  tool: "sql",
  input: "DROP TABLE users",
  target: "prod-db",
  decision: "ask",
  rule: "sql.destructive",
  reason: "Destructive SQL operation",
  risk: "high",
} as const;

const approvalId = "00000000-0000-0000-0000-000000000000";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sendApproval", () => {
  it("sends the approval message and returns Slack timestamp", async () => {
    vi.stubEnv("SLACK_BOT_TOKEN", "test-token");
    vi.stubEnv("SLACK_CHANNEL_ID", "test-channel");

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, ts: "123.456" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const result = await sendApproval(event, approvalId);

    expect(result).toEqual({ ok: true, ts: "123.456" });
    expect(mockFetch).toHaveBeenCalledOnce();

    const request = mockFetch.mock.calls[0];
    const payload = JSON.parse(request[1].body as string);

    expect(payload.channel).toBe("test-channel");
    expect(payload.blocks[0].text.text).toBe("AgentGate approval needed");

    const fields = payload.blocks[1].fields.map((field: { text: string }) => field.text);

    expect(fields).toEqual([
      "*User*\nDeva",
      "*Tool*\nsql",
      "*Target*\nprod-db",
      "*Risk*\nhigh",
      "*Rule*\nsql.destructive",
    ]);

    const buttons = payload.blocks[3].elements;

    expect(buttons[0]).toMatchObject({
      action_id: "approve",
      value: approvalId,
      style: "primary",
    });

    expect(buttons[1]).toMatchObject({
      action_id: "deny",
      value: approvalId,
      style: "danger",
    });
  });

  it("truncates the command to 500 characters", async () => {
    vi.stubEnv("SLACK_BOT_TOKEN", "test-token");
    vi.stubEnv("SLACK_CHANNEL_ID", "test-channel");

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const result = await sendApproval({ ...event, input: "a".repeat(600) }, approvalId);

    expect(result).toEqual({ ok: true, ts: undefined });

    const payload = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    const command = payload.blocks[2].text.text;

    expect(command).toContain("a".repeat(500));
    expect(command).not.toContain("a".repeat(501));
  });

  it("escapes mrkdwn and neutralizes triple backticks in user-controlled fields", async () => {
    vi.stubEnv("SLACK_BOT_TOKEN", "test-token");
    vi.stubEnv("SLACK_CHANNEL_ID", "test-channel");

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, ts: "123.456" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const result = await sendApproval(
      {
        ...event,
        user: "Deva & <@U123>",
        target: "prod-db <!here> & >",
        rule: "sql.<rule> & >",
        input: "SELECT 1 ```\n<!channel> & <evil>\n```",
      },
      approvalId,
    );

    expect(result).toEqual({ ok: true, ts: "123.456" });

    const rawBody = mockFetch.mock.calls[0][1].body as string;
    expect(rawBody).not.toContain("<!channel>");
    expect(rawBody).not.toContain("<!here>");
    expect(rawBody).not.toContain("<@U123>");

    const payload = JSON.parse(rawBody);
    expect(payload.text).toBe(
      "AgentGate approval needed: sql for prod-db &lt;!here&gt; &amp; &gt;",
    );

    const fields = payload.blocks[1].fields.map((field: { text: string }) => field.text);
    expect(fields).toEqual([
      "*User*\nDeva &amp; &lt;@U123&gt;",
      "*Tool*\nsql",
      "*Target*\nprod-db &lt;!here&gt; &amp; &gt;",
      "*Risk*\nhigh",
      "*Rule*\nsql.&lt;rule&gt; &amp; &gt;",
    ]);

    const commandText = payload.blocks[2].text.text as string;
    expect(commandText.startsWith("*Command*\n```")).toBe(true);
    expect(commandText.endsWith("```")).toBe(true);
    const innerCommand = commandText.slice("*Command*\n```".length, -"```".length);
    expect(innerCommand).not.toContain("```");
    expect(innerCommand).toContain("`\u200b``");
    expect(innerCommand).toContain("&lt;!channel&gt; &amp; &lt;evil&gt;");
  });

  it("returns failure when Slack environment variables are missing", async () => {
    const result = await sendApproval(event, approvalId);

    expect(result.ok).toBe(false);
    expect(result.error).toBe("Missing Slack environment variables");
  });

  it("returns failure when Slack rejects the message", async () => {
    vi.stubEnv("SLACK_BOT_TOKEN", "test-token");
    vi.stubEnv("SLACK_CHANNEL_ID", "test-channel");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ok: false, error: "channel_not_found" }),
      }),
    );

    const result = await sendApproval(event, approvalId);

    expect(result).toEqual({ ok: false, error: "channel_not_found" });
  });

  it("returns failure when the Slack request throws", async () => {
    vi.stubEnv("SLACK_BOT_TOKEN", "test-token");
    vi.stubEnv("SLACK_CHANNEL_ID", "test-channel");

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Network error")));

    const result = await sendApproval(event, approvalId);

    expect(result).toEqual({ ok: false, error: "Network error" });
  });
});

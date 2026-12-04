import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/github/pull-request/route";

const SECRET = "test-webhook-secret";
const TOKEN = "test-slack-token";
const CHANNEL = "C012PILOT";
const REPO_ID = 417;
const MAX_BYTES = 256 * 1024;
const URL = "https://pilot.example.test/api/github/pull-request";
const privateChannel = {
  id: CHANNEL,
  is_channel: true,
  is_private: true,
  is_member: true,
  is_shared: false,
  is_ext_shared: false,
};
let nextPr = 1;

function payload(action = "opened", number = nextPr++) {
  return {
    action,
    number,
    repository: { id: REPO_ID, full_name: "pretend/private-repo" },
    pull_request: {
      number,
      title: "sensitive title <!channel>",
      body: "sensitive body <@U1>",
      html_url: "https://unexpected.example.test/",
    },
  };
}

function sign(bytes: Uint8Array | string): string {
  return `sha256=${createHmac("sha256", SECRET).update(bytes).digest("hex")}`;
}

function request(body: string | Uint8Array = JSON.stringify(payload()), headers?: HeadersInit) {
  const allHeaders = new Headers({
    "content-type": "application/json",
    "x-hub-signature-256": sign(body),
    "x-github-event": "pull_request",
    "x-github-delivery": "f4c18218-c928-428a-8d2d-f21fc8fd5c2b",
  });
  new Headers(headers).forEach((value, key) => allHeaders.set(key, value));
  return new Request(URL, { method: "POST", headers: allHeaders, body: body as BodyInit });
}

function streamedRequest(body: ReadableStream<Uint8Array>, headers: HeadersInit) {
  // Node's Request requires duplex for user-provided streams.
  const init = { method: "POST", headers, body, duplex: "half" };
  return new Request(URL, init);
}

const fetchMock = vi.fn<typeof fetch>();

function slackOk(channel: Record<string, unknown> = privateChannel) {
  fetchMock.mockImplementation(async (input) => {
    if (String(input) === `https://slack.com/api/conversations.info?channel=${CHANNEL}`) {
      return Response.json({ ok: true, channel });
    }
    if (String(input) === "https://slack.com/api/chat.postMessage") {
      return Response.json({ ok: true, ts: "1.2" });
    }
    throw new Error("unexpected transport destination");
  });
}

beforeEach(() => {
  vi.stubEnv("GITHUB_PR_PILOT_ENABLED", "true");
  vi.stubEnv("GITHUB_PR_WEBHOOK_SECRET", SECRET);
  vi.stubEnv("GITHUB_PR_REPOSITORY_ID", String(REPO_ID));
  vi.stubEnv("GITHUB_PR_SLACK_CHANNEL_ID", CHANNEL);
  vi.stubEnv("SLACK_BOT_TOKEN", TOKEN);
  vi.stubEnv("SLACK_CHANNEL_ID", "C999NOTPILOT");
  fetchMock.mockReset();
  fetchMock.mockRejectedValue(new Error("unexpected transport"));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("POST /api/github/pull-request", () => {
  it("is off by default, with a non-cacheable empty response", async () => {
    vi.stubEnv("GITHUB_PR_PILOT_ENABLED", undefined);
    const res = await POST(request());
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["GITHUB_PR_WEBHOOK_SECRET", undefined],
    ["GITHUB_PR_REPOSITORY_ID", "0417"],
    ["GITHUB_PR_REPOSITORY_ID", "9007199254740992"],
    ["GITHUB_PR_SLACK_CHANNEL_ID", undefined],
    ["GITHUB_PR_SLACK_CHANNEL_ID", "#public"],
    ["SLACK_BOT_TOKEN", undefined],
  ])("fails closed with invalid %s (%s)", async (key, value) => {
    vi.stubEnv(key, value);
    expect((await POST(request())).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["", "sha1=" + "0".repeat(40), "sha256=" + "f".repeat(63), "sha256=" + "f".repeat(64)])(
    "rejects missing or invalid signatures (%s)",
    async (signature) => {
      expect((await POST(request("not JSON", { "x-hub-signature-256": signature }))).status).toBe(
        401,
      );
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("authenticates exact bytes, not normalized text or JSON", async () => {
    const body = JSON.stringify(payload());
    const tampered = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(body)]);
    expect((await POST(request(tampered, { "x-hub-signature-256": sign(body) }))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects invalid authenticated JSON, UTF-8 and PR shape", async () => {
    expect((await POST(request("{"))).status).toBe(400);
    expect((await POST(request(new Uint8Array([0xff])))).status).toBe(400);
    expect((await POST(request(JSON.stringify({ ...payload(), pull_request: {} })))).status).toBe(
      400,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("bounds declared length and streamed bytes without trusting content-length", async () => {
    expect((await POST(request("{}", { "content-length": String(MAX_BYTES + 1) }))).status).toBe(
      413,
    );
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(MAX_BYTES));
        controller.enqueue(new Uint8Array(1));
      },
      cancel,
    });
    const req = streamedRequest(stream, {
      "content-length": "5",
      "x-github-event": "pull_request",
      "x-hub-signature-256": sign("dummy"),
    });
    expect((await POST(req)).status).toBe(413);
    expect(cancel).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ignores unrelated events/actions and different repo IDs even with matching names", async () => {
    const body = payload();
    for (const event of ["ping", "push", "pull_request_target", ""]) {
      expect((await POST(request(JSON.stringify(body), { "x-github-event": event }))).status).toBe(
        204,
      );
    }
    for (const action of ["closed", "synchronize", "edited", "Opened"]) {
      expect((await POST(request(JSON.stringify({ ...body, action })))).status).toBe(204);
    }
    const repository = { ...body.repository, id: REPO_ID + 1 };
    expect((await POST(request(JSON.stringify({ ...body, repository })))).status).toBe(204);
    const stringId = { ...repository, id: String(REPO_ID) };
    expect((await POST(request(JSON.stringify({ ...body, repository: stringId })))).status).toBe(
      400,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["opened", "reopened"])("posts only safe fields for %s events", async (action) => {
    slackOk();
    const body = payload(action);
    body.repository.full_name = "renamed/repository";
    const res = await POST(request(` \n${JSON.stringify(body, null, 2)} \n`));
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `https://slack.com/api/conversations.info?channel=${CHANNEL}`,
      expect.objectContaining({
        headers: { Authorization: `Bearer ${TOKEN}` },
        redirect: "error",
        signal: expect.any(AbortSignal),
      }),
    );
    const [url, options] = fetchMock.mock.calls[1];
    expect(url).toBe("https://slack.com/api/chat.postMessage");
    expect(options).toMatchObject({ method: "POST", redirect: "error" });
    expect(JSON.parse(options?.body as string)).toEqual({
      channel: CHANNEL,
      text: `AgentGate pilot: pull request #${body.number} ${action}.`,
      mrkdwn: false,
      unfurl_links: false,
      unfurl_media: false,
    });
  });

  it.each([
    { id: "C012WRONG" },
    { is_private: false },
    { is_member: false },
    { is_channel: false, is_mpim: true },
    { is_shared: true },
    { is_shared: undefined },
    { is_ext_shared: true },
    { is_org_shared: true },
    { is_pending_ext_shared: true },
    { is_archived: true },
  ])("does not post to unsafe Slack destinations (%j)", async (overrides) => {
    slackOk({ ...privateChannel, ...overrides });
    expect((await POST(request())).status).toBe(502);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("suppresses in-flight and successful retries even with a changed delivery ID", async () => {
    slackOk();
    let finishPost!: (value: Response) => void;
    let reachedPost!: () => void;
    const postStarted = new Promise<void>((resolve) => (reachedPost = resolve));
    fetchMock.mockResolvedValueOnce(Response.json({ ok: true, channel: privateChannel }));
    fetchMock.mockImplementationOnce(() => {
      reachedPost();
      return new Promise((resolve) => (finishPost = resolve));
    });

    const body = JSON.stringify(payload());
    const started = POST(request(body));
    await postStarted;
    expect((await POST(request(body))).status).toBe(503);
    finishPost(Response.json({ ok: true }));
    expect((await started).status).toBe(204);
    expect((await POST(request(body, { "x-github-delivery": "changed" }))).status).toBe(204);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("expires completed delivery keys", async () => {
    vi.useFakeTimers();
    slackOk();
    const body = JSON.stringify(payload());
    expect((await POST(request(body))).status).toBe(204);
    await vi.advanceTimersByTimeAsync(15 * 60 * 1_000);
    expect((await POST(request(body))).status).toBe(204);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("allows redelivery on Slack failure without echoing provider errors", async () => {
    slackOk();
    fetchMock.mockResolvedValueOnce(Response.json({ ok: true, channel: privateChannel }));
    fetchMock.mockResolvedValueOnce(
      Response.json({ ok: false, error: "sensitive provider error" }),
    );
    const log = vi.spyOn(console, "error");
    const raw = JSON.stringify(payload());
    const failed = await POST(request(raw));
    expect(failed.status).toBe(502);
    expect(await failed.text()).toBe("");
    expect(log).not.toHaveBeenCalled();
    expect((await POST(request(raw))).status).toBe(204);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("bounds slow uploads and cancels the request body", async () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    const req = streamedRequest(new ReadableStream<Uint8Array>({ cancel }), {
      "x-hub-signature-256": sign("dummy"),
      "x-github-event": "pull_request",
    });
    const pending = POST(req);
    await vi.advanceTimersByTimeAsync(5_000);
    expect((await pending).status).toBe(504);
    expect(cancel).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shares one deadline across upload and Slack, without posting after timeout", async () => {
    vi.useFakeTimers();
    let finishInfo!: (value: Response) => void;
    fetchMock.mockImplementation(() => new Promise((resolve) => (finishInfo = resolve)));
    const raw = JSON.stringify(payload());
    let upload!: ReadableStreamDefaultController<Uint8Array>;
    const req = streamedRequest(
      new ReadableStream<Uint8Array>({
        start(controller) {
          upload = controller;
        },
      }),
      { "x-hub-signature-256": sign(raw), "x-github-event": "pull_request" },
    );
    const pending = POST(req);
    await vi.advanceTimersByTimeAsync(4_000);
    upload.enqueue(new TextEncoder().encode(raw));
    upload.close();
    await vi.advanceTimersByTimeAsync(1_000);
    expect((await pending).status).toBe(504);
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
    finishInfo(Response.json({ ok: true, channel: privateChannel }));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});

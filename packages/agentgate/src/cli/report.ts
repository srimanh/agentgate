/**
 * Best-effort event reporting to the dashboard API.
 * Never throws into the agent's path: callers swallow errors (see ADR 0002).
 */
import type { Action, Decision } from "../types.js";
import { redactProviderCredentials } from "../engine/secrets.js";

/** Keep payloads well under the server's 16KB limit so long commands are still audited. */
const MAX_INPUT = 4000;

/**
 * Bounded provisional timeout for telemetry POSTs (ms).
 * Caps subprocess wait when the dashboard hangs; slow networks or cold TLS may drop events.
 */
export const REPORT_TIMEOUT_MS = 400;

/** API-1: send each decision to the dashboard backend. No-op if not configured. */
export async function sendEvent(a: Action, d: Decision): Promise<void> {
  const url = process.env.AGENTGATE_API_URL;
  if (!url) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REPORT_TIMEOUT_MS);
  try {
    const res = await fetch(`${url}/api/events`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-agentgate-key": process.env.AGENTGATE_PROJECT_KEY ?? "",
      },
      body: JSON.stringify({
        ...a,
        ...d,
        input: Array.from(redactProviderCredentials(a.input)).slice(0, MAX_INPUT).join(""),
      }),
      signal: controller.signal,
    });
    // Cancel unread response body so underlying sockets are released immediately.
    await res.body?.cancel().catch(() => undefined);
  } finally {
    clearTimeout(timer);
  }
}

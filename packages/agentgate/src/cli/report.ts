/**
 * Best-effort event reporting to the dashboard API.
 * Never throws into the agent's path: callers swallow errors (see ADR 0002).
 */
import type { Action, Decision } from "../types.js";
import { auditFields } from "./audit.js";
import { validateApiConfig } from "./approval.js";

/**
 * Bounded provisional timeout for telemetry POSTs (ms).
 * Caps subprocess wait when the dashboard hangs; slow networks or cold TLS may drop events.
 */
export const REPORT_TIMEOUT_MS = 400;

/** API-1: send each decision to the dashboard backend. No-op if not configured. */
export async function sendEvent(a: Action, d: Decision, verifiedTarget?: string): Promise<void> {
  const config = validateApiConfig();
  if (!config.configured || !config.valid) return;
  const { baseUrl, projectKey } = config.config;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REPORT_TIMEOUT_MS);
  try {
    const res = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      redirect: "error",
      headers: {
        "content-type": "application/json",
        "x-agentgate-key": projectKey,
      },
      body: JSON.stringify(auditFields(a, d, verifiedTarget)),
      signal: controller.signal,
    });
    // Cancel unread response body so underlying sockets are released immediately.
    await res.body?.cancel().catch(() => undefined);
  } finally {
    clearTimeout(timer);
  }
}

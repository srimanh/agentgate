import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { parseEvent } from "@/lib/events";
import { sendAlert, shouldSendBlockAlert } from "@/lib/slack";
import { serverDb } from "@/lib/supabase";

// API-1: the npm package posts every decision here.
// SLK-3: post a red Slack alert after saving high-risk (configurable) blocked events.

export const runtime = "nodejs";

const MAX_BODY_BYTES = 16 * 1024;

/** Constant-time key check so response timing does not leak the key. */
function keyMatches(given: string | null, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function error(status: number, message: string, extra: object = {}) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

function resolveRequestBaseUrl(req: Request): string | undefined {
  try {
    const requestUrl = new URL(req.url);
    const forwardedProto = req.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    const protocol =
      forwardedProto === "http" || forwardedProto === "https"
        ? `${forwardedProto}:`
        : requestUrl.protocol;
    if (protocol !== "http:" && protocol !== "https:") return undefined;

    const host =
      req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      req.headers.get("host")?.split(",")[0]?.trim() ||
      requestUrl.host;
    if (!host || /[\s/@?\\#]/.test(host)) return undefined;

    const originUrl = new URL(`${protocol}//${host}`);
    if (originUrl.username || originUrl.password) return undefined;
    return originUrl.origin;
  } catch {
    return undefined;
  }
}

export async function POST(req: Request) {
  const expected = process.env.AGENTGATE_PROJECT_KEY;
  if (!expected) return error(503, "not configured");
  if (!keyMatches(req.headers.get("x-agentgate-key"), expected)) return error(401, "unauthorized");

  // Cheap early reject via header; re-checked on the actual bytes below.
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES)
    return error(413, "body too large");
  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) return error(413, "body too large");

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return error(400, "invalid body", { errors: ["body must be valid JSON"] });
  }
  const parsed = parseEvent(body, process.env.AGENTGATE_PROJECT || "default");
  if (!parsed.ok) return error(400, "invalid body", { errors: parsed.errors });

  try {
    const { data, error: dbError } = await serverDb()
      .from("events")
      .insert(parsed.row)
      .select("id")
      .single();
    if (dbError || !data) throw new Error(dbError?.message ?? "no row returned");

    if (shouldSendBlockAlert(parsed.row)) {
      try {
        const alert = await sendAlert(
          { ...parsed.row, id: data.id },
          { baseUrl: resolveRequestBaseUrl(req) },
        );
        if (!alert.ok) {
          if (alert.error === "Missing Slack environment variables") {
            console.warn(
              "[api/events] slack alert skipped: Slack environment variables not configured",
            );
          } else {
            console.error("[api/events] slack alert failed:", alert.error ?? "unknown error");
          }
        }
      } catch (alertErr) {
        console.error(
          "[api/events] slack alert failed:",
          alertErr instanceof Error ? alertErr.message : alertErr,
        );
      }
    }

    return NextResponse.json({ id: data.id }, { status: 201 });
  } catch (e) {
    console.error("[api/events] insert failed:", e instanceof Error ? e.message : e);
    return error(500, "failed to store event");
  }
}

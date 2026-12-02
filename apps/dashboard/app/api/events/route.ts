import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { parseEvent } from "@/lib/events";
import { serverDb } from "@/lib/supabase";

// API-1: the npm package posts every decision here.
// TODO(SLK-3): if decision === "block", post Slack alert.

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
    return NextResponse.json({ id: data.id }, { status: 201 });
  } catch (e) {
    console.error("[api/events] insert failed:", e instanceof Error ? e.message : e);
    return error(500, "failed to store event");
  }
}

import { after } from "next/server";
import { handleSlackAction } from "@/lib/slack-actions";

// SLK-2 / SLK-4: record the click, then refresh the card after acknowledging it.
export const runtime = "nodejs";

export async function POST(req: Request) {
  return handleSlackAction(req, { afterResponse: after });
}

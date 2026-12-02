import { handleSlackAction } from "@/lib/slack-actions";

// SLK-2: Slack calls this when Approve/Deny is clicked.
// TODO(SLK-4): update Slack message after recording the decision.
export const runtime = "nodejs";

export async function POST(req: Request) {
  return handleSlackAction(req);
}

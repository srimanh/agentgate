import { handleCreateApproval } from "@/lib/approvals";

// API-3: hook creates a pending approval, then polls GET /api/approvals/:id.
export const runtime = "nodejs";

export async function POST(req: Request) {
  return handleCreateApproval(req);
}

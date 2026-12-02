import { handleGetApproval } from "@/lib/approvals";

// API-3: hook polls this until approved / denied / expired.
export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleGetApproval(req, id);
}

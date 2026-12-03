import { handleGitHubPullRequest } from "@/lib/github-pull-request";

export const runtime = "nodejs";
export const maxDuration = 10;

export async function POST(req: Request) {
  return handleGitHubPullRequest(req);
}

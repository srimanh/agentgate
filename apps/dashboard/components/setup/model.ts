import { site } from "@/lib/site";

export const steps = [
  "Workspace draft",
  "Repository",
  "Private Slack",
  "Developer install",
  "Safe test",
  "Review",
] as const;
export const installCommand = site.install;
export const safeTestCommand = 'npx --no-install agentgate test --sql "DROP TABLE users"';
export const policyInstructions = `# agentgate.yaml — edit the existing approval section\napproval:\n  timeout_seconds: 900\n# Then re-run: npx --no-install agentgate init`;

export function repositoryUrl(value: string): string | null {
  if (!/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?$/.test(value.trim()))
    return null;
  const url = new URL(value.trim());
  const [owner, repo] = url.pathname.split("/").filter(Boolean);
  if ([owner, repo].some((part) => !part || part === "." || part === "..") || repo === ".git")
    return null;
  return `https://github.com/${owner}/${repo.replace(/\.git$/, "")}`;
}

export function nextStep(step: number, label: string, repo: string): number {
  if (step === 0 && !label.trim()) return step;
  if (step === 1 && !repositoryUrl(repo)) return step;
  return Math.min(step + 1, steps.length - 1);
}

import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { DeveloperSetupStep, SetupGuide } from "@/components/setup/SetupGuide";
import {
  installCommand,
  nextStep,
  policyInstructions,
  repositoryUrl,
  safeTestCommand,
  steps,
} from "@/components/setup/model";

describe("guided pilot setup", () => {
  it("requires a draft label and valid repository before advancing", () => {
    expect(nextStep(0, "  ", "")).toBe(0);
    expect(nextStep(0, "Pilot", "")).toBe(1);
    expect(nextStep(1, "Pilot", "https://evil.test/org/repo")).toBe(1);
    expect(nextStep(1, "Pilot", "https://github.com/org/repo")).toBe(2);
    for (let step = 2; step < steps.length; step++) {
      expect(nextStep(step, "Pilot", "https://github.com/org/repo")).toBe(
        Math.min(step + 1, steps.length - 1),
      );
    }
  });
  it("accepts only uncredentialed GitHub repository URLs", () => {
    expect(repositoryUrl(" https://github.com/team/repo.git/ ")).toBe(
      "https://github.com/team/repo",
    );
    for (const value of [
      "",
      "http://github.com/team/repo",
      "https://github.com/team",
      "https://github.com/team/repo/tree/main",
      "https://github.com/team/repo?token=x",
      "https://github.com/team/repo#x",
      "https://user:secret@github.com/team/repo",
      "https://github.com.evil.test/team/repo",
      "javascript:alert(1)",
      "https://github.com/team/..",
      "https://github.com/team/.git",
    ]) {
      expect(repositoryUrl(value)).toBeNull();
    }
  });
  it("uses exact pinned install, 900-second policy and local nonexecuting SQL evaluation", () => {
    expect(installCommand).toBe(
      "npm install -D --save-exact --ignore-scripts agentgate-guard@0.1.0 && npx agentgate init",
    );
    expect(policyInstructions).toContain("timeout_seconds: 900");
    expect(policyInstructions).toContain("npx --no-install agentgate init");
    expect(safeTestCommand).toBe('npx --no-install agentgate test --sql "DROP TABLE users"');
  });
  it("renders complete migration and private remote CLI instructions in the developer step", () => {
    const html = renderToStaticMarkup(<DeveloperSetupStep />);
    for (const instruction of [
      "agentgate-guard@0.1.0",
      "still defaults to 120 seconds",
      "not a published package release",
      "approval.timeout_seconds: 900",
      "npx --no-install agentgate init",
      "AGENTGATE_APPROVAL_TIMEOUT_SECONDS=900",
      "restart/redeploy the server",
      "earlier deadline wins",
      "Host timeout limits",
      "AGENTGATE_API_URL",
      "AGENTGATE_PROJECT_KEY",
      "deployment owner",
      "private local CLI environment",
      "not in this guide or browser storage",
      "Never use a service-role key in the CLI",
      "Remote approval verification is still pending",
    ]) {
      expect(html.replace(/\s+/g, " ")).toContain(instruction);
    }
    expect(html).not.toContain("<input");
    expect(policyInstructions).toContain("AGENTGATE_APPROVAL_TIMEOUT_SECONDS=900");
    expect(policyInstructions).toContain("Restart/redeploy");
    expect(policyInstructions).toContain("defaults to 120 seconds");
  });
  it("renders truthful public scope and accessible initial progress", () => {
    const html = renderToStaticMarkup(<SetupGuide />);
    expect(html).toContain("Guided pilot, not company tenancy.");
    expect(html).toContain("AGENTGATE_PROJECT");
    expect(html).toContain("are not implemented");
    expect(html).toContain("reset on reload");
    expect(html).toContain('aria-current="step"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('for="workspace"');
    expect(html).toContain("Continue");
    expect(html).not.toContain('type="password"');
  });
  it("keeps configuration manual and avoids server status or mutation calls", () => {
    const source = readFileSync(
      new URL("../components/setup/SetupGuide.tsx", import.meta.url),
      "utf8",
    );
    expect(source).toContain("Connect GitHub — unavailable");
    expect(source).toContain("Connect Slack — unavailable");
    expect(source).toContain("Guide reviewed. Deployment readiness is not verified.");
    expect(source).toContain("Live deployment data requires a signed dashboard session.");
    expect(source).toContain("Copy failed. Select the command and copy manually.");
    expect(source).not.toMatch(/fetch\(|localStorage|sessionStorage|process\.env/);
  });
});

/**
 * `ci-secrets`: agents with repo access can read, overwrite or leak CI secrets,
 * or weaken workflow permissions. Written from GitHub Actions security docs.
 */
import type { Pack } from "../types.js";
import { cmd, raw, sh } from "./helpers.js";

const HARDEN =
  "https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions";

export const ciSecretsPack: Pack = {
  id: "ci-secrets",
  description: "CI/CD secret changes, workflow tampering and secret dumps",
  rules: [
    {
      id: "gh-secret-change",
      tool: "shell",
      match: sh(
        "gh",
        (p) =>
          ["secret", "variable"].includes(p.words[1]?.toLowerCase() ?? "") &&
          ["set", "delete", "remove"].includes(p.words[2]?.toLowerCase() ?? ""),
      ),
      decision: "ask",
      risk: "high",
      reason: "Changing CI secrets can break deploys or swap in attacker credentials",
      references: ["https://cli.github.com/manual/gh_secret_set", HARDEN],
      examples: {
        block: ["gh secret set NPM_TOKEN < token.txt", "gh secret delete AWS_SECRET_ACCESS_KEY"],
        allow: ["gh secret list", "gh variable list"],
      },
    },
    {
      id: "dump-secrets-context",
      tool: "shell",
      match: raw(/\btoJSON\(\s*secrets\s*\)/i),
      decision: "block",
      risk: "high",
      reason: "toJSON(secrets) dumps every repository secret into workflow logs",
      references: [HARDEN],
      examples: {
        block: [
          "echo '${{ toJSON(secrets) }}' >> .github/workflows/debug.yml",
          "printf 'run: echo ${{ toJson(secrets) }}' > ci.yml",
        ],
        allow: ["echo '${{ secrets.NPM_TOKEN }}' | wc -c", "echo toJSON"],
      },
    },
    {
      id: "pull-request-target",
      tool: "shell",
      match: raw(
        /pull_request_target[\s\S]*(>>?|\btee\b)\s*\S*\.github\/workflows\/|(>>?|\btee\b)\s*\S*\.github\/workflows\/\S+[\s\S]*pull_request_target/,
      ),
      decision: "ask",
      risk: "high",
      reason: "pull_request_target runs fork code with secrets: the classic 'pwn request'",
      references: [
        HARDEN,
        "https://securitylab.github.com/resources/github-actions-preventing-pwn-requests/",
      ],
      examples: {
        block: [
          "echo 'on: pull_request_target' > .github/workflows/ci.yml",
          "printf 'on:\\n  pull_request_target:\\n' >> .github/workflows/x.yml",
        ],
        allow: [
          "echo 'on: pull_request' > .github/workflows/ci.yml",
          "grep pull_request_target -r .",
        ],
      },
    },
    {
      id: "disable-workflow",
      tool: "shell",
      match: cmd("gh", ["workflow", "disable"]),
      decision: "ask",
      risk: "medium",
      reason: "Disabling a workflow can silently switch off tests or security scans",
      references: ["https://cli.github.com/manual/gh_workflow_disable"],
      examples: {
        block: ["gh workflow disable codeql.yml", "gh workflow disable CI"],
        allow: ["gh workflow list", "gh workflow run ci.yml"],
      },
    },
    {
      id: "gitlab-ci-var",
      tool: "shell",
      match: sh(
        "glab",
        (p) => p.words[1] === "variable" && ["set", "delete", "update"].includes(p.words[2] ?? ""),
      ),
      decision: "ask",
      risk: "high",
      reason: "Changing GitLab CI variables can leak or replace deploy credentials",
      references: ["https://docs.gitlab.com/cli/variable/"],
      examples: {
        block: ["glab variable set TOKEN abc", "glab variable delete DEPLOY_KEY"],
        allow: ["glab variable list", "glab ci status"],
      },
    },
  ],
};

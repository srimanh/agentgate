#!/usr/bin/env node
/**
 * Bootstraps GitHub labels, milestones and issues from scripts/issues.json.
 * Idempotent: skips issues whose title already exists.
 *
 * Usage:  node scripts/create-issues.mjs [--dry-run]   create labels, milestones, issues
 *         node scripts/create-issues.mjs --assign      assign owners (after invites accepted)
 *         node scripts/create-issues.mjs --update      rewrite bodies of existing issues from issues.json
 * Needs:  gh CLI authenticated with access to REPO.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const REPO = process.env.REPO ?? "srimanh/agentgate";
const DRY = process.argv.includes("--dry-run");
const ASSIGN_ONLY = process.argv.includes("--assign");
const UPDATE = process.argv.includes("--update");
const issues = JSON.parse(readFileSync(new URL("./issues.json", import.meta.url), "utf8"));

const gh = (...args) =>
  DRY
    ? (console.log("gh", args.join(" ").slice(0, 140)), "")
    : execFileSync("gh", args, { encoding: "utf8" });

const LABELS = {
  P0: ["b60205", "Must have for the demo"],
  P1: ["fbca04", "Should have"],
  P2: ["c5def5", "Nice to have"],
  "area: engine": ["5319e7", "Rules engine"],
  "area: cli": ["0e8a16", "npm package CLI and hook"],
  "area: api": ["1d76db", "Server API"],
  "area: slack": ["4a154b", "Slack app"],
  "area: dashboard": ["0052cc", "Dashboard UI"],
  "area: demo": ["e99695", "Showcase demo"],
  "area: setup": ["bfdadc", "Infrastructure and setup"],
  "area: security": ["d93f0b", "Security-sensitive"],
  "type: story": ["ededed", "User story"],
  "type: bug": ["d73a4a", "Bug"],
  "size: S": ["c2e0c6", "Up to 2 hours"],
  "size: M": ["fef2c0", "Half a day"],
  "size: L": ["f9d0c4", "A full day"],
};
const MILESTONES = {
  1: [
    "Day 1 – Core rules in Claude Code",
    "2026-12-01",
    "DROP TABLE blocked inside a real Claude Code session",
  ],
  2: [
    "Day 2 – Approvals and live dashboard",
    "2026-12-02",
    "Risky action → Slack approve → runs; events live on dashboard",
  ],
  3: [
    "Day 3 – Demo ready (freeze 6 PM)",
    "2026-12-03",
    "Full demo runs end to end 3 times; backup video recorded",
  ],
};

const OWNER_NAMES = { srimanh: "Sriman", ABHISA888: "Abhinivesh", Harsheni10160: "Deva Harsheni" };
const PRIORITY = {
  P0: "P0 (required for showcase)",
  P1: "P1 (should have)",
  P2: "P2 (if time allows)",
};
const AREA_DOCS = {
  "area: engine": "packages/agentgate/src/engine",
  "area: cli": "packages/agentgate/src/cli",
  "area: api": "apps/dashboard/app/api",
  "area: slack": "apps/dashboard/app/api/slack",
  "area: dashboard": "apps/dashboard/app",
  "area: demo": "docs/product/PRD.md#5-user-journeys",
  "area: setup": "README.md#development",
};
const prdAnchor = () => `https://github.com/${REPO}/blob/main/docs/product/PRD.md#6-requirements`;

const body = (i) => {
  const priority = i.labels.find((l) => /^P\d$/.test(l));
  const area = i.labels.find((l) => l.startsWith("area: ") && l !== "area: security");
  const list = (xs, fmt) => xs.map(fmt).join("\n");
  return `### Summary

${i.story}

### Background

${i.why}

### Scope

${list(i.steps, (s, n) => `${n + 1}. ${s}`)}

### Acceptance criteria

${list(i.ac, (a) => `- [ ] ${a}`)}

### Test plan

${list(i.test, (t) => `- ${t}`)}

### Affected files

${i.files.length ? list(i.files, (f) => `- \`${f}\``) : "- None"}

### Dependencies

${i.deps.length ? list(i.deps, (d) => `- Blocked by \`${d}\``) : "- None. This issue can be started immediately."}

### Details

| | |
|---|---|
| Story ID | \`${i.id}\` |
| Owner | ${OWNER_NAMES[i.owner] ?? i.owner} (@${i.owner}) |
| Priority | ${PRIORITY[priority]} |
| Milestone | ${MILESTONES[i.ms][0]} |
| Area | \`${area?.replace("area: ", "") ?? "n/a"}\` |
| Estimate | ${i.labels.find((l) => l.startsWith("size: "))?.replace("size: ", "") ?? "n/a"} (S up to 2 h, M half day, L full day) |
| Requirement | [PRD, section 6](${prdAnchor()}) |
| Code | ${area && AREA_DOCS[area] ? `\`${AREA_DOCS[area]}\`` : "n/a"} |

### Definition of done

- [ ] All acceptance criteria are met
- [ ] Tests are added or updated and \`npm run ci\` passes
- [ ] Documentation is updated where behaviour changed
- [ ] Pull request references this issue with \`Closes #<number>\` and is approved by a code owner

### Getting started

New to the codebase? Read the [README](https://github.com/${REPO}/blob/main/README.md), the [architecture overview](https://github.com/${REPO}/blob/main/docs/engineering/architecture.md) and [CONTRIBUTING](https://github.com/${REPO}/blob/main/CONTRIBUTING.md). Ask questions as comments on this issue.`;
};

for (const [name, [color, description]] of Object.entries(LABELS))
  gh(
    "label",
    "create",
    name,
    "--repo",
    REPO,
    "--color",
    color,
    "--description",
    description,
    "--force",
  );

if (ASSIGN_ONLY) {
  const list = JSON.parse(
    gh(
      "issue",
      "list",
      "--repo",
      REPO,
      "--state",
      "all",
      "--limit",
      "500",
      "--json",
      "number,title,assignees",
    ),
  );
  for (const i of issues) {
    const found = list.find((x) => x.title.startsWith(`[${i.id}]`));
    if (!found || found.assignees.length) continue;
    try {
      gh("issue", "edit", String(found.number), "--repo", REPO, "--add-assignee", i.owner);
      console.log(`- assigned ${i.id} → ${i.owner}`);
    } catch {
      console.log(`- ${i.id}: ${i.owner} has not accepted the invite yet`);
    }
  }
  process.exit(0);
}

const existingMs = DRY
  ? []
  : JSON.parse(gh("api", `repos/${REPO}/milestones?state=all`)).map((m) => m.title);
for (const [title, due, description] of Object.values(MILESTONES))
  if (!existingMs.includes(title))
    gh(
      "api",
      `repos/${REPO}/milestones`,
      "-f",
      `title=${title}`,
      "-f",
      `due_on=${due}T18:00:00Z`,
      "-f",
      `description=${description}`,
    );

if (UPDATE) {
  const list = JSON.parse(
    gh(
      "issue",
      "list",
      "--repo",
      REPO,
      "--state",
      "all",
      "--limit",
      "500",
      "--json",
      "number,title",
    ),
  );
  for (const i of issues) {
    const found = list.find((x) => x.title.startsWith(`[${i.id}]`));
    if (!found) continue;
    gh(
      "issue",
      "edit",
      String(found.number),
      "--repo",
      REPO,
      "--title",
      `[${i.id}] ${i.title}`,
      "--body",
      body(i),
      "--add-label",
      ["type: story", ...i.labels].join(","),
      "--add-assignee",
      i.owner,
      "--milestone",
      MILESTONES[i.ms][0],
    );
    console.log(`- updated ${i.id} (#${found.number})`);
  }
  process.exit(0);
}

const existing = DRY
  ? []
  : JSON.parse(
      gh("issue", "list", "--repo", REPO, "--state", "all", "--limit", "500", "--json", "title"),
    ).map((i) => i.title);

for (const i of issues) {
  const title = `[${i.id}] ${i.title}`;
  if (existing.includes(title)) {
    console.log(`- skip ${i.id} (exists)`);
    continue;
  }
  gh(
    "issue",
    "create",
    "--repo",
    REPO,
    "--title",
    title,
    "--body",
    body(i),
    "--assignee",
    i.owner,
    "--milestone",
    MILESTONES[i.ms][0],
    "--label",
    ["type: story", ...i.labels].join(","),
  );
  console.log(`- ${i.id}`);
}

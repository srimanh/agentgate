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
  P0: "🔴 P0, must have for the demo",
  P1: "🟡 P1, should have",
  P2: "⚪ P2, only if time is left",
};

const body = (i) => {
  const priority = i.labels.find((l) => /^P\d$/.test(l));
  return [
    `> **Owner:** ${OWNER_NAMES[i.owner] ?? i.owner} · **Priority:** ${PRIORITY[priority]} · **Milestone:** ${MILESTONES[i.ms][0]}`,
    ``,
    `## 📖 User story`,
    i.story,
    ``,
    `## 🤔 Why this matters`,
    i.why,
    ``,
    `## 🛠️ How to build it`,
    ...i.steps.map((s, n) => `${n + 1}. ${s}`),
    ``,
    `## ✅ Acceptance criteria`,
    ...i.ac.map((a) => `- [ ] ${a}`),
    ``,
    `## 🧪 How to test`,
    ...i.test.map((t) => `- ${t}`),
    ``,
    `## 📁 Files`,
    ...(i.files.length ? i.files.map((f) => `- \`${f}\``) : ["- _n/a_"]),
    ``,
    `## 🔗 Depends on`,
    i.deps.length
      ? i.deps.map((d) => `\`${d}\``).join(", ")
      : "_Nothing, you can start right away._",
    ``,
    `## 🏁 Definition of done`,
    `- [ ] All acceptance criteria checked`,
    `- [ ] Tests added or updated, \`npm run ci\` is green`,
    `- [ ] PR says \`Closes #<this issue>\` and is approved by a code owner`,
    ``,
    `---`,
    `<sub>Story \`${i.id}\` · New here? Read [README](../blob/main/README.md) → [architecture](../blob/main/docs/architecture.md) → [user stories](../blob/main/docs/user-stories.md).</sub>`,
  ].join("\n");
};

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
      console.log(`✓ assigned ${i.id} → ${i.owner}`);
    } catch {
      console.log(`• ${i.id}: ${i.owner} has not accepted the invite yet`);
    }
  }
  process.exit(0);
}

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
    gh("issue", "edit", String(found.number), "--repo", REPO, "--body", body(i));
    console.log(`✓ updated ${i.id} (#${found.number})`);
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
    console.log(`• skip ${i.id} (exists)`);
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
  console.log(`✓ ${i.id}`);
}

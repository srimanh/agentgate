#!/usr/bin/env node
/**
 * Generates docs/project/TASKS.md from scripts/issues.json and live GitHub issue numbers.
 * Usage: node scripts/generate-tasks.mjs
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const REPO = process.env.REPO ?? "srimanh/agentgate";
const issues = JSON.parse(readFileSync(new URL("./issues.json", import.meta.url), "utf8"));
const live = JSON.parse(
  execFileSync(
    "gh",
    ["issue", "list", "--repo", REPO, "--state", "all", "--limit", "500", "--json", "number,title"],
    { encoding: "utf8" },
  ),
);
const num = (id) => live.find((x) => x.title.startsWith(`[${id}]`))?.number;
const link = (id) =>
  num(id) ? `[#${num(id)}](https://github.com/${REPO}/issues/${num(id)})` : "-";
const prio = (i) => i.labels.find((l) => /^P\d$/.test(l));
const size = (i) => i.labels.find((l) => l.startsWith("size: "))?.slice(6) ?? "";
const deps = (i) => (i.deps.length ? i.deps.join(", ") : "-");

const PEOPLE = [
  [
    "srimanh",
    "Sriman",
    "Rules engine, events API, realtime, dashboard UI. Reviews all pull requests.",
  ],
  [
    "ABHISA888",
    "Abhinivesh",
    "CLI, Claude Code hook, MCP proxy, approvals API, Supabase, demo database.",
  ],
  [
    "Harsheni10160",
    "Deva Harsheni",
    "Slack app, Vercel, demo scripts, slides and recorded backup.",
  ],
];
const DAYS = { 1: "Day 1, 1 Dec", 2: "Day 2, 2 Dec", 3: "Day 3, 3 Dec" };
const order = (a, b) => a.ms - b.ms || prio(a).localeCompare(prio(b));

const table = (rows) =>
  [
    "| # | Issue | Story | Title | Priority | Size | Day | Depends on |",
    "|---|---|---|---|---|---|---|---|",
    ...rows.map(
      (i, n) =>
        `| ${n + 1} | ${link(i.id)} | \`${i.id}\` | ${i.title} | ${prio(i)} | ${size(i)} | ${i.ms} | ${deps(i)} |`,
    ),
  ].join("\n");

const out = [];
out.push(`# Task tracker`);
out.push(``);
out.push(
  `Generated from \`scripts/issues.json\` by \`node scripts/generate-tasks.mjs\`. Do not edit by hand.`,
);
out.push(
  `Requirements: [PRD](../product/PRD.md). Board: [GitHub issues](https://github.com/${REPO}/issues).`,
);
out.push(``);
out.push(`## How to work through your list`);
out.push(``);
out.push(`1. Work top to bottom. Rows are ordered by day, then priority.`);
out.push(`2. Do not start an issue until everything in "Depends on" is merged.`);
out.push(`3. Finish all P0 issues before starting any P1.`);
out.push(
  `4. Branch: \`feat/<story-id>-short-name\`, for example \`feat/eng-2-tautological-where\`.`,
);
out.push(`5. Open a pull request with \`Closes #<issue>\`. Keep it to one issue.`);
out.push(``);
out.push(`## Summary`);
out.push(``);
out.push(`| Owner | Total | P0 | P1 | P2 |`);
out.push(`|---|---|---|---|---|`);
for (const [login, name] of PEOPLE) {
  const mine = issues.filter((i) => i.owner === login);
  const c = (p) => mine.filter((i) => prio(i) === p).length;
  out.push(`| ${name} (@${login}) | ${mine.length} | ${c("P0")} | ${c("P1")} | ${c("P2")} |`);
}
out.push(
  `| **Total** | **${issues.length}** | ${issues.filter((i) => prio(i) === "P0").length} | ${issues.filter((i) => prio(i) === "P1").length} | ${issues.filter((i) => prio(i) === "P2").length} |`,
);
out.push(``);

for (const [login, name, focus] of PEOPLE) {
  out.push(`## ${name} (@${login})`);
  out.push(``);
  out.push(focus);
  out.push(``);
  out.push(table(issues.filter((i) => i.owner === login).sort(order)));
  out.push(``);
}

out.push(`## By day`);
out.push(``);
for (const d of [1, 2, 3]) {
  out.push(`### ${DAYS[d]}`);
  out.push(``);
  out.push(`| Issue | Story | Title | Owner | Priority |`);
  out.push(`|---|---|---|---|---|`);
  for (const i of issues.filter((x) => x.ms === d).sort(order))
    out.push(
      `| ${link(i.id)} | \`${i.id}\` | ${i.title} | ${PEOPLE.find((p) => p[0] === i.owner)[1]} | ${prio(i)} |`,
    );
  out.push(``);
}

out.push(`## Dependency order`);
out.push(``);
out.push("```");
out.push("SETUP-1 -> SETUP-4 -> SETUP-3 -> SLK-1 -> SLK-2 -> SLK-4");
out.push("SETUP-2 -> API-1 -> API-2 -> DSH-1 -> DSH-2 -> DEMO-2");
out.push("SETUP-2 -> API-3 -> CLI-ASK");
out.push("SETUP-2 -> DEMO-1");
out.push("ENG-4 -> DEMO-3");
out.push("```");
out.push(``);

writeFileSync(new URL("../docs/project/TASKS.md", import.meta.url), out.join("\n") + "\n");
console.log("wrote docs/project/TASKS.md");

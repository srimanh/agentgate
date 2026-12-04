import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CASES, REPLIT_TIMELINE } from "@/lib/incidents";
import { site } from "@/lib/site";

const walk = (d: string): string[] =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const LANDING = ["app/page.tsx", "lib/site.ts", "lib/incidents.ts", ...walk("components/landing")];
const src = LANDING.map((f) => readFileSync(f, "utf8")).join("\n");

describe("landing v4: installation", () => {
  it("pins the published package while retaining the agentgate CLI", () => {
    expect(site.install).toBe(
      "npm install -D --save-exact --ignore-scripts agentgate-guard@0.1.0 && npx agentgate init",
    );
    expect(site.npm).toBe("https://www.npmjs.com/package/agentgate-guard");
    expect(readFileSync("components/landing/v2/Install.tsx", "utf8")).toContain("c: site.install");
    expect(readFileSync("components/landing/v4/Footer.tsx", "utf8")).toContain(
      '{ label: "npm", href: site.npm }',
    );
  });
});

describe("landing v4: open-source project voice", () => {
  it("shows no version strings", () => {
    expect(src).not.toMatch(/\bv\d+\.\d+(\.\d+)?\b/i);
    expect(site).not.toHaveProperty("version");
  });
  it("shows no team / personal identity", () => {
    for (const s of ["Kill Switch", "Kalvium", "SolveX", "Coimbatore", "Abhinivesh", "Harsheni"])
      expect(src).not.toContain(s);
    expect(src).not.toMatch(/\d+\.\d+° [NS]/);
    expect(site).not.toHaveProperty("members");
  });
});

describe("landing v4: photos", () => {
  const credits = readFileSync("public/img/CREDITS.md", "utf8");
  const names = [...REPLIT_TIMELINE.map((t) => t.shot), ...CASES.map((c) => c.img)];
  it.each(names)("%s exists in webp + avif and is credited", (n) => {
    expect(statSync(`public/img/${n}.webp`).size).toBeGreaterThan(0);
    expect(statSync(`public/img/${n}.avif`).size).toBeGreaterThan(0);
    expect(credits).toContain(`\`${n}.*\``);
  });
  it("captions say the photos are illustrative", () => {
    expect(src).toContain("Illustrative photo · not from the incident");
  });
});

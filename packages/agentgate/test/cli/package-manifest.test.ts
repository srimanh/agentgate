import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DIRECT_HOOK_COMMAND, MONOREPO_HOOK_COMMAND } from "../../src/cli/init.js";

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, "../..");
const repoRoot = resolve(pkgRoot, "../..");

describe("REL-1 npm package manifest", () => {
  it("exposes the agentgate bin under the @srimanh/agentgate package with required files", () => {
    const pkg = JSON.parse(readFileSync(join(pkgRoot, "package.json"), "utf8")) as {
      name: string;
      bin: Record<string, string>;
      files: string[];
      publishConfig?: { access?: string };
      engines?: { node?: string };
    };

    expect(pkg.name).toBe("@srimanh/agentgate");
    expect(pkg.bin).toEqual({ agentgate: "dist/cli/index.js" });
    expect(pkg.publishConfig?.access).toBe("public");
    expect(pkg.engines?.node).toBe(">=20");
    expect(pkg.files).toEqual(
      expect.arrayContaining(["dist", "templates", "README.md", "LICENSE"]),
    );

    expect(existsSync(join(pkgRoot, "templates", "agentgate.yaml"))).toBe(true);
    expect(existsSync(join(pkgRoot, "README.md"))).toBe(true);
    expect(existsSync(join(pkgRoot, "LICENSE"))).toBe(true);

    expect(DIRECT_HOOK_COMMAND).toBe(`node node_modules/${pkg.name}/${pkg.bin.agentgate} hook`);
    expect(MONOREPO_HOOK_COMMAND).toBe(`node packages/agentgate/${pkg.bin.agentgate} hook`);
  });

  it("wires workspace dependents to @srimanh/agentgate", () => {
    const dashboardPkg = JSON.parse(
      readFileSync(join(repoRoot, "apps", "dashboard", "package.json"), "utf8"),
    ) as { dependencies?: Record<string, string> };

    expect(dashboardPkg.dependencies?.["@srimanh/agentgate"]).toBe("*");
    expect(dashboardPkg.dependencies?.agentgate).toBeUndefined();
    expect(dashboardPkg.dependencies?.["agentgate-guard"]).toBeUndefined();
  });
});

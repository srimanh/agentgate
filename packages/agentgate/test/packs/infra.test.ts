import { describe, it, expect } from "vitest";
import {
  PACKS,
  PACK_PRESETS,
  DEFAULT_PACKS,
  enabledPacks,
  evaluatePacks,
  resolvePackIds,
} from "../../src/packs/index.js";
import { decide } from "../../src/engine/index.js";
import { validatePolicy } from "../../src/policy.js";
import type { Policy } from "../../src/types.js";
import { action, policy } from "../helpers.js";

const INFRA = [
  "filesystem",
  "git",
  "postgres-mysql",
  "mongodb-redis",
  "kubernetes",
  "docker",
  "terraform-pulumi",
  "aws",
  "gcp-azure",
];
const withPacks = (packs: unknown): Policy => ({ ...structuredClone(policy), packs }) as Policy;

describe("PACK-1 infrastructure packs", () => {
  it("ships core plus the 9 infra packs", () =>
    expect(PACKS.map((p) => p.id)).toEqual(["core", ...INFRA]));
  it.each(INFRA)("%s has >=4 rules, each with >=2 block and >=2 allow examples", (id) => {
    const pack = PACKS.find((p) => p.id === id)!;
    expect(pack.rules.length).toBeGreaterThanOrEqual(4);
    for (const r of pack.rules) {
      expect(r.examples.block.length, r.id).toBeGreaterThanOrEqual(2);
      expect(r.examples.allow.length, r.id).toBeGreaterThanOrEqual(2);
      expect(r.references?.length, r.id).toBeGreaterThan(0);
    }
  });
  it("keeps DEFAULT_PACKS as core only", () => expect(DEFAULT_PACKS).toEqual(["core"]));
  it("recommended preset expands to all 10 packs", () => {
    expect(PACK_PRESETS.recommended).toEqual(["core", ...INFRA]);
    expect(resolvePackIds(["recommended"])).toEqual(["core", ...INFRA]);
    expect(resolvePackIds(["git", "recommended", "core"])).toEqual([
      "git",
      "core",
      ...INFRA.filter((i) => i !== "git"),
    ]);
    expect(enabledPacks(withPacks(["recommended"]))).toHaveLength(10);
  });
  it("policy accepts the recommended preset", () =>
    expect(() => validatePolicy(withPacks(["recommended"]))).not.toThrow());
});

describe("Real incident commands (recommended preset)", () => {
  const rec = withPacks(["recommended"]);
  it.each([
    ["kubectl delete ns production", "block"],
    ["kubectl --context prod delete namespace payments", "block"],
    ["aws s3 rm s3://prod-backups --recursive", "block"],
    ["docker system prune -a -f", "block"],
    ["find . -delete", "block"],
    ["pulumi destroy --yes", "block"],
    ["redis-cli FLUSHALL", "block"],
    ["gcloud projects delete my-prod", "block"],
    ["az group delete -n prod-rg --yes", "block"],
    ["dropdb production", "block"],
    ["git clean -fdx", "block"],
    ["dd if=/dev/zero of=/dev/sda bs=1M", "block"],
    ["kubectl drain node-1 --ignore-daemonsets", "ask"],
    ["helm uninstall api", "ask"],
  ])("%s -> %s", (cmd, want) =>
    expect(decide(action("shell", cmd), rec, new Map()).decision).toBe(want),
  );
  it.each([
    "kubectl get ns",
    "terraform plan",
    "aws s3 ls",
    "docker ps",
    "gcloud projects list",
    "git status",
    "redis-cli GET key",
    "helm list",
  ])("allows %s", (cmd) =>
    expect(decide(action("shell", cmd), rec, new Map()).decision).toBe("allow"),
  );
  it("infra packs are off by default", () =>
    expect(evaluatePacks(action("shell", "kubectl delete ns x"), DEFAULT_PACKS)).toBeNull());
});

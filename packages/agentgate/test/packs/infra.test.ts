import { describe, it, expect } from "vitest";
import {
  PACKS,
  PACK_PRESETS,
  DEFAULT_PACKS,
  enabledPacks,
  evaluatePacks,
  resolvePackIds,
} from "../../src/packs/index.js";
import { AI_PACKS } from "../../src/packs/ai/index.js";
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
  "system",
];
const withPacks = (packs: unknown): Policy => ({ ...structuredClone(policy), packs }) as Policy;

const AI = AI_PACKS.map((p) => p.id);

describe("PACK-1 infrastructure packs", () => {
  it("ships core, the 10 infra packs, then the AI-era packs", () =>
    expect(PACKS.map((p) => p.id)).toEqual(["core", ...INFRA, ...AI]));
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
  it("recommended preset expands to every shipped pack", () => {
    expect(PACK_PRESETS.recommended).toEqual(["core", ...INFRA, ...AI]);
    expect(resolvePackIds(["recommended"])).toEqual(["core", ...INFRA, ...AI]);
    expect(resolvePackIds(["git", "recommended", "core"])).toEqual([
      "git",
      "core",
      ...INFRA.filter((i) => i !== "git"),
      ...AI,
    ]);
    expect(enabledPacks(withPacks(["recommended"]))).toHaveLength(1 + INFRA.length + AI.length);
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

/** PR #99 review: every bypass and suggestion as a regression test. */
describe("Review bypasses (recommended preset)", () => {
  const rec = withPacks(["recommended"]);
  const d = (cmd: string): string => decide(action("shell", cmd), rec, new Map()).decision;
  it.each([
    "pulumi -C dir destroy -y",
    "pulumi --cwd dir destroy -y",
    "pulumi --stack prod destroy -y",
    "pulumi -s prod destroy",
    "pulumi --color never --logflow destroy",
    "terraform apply -destroy=true",
    "terragrunt run-all destroy",
    "terragrunt destroy-all",
    "terragrunt run --all destroy",
    "terragrunt run --all -- destroy",
    "docker-compose -f x.yml down -v",
    "docker-compose --project-name p --profile a down --volumes",
    "docker compose -f x.yml --env-file e down -v",
    "docker -l debug system prune -af",
    "docker --tlsverify --tlscacert c system prune -af",
    "docker -D --tlscert c --tlskey k system prune -af",
    "kubectl -v 9 delete ns prod",
    "kubectl --v=9 delete ns prod",
    "kubectl --request-timeout 5s delete ns prod",
    "kubectl --as admin --as-group g --token t delete ns prod",
    "kubectl --insecure-skip-tls-verify --certificate-authority ca delete ns prod",
    "kubectl --cache-dir d --tls-server-name s delete ns prod",
    "gcloud beta projects delete p",
    "gcloud alpha sql instances delete db",
    "gcloud --impersonate-service-account x projects delete p",
    "gcloud --billing-project b projects delete p",
    "gcloud --quiet --verbosity debug --format json beta projects delete p",
    "kubectl delete pod,ns prod",
    "kubectl delete ns,pod prod",
    "kubectl delete namespaces.v1 prod",
    "kubectl delete namespace.v1 prod",
    "kubectl delete ns/prod",
    "kubectl delete pod/x,ns/prod",
    "kubectl delete persistentvolumeclaims.v1 data",
    "aws --cli-binary-format raw-in-base64-out s3 rm s3://b --recursive",
    "aws --cli-read-timeout 5 --ca-bundle c --color off s3 rm s3://b --recursive",
    "mongosh -e 'db.dropDatabase()'",
    "mongosh --eval 'db.runCommand({dropDatabase: 1})'",
    `mongosh --eval 'db["dropDatabase"]()'`,
    `mongosh --eval 'db["users"]["drop"]()'`,
    "echo FLUSHALL | redis-cli",
    "echo 'db.dropDatabase()' | mongosh",
    "echo 'DROP DATABASE prod' | psql",
    "echo 'drop table users' | mysql",
    "oc delete project prod",
    "rm -r --no-preserve-root /",
    ":(){ :|:& };:",
  ])("blocks %s", (cmd) => expect(d(cmd)).toBe("block"));
  it.each([
    "kubectl delete -f ns.yaml",
    "kubectl delete -k overlays/prod",
    "iptables -F",
    "ufw disable",
    "systemctl stop sshd",
    "shutdown -h now",
    "reboot",
  ])("asks %s", (cmd) => expect(d(cmd)).toBe("ask"));
  it.each([
    "redis-cli GET flushall",
    "redis-cli -h x SET flushdb 1",
    "pulumi -s prod preview",
    "terragrunt run-all plan",
    "docker-compose -f x.yml up -d",
    "kubectl -v 9 get ns",
    "kubectl delete pod,svc api",
    "gcloud beta projects list",
    "aws --cli-binary-format raw-in-base64-out s3 ls",
    "mongosh -e 'db.stats()'",
    "echo hi | redis-cli GET k",
    "echo 'select 1' | psql",
    "systemctl status sshd",
    "terraform apply -destroy=false",
  ])("allows %s", (cmd) => expect(d(cmd)).toBe("allow"));
});

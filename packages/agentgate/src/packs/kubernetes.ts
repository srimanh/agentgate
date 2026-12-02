/**
 * `kubernetes` pack: kubectl and helm operations that delete or evict workloads.
 * Written from kubernetes.io and helm.sh reference docs.
 */
import { cmd, flag, type Parsed } from "./match.js";
import type { Pack } from "./types.js";

/** Namespace kinds; `project` is OpenShift's namespace wrapper (`oc delete project`). */
const NS = new Set(["ns", "namespace", "namespaces", "project", "projects"]);
const CLUSTER_SCOPED =
  /^(pv|persistentvolumes?|crds?|customresourcedefinitions?|nodes?|pvc|persistentvolumeclaims?)$/;

/** `kubectl delete` options whose value is the next word (so it is not the resource). */
const DELETE_VALUE_OPTS = new Set([
  "-f",
  "--filename",
  "-k",
  "--kustomize",
  "-l",
  "--selector",
  "--field-selector",
  "-o",
  "--output",
  "--grace-period",
  "--timeout",
  "--cascade",
  "--wait",
]);

/** Manifest-driven delete: what gets deleted is in a file we cannot see. */
const fromManifest = (p: Parsed): boolean =>
  p.words.some((w) => /^(-f|--filename|-k|--kustomize)(=|$)/.test(w) || /^-[fk].+/.test(w));

/**
 * Resource kinds named by a `kubectl delete` line, normalised the way the API
 * server reads them: comma lists split (`pod,ns`), `/name` and `.version.group`
 * suffixes dropped (`ns/prod`, `namespaces.v1`), lower-cased.
 */
export function deleteKinds(p: Parsed): string[] {
  const at = p.words.indexOf(p.sub ?? "", 1);
  for (let i = at + 1; at > 0 && i < p.words.length; i++) {
    const w = p.words[i];
    if (w === "--") return [];
    if (w.startsWith("-")) {
      if (DELETE_VALUE_OPTS.has(w)) i++;
      continue;
    }
    return w
      .toLowerCase()
      .split(",")
      .map((r) => r.split("/")[0].split(".")[0]);
  }
  return [];
}
const deletes = (p: Parsed, kind: (k: string) => boolean): boolean =>
  p.sub === "delete" && !isDryRun(p) && deleteKinds(p).some(kind);
const kubectl = (pred: Parameters<typeof cmd>[1]) => cmd(["kubectl", "oc"], pred);
const isDryRun = (p: { flags: string[]; words: string[] }): boolean =>
  p.words.some((w) => /^--dry-run(=(client|server))?$/.test(w));

export const kubernetesPack: Pack = {
  id: "kubernetes",
  description: "Namespace/cluster-wide deletes, drains and helm uninstalls",
  rules: [
    {
      id: "delete-namespace",
      tool: "shell",
      match: kubectl((p) => deletes(p, (k) => NS.has(k))),
      decision: "block",
      risk: "high",
      reason: "Deleting a namespace deletes every resource inside it",
      references: ["https://kubernetes.io/docs/reference/kubectl/generated/kubectl_delete/"],
      examples: {
        block: [
          "kubectl delete ns production",
          "kubectl --context prod delete namespace payments",
          "kubectl delete pod,ns prod",
          "kubectl delete namespaces.v1 prod",
          "oc delete project prod",
        ],
        allow: ["kubectl get ns", "kubectl delete ns x --dry-run=client"],
      },
    },
    {
      id: "delete-all",
      tool: "shell",
      match: kubectl(
        (p) =>
          p.sub === "delete" &&
          (flag(p, "--all", "--all-namespaces") ||
            p.flags.includes("-A") ||
            p.args.includes("all")) &&
          !isDryRun(p),
      ),
      decision: "block",
      risk: "high",
      reason: "Bulk delete across a namespace or cluster",
      references: ["https://kubernetes.io/docs/reference/kubectl/generated/kubectl_delete/"],
      examples: {
        block: ["kubectl delete pods --all", "kubectl -n prod delete all --all"],
        allow: ["kubectl get pods --all-namespaces", "kubectl delete pod api-123"],
      },
    },
    {
      id: "delete-cluster-scoped",
      tool: "shell",
      match: kubectl((p) => deletes(p, (k) => CLUSTER_SCOPED.test(k))),
      decision: "block",
      risk: "high",
      reason: "Deleting volumes, CRDs or nodes can destroy data or every custom resource",
      references: ["https://kubernetes.io/docs/concepts/storage/persistent-volumes/"],
      examples: {
        block: [
          "kubectl delete pvc data-postgres-0",
          "kubectl delete crd certificates.cert-manager.io",
        ],
        allow: ["kubectl get pvc", "kubectl describe crd certificates.cert-manager.io"],
      },
    },
    {
      id: "delete-from-manifest",
      tool: "shell",
      match: kubectl((p) => p.sub === "delete" && fromManifest(p) && !isDryRun(p)),
      decision: "ask",
      risk: "medium",
      reason: "Deletes whatever the manifest lists; its contents are not visible here",
      saferAlternative: "Run with --dry-run=client first and review the list",
      references: ["https://kubernetes.io/docs/reference/kubectl/generated/kubectl_delete/"],
      examples: {
        block: ["kubectl delete -f ns.yaml", "kubectl delete -k overlays/prod"],
        allow: ["kubectl apply -f ns.yaml", "kubectl delete -f ns.yaml --dry-run=client"],
      },
    },
    {
      id: "drain-cordon",
      tool: "shell",
      match: kubectl((p) => ["drain", "cordon", "taint"].includes(p.sub ?? "") && !isDryRun(p)),
      decision: "ask",
      risk: "medium",
      reason: "Evicts or stops scheduling workloads on a node",
      references: ["https://kubernetes.io/docs/reference/kubectl/generated/kubectl_drain/"],
      examples: {
        block: ["kubectl drain node-1 --ignore-daemonsets", "kubectl cordon node-2"],
        allow: ["kubectl get nodes", "kubectl uncordon node-2"],
      },
    },
    {
      id: "scale-to-zero",
      tool: "shell",
      match: kubectl(
        (p) =>
          p.sub === "scale" &&
          p.words.some(
            (w, i) => w === "--replicas=0" || (w === "--replicas" && p.words[i + 1] === "0"),
          ),
      ),
      decision: "ask",
      risk: "medium",
      reason: "Scaling to zero replicas takes the workload offline",
      references: ["https://kubernetes.io/docs/reference/kubectl/generated/kubectl_scale/"],
      examples: {
        block: ["kubectl scale deploy/api --replicas=0", "kubectl scale --replicas 0 sts/db"],
        allow: ["kubectl scale deploy/api --replicas=3", "kubectl get deploy"],
      },
    },
    {
      id: "helm-uninstall",
      tool: "shell",
      match: cmd(
        ["helm"],
        (p) => ["uninstall", "delete", "del", "un"].includes(p.sub ?? "") && !flag(p, "--dry-run"),
      ),
      decision: "ask",
      risk: "medium",
      reason: "helm uninstall removes every resource of the release",
      references: ["https://helm.sh/docs/helm/helm_uninstall/"],
      examples: {
        block: ["helm uninstall api", "helm -n prod delete payments"],
        allow: ["helm list", "helm uninstall api --dry-run"],
      },
    },
  ],
};

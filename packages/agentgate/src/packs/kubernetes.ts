/**
 * `kubernetes` pack: kubectl and helm operations that delete or evict workloads.
 * Written from kubernetes.io and helm.sh reference docs.
 */
import { cmd, flag, op } from "./match.js";
import type { Pack } from "./types.js";

const NS = new Set(["ns", "namespace", "namespaces"]);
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
      match: kubectl(
        (p) =>
          p.sub === "delete" &&
          (NS.has(op(p)) || /^(ns|namespaces?)\//.test(op(p))) &&
          !isDryRun(p),
      ),
      decision: "block",
      risk: "high",
      reason: "Deleting a namespace deletes every resource inside it",
      references: ["https://kubernetes.io/docs/reference/kubectl/generated/kubectl_delete/"],
      examples: {
        block: ["kubectl delete ns production", "kubectl --context prod delete namespace payments"],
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
      match: kubectl(
        (p) =>
          p.sub === "delete" &&
          /^(pv|persistentvolumes?|crd|crds|customresourcedefinitions?|nodes?|pvc|persistentvolumeclaims?)(\/|$)/.test(
            op(p),
          ) &&
          !isDryRun(p),
      ),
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

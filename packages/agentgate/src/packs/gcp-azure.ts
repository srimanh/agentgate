/**
 * `gcp-azure` pack: gcloud, gsutil and az commands that delete projects, data or infra.
 * Written from cloud.google.com and learn.microsoft.com CLI references.
 */
import { cmd } from "./match.js";
import type { Pack } from "./types.js";

/** gcloud/az words after the program, minus flags: `["projects","delete","x"]`. */
const path = (p: { sub?: string; args: string[] }): string[] => [p.sub ?? "", ...p.args];
const isDelete = (w: string): boolean => w === "delete" || w === "rm";

export const gcpAzurePack: Pack = {
  id: "gcp-azure",
  description: "GCP project/data deletes and Azure resource-group deletes",
  rules: [
    {
      id: "gcloud-project-delete",
      tool: "shell",
      match: cmd(["gcloud"], (p) => p.sub === "projects" && p.args[0] === "delete"),
      decision: "block",
      risk: "high",
      reason: "Deleting a GCP project shuts down every resource in it",
      references: ["https://cloud.google.com/sdk/gcloud/reference/projects/delete"],
      examples: {
        block: ["gcloud projects delete my-prod", "gcloud --quiet projects delete p1"],
        allow: ["gcloud projects list", "gcloud projects describe my-prod"],
      },
    },
    {
      id: "gcloud-data-delete",
      tool: "shell",
      match: cmd(["gcloud"], (p) => {
        const w = path(p);
        const del = w.findIndex(isDelete);
        return (
          del > 0 &&
          [
            "sql",
            "container",
            "storage",
            "compute",
            "spanner",
            "bigtable",
            "firestore",
            "redis",
          ].includes(w[0])
        );
      }),
      decision: "block",
      risk: "high",
      reason: "Deletes a GCP database, cluster, bucket or VM",
      references: [
        "https://cloud.google.com/sdk/gcloud/reference/sql/instances/delete",
        "https://cloud.google.com/sdk/gcloud/reference/storage/rm",
      ],
      examples: {
        block: ["gcloud sql instances delete prod-db", "gcloud storage rm -r gs://bucket"],
        allow: ["gcloud sql instances list", "gcloud compute instances describe vm-1"],
      },
    },
    {
      id: "gsutil-rm",
      tool: "shell",
      match: cmd(
        ["gsutil"],
        (p) => ["rm", "rb"].includes(p.sub ?? "") || (p.sub === "rsync" && p.flags.includes("-d")),
      ),
      decision: "block",
      risk: "high",
      reason: "gsutil rm/rb deletes objects or buckets",
      references: ["https://cloud.google.com/storage/docs/gsutil/commands/rm"],
      examples: {
        block: ["gsutil rm -r gs://bucket", "gsutil -m rm gs://b/**"],
        allow: ["gsutil ls gs://bucket", "gsutil cp a gs://b/"],
      },
    },
    {
      id: "az-group-delete",
      tool: "shell",
      match: cmd(["az"], (p) => p.sub === "group" && p.args[0] === "delete"),
      decision: "block",
      risk: "high",
      reason: "Deleting a resource group deletes every resource in it",
      references: ["https://learn.microsoft.com/en-us/cli/azure/group#az-group-delete"],
      examples: {
        block: ["az group delete -n prod-rg --yes", "az group delete --name rg"],
        allow: ["az group list", "az group show -n prod-rg"],
      },
    },
    {
      id: "az-resource-delete",
      tool: "shell",
      match: cmd(["az"], (p) => p.sub !== "group" && path(p).slice(1).includes("delete")),
      decision: "ask",
      risk: "high",
      reason: "Deletes an Azure resource",
      references: ["https://learn.microsoft.com/en-us/cli/azure/reference-index"],
      examples: {
        block: ["az vm delete -g rg -n vm1 --yes", "az storage account delete -n acct"],
        allow: ["az vm list", "az storage account show -n acct"],
      },
    },
  ],
};

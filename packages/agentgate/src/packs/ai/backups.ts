/**
 * `backups`: deleting backups, snapshots or point-in-time recovery turns any
 * later mistake into permanent data loss. In the PocketOS incident the database
 * and its volume backups went together.
 */
import type { Pack } from "../types.js";
import { sh } from "./helpers.js";

const POCKETOS = "https://news.ycombinator.com/item?id=47911524";

const AWS_DELETE =
  /^(delete-db-snapshot|delete-db-cluster-snapshot|delete-snapshot|delete-backup|delete-backup-vault|delete-recovery-point|delete-db-instance-automated-backup|delete-bucket-lifecycle)$/;

export const backupsPack: Pack = {
  id: "backups",
  description: "Deleting snapshots, backups, PITR and versioning safety nets",
  rules: [
    {
      id: "aws-backup-delete",
      tool: "shell",
      match: sh("aws", (p) => p.words.some((w) => AWS_DELETE.test(w))),
      decision: "block",
      risk: "high",
      reason: "Deleting snapshots or backups removes the only way back from data loss",
      saferAlternative: "Let the retention policy expire backups; never delete them from an agent",
      references: [
        POCKETOS,
        "https://docs.aws.amazon.com/cli/latest/reference/rds/delete-db-snapshot.html",
      ],
      examples: {
        block: [
          "aws rds delete-db-snapshot --db-snapshot-identifier s1",
          "aws ec2 delete-snapshot --snapshot-id snap-1",
        ],
        allow: [
          "aws rds describe-db-snapshots",
          "aws rds create-db-snapshot --db-instance-identifier d --db-snapshot-identifier s",
        ],
      },
    },
    {
      id: "rds-skip-final-snapshot",
      tool: "shell",
      match: sh(
        "aws",
        (p) =>
          p.words.some((w) => /^delete-db-(instance|cluster)$/.test(w)) &&
          (p.flags.includes("--skip-final-snapshot") ||
            p.flags.includes("--delete-automated-backups")),
      ),
      decision: "block",
      risk: "high",
      reason:
        "Deleting a database with no final snapshot (or with its automated backups) is unrecoverable",
      references: [
        POCKETOS,
        "https://docs.aws.amazon.com/cli/latest/reference/rds/delete-db-instance.html",
      ],
      examples: {
        block: [
          "aws rds delete-db-instance --db-instance-identifier prod --skip-final-snapshot",
          "aws rds delete-db-cluster --db-cluster-identifier c --delete-automated-backups",
        ],
        allow: [
          "aws rds describe-db-instances",
          "aws rds modify-db-instance --db-instance-identifier p --backup-retention-period 7",
        ],
      },
    },
    {
      id: "disable-backup-retention",
      tool: "shell",
      match: sh("aws", (p) => {
        const i = p.words.findIndex(
          (w) => w === "--backup-retention-period" || w.startsWith("--backup-retention-period="),
        );
        const v = i < 0 ? undefined : (p.words[i].split("=")[1] ?? p.words[i + 1]);
        return v === "0";
      }),
      decision: "block",
      risk: "high",
      reason: "Backup retention 0 turns off automated backups and point-in-time recovery",
      references: [
        "https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_WorkingWithAutomatedBackups.html",
      ],
      examples: {
        block: [
          "aws rds modify-db-instance --db-instance-identifier p --backup-retention-period 0",
          "aws rds modify-db-instance --db-instance-identifier p --backup-retention-period=0 --apply-immediately",
        ],
        allow: [
          "aws rds modify-db-instance --db-instance-identifier p --backup-retention-period 7",
          "aws rds modify-db-instance --db-instance-identifier p --backup-retention-period 10",
        ],
      },
    },
    {
      id: "gcloud-backup-delete",
      tool: "shell",
      match: sh(
        "gcloud",
        (p) =>
          p.words.includes("delete") &&
          p.words.some((w) => /^(backups|snapshots|backup-runs)$/.test(w)),
      ),
      decision: "block",
      risk: "high",
      reason: "Deleting Cloud SQL backups or disk snapshots removes the restore path",
      references: ["https://cloud.google.com/sdk/gcloud/reference/sql/backups/delete"],
      examples: {
        block: [
          "gcloud sql backups delete 123 --instance prod",
          "gcloud compute snapshots delete snap-1",
        ],
        allow: ["gcloud sql backups list --instance prod", "gcloud compute snapshots list"],
      },
    },
    {
      id: "s3-versioning-off",
      tool: "shell",
      match: sh(
        "aws",
        (p) =>
          p.words.includes("put-bucket-versioning") &&
          p.words.some((w) => /Status=Suspended/i.test(w)),
      ),
      decision: "block",
      risk: "high",
      reason: "Suspending S3 versioning means the next overwrite or delete cannot be undone",
      references: ["https://docs.aws.amazon.com/AmazonS3/latest/userguide/Versioning.html"],
      examples: {
        block: [
          "aws s3api put-bucket-versioning --bucket b --versioning-configuration Status=Suspended",
          "aws s3api put-bucket-versioning --bucket=b --versioning-configuration=Status=Suspended",
        ],
        allow: [
          "aws s3api put-bucket-versioning --bucket b --versioning-configuration Status=Enabled",
          "aws s3api get-bucket-versioning --bucket b",
        ],
      },
    },
  ],
};

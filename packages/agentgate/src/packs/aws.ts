/**
 * `aws` pack: AWS CLI calls that delete data or infrastructure.
 * Written from the AWS CLI command reference.
 */
import { cmd, flag, op } from "./match.js";
import type { Pack } from "./types.js";

/** `aws <service> <operation>`. */
const aws = (
  service: string,
  ops: (o: string) => boolean,
  extra: Parameters<typeof cmd>[1] = () => true,
) =>
  cmd(
    ["aws"],
    (p) => p.sub === service && ops(op(p)) && !flag(p, "--dryrun", "--dry-run") && extra(p),
  );

const REF = "https://awscli.amazonaws.com/v2/documentation/api/latest/reference/";

export const awsPack: Pack = {
  id: "aws",
  description: "S3 bulk deletes, EC2/RDS terminations, IAM and CloudFormation deletes",
  rules: [
    {
      id: "s3-recursive-delete",
      tool: "shell",
      match: aws(
        "s3",
        (o) => o === "rm" || o === "rb",
        (p) => flag(p, "--recursive", "--force"),
      ),
      decision: "block",
      risk: "high",
      reason: "Recursive S3 delete removes every object under the prefix",
      references: [`${REF}s3/rm.html`, `${REF}s3/rb.html`],
      examples: {
        block: [
          "aws s3 rm s3://prod-backups --recursive",
          "aws --profile prod s3 rb s3://logs --force",
        ],
        allow: ["aws s3 ls s3://prod-backups", "aws s3 rm s3://b/x --recursive --dryrun"],
      },
    },
    {
      id: "s3-sync-delete",
      tool: "shell",
      match: aws(
        "s3",
        (o) => o === "sync",
        (p) => flag(p, "--delete"),
      ),
      decision: "ask",
      risk: "high",
      reason: "s3 sync --delete removes destination objects missing from the source",
      references: [`${REF}s3/sync.html`],
      examples: {
        block: [
          "aws s3 sync ./dist s3://site --delete",
          "aws s3 sync s3://a s3://b --delete --exact-timestamps",
        ],
        allow: ["aws s3 sync ./dist s3://site", "aws s3 sync ./dist s3://site --delete --dryrun"],
      },
    },
    {
      id: "s3api-delete",
      tool: "shell",
      match: aws("s3api", (o) => /^delete-(bucket|objects)$/.test(o)),
      decision: "block",
      risk: "high",
      reason: "Deletes a bucket or a batch of objects",
      references: [`${REF}s3api/delete-objects.html`],
      examples: {
        block: [
          "aws s3api delete-bucket --bucket logs",
          "aws s3api delete-objects --bucket b --delete file://x.json",
        ],
        allow: ["aws s3api list-buckets", "aws s3api get-object --bucket b --key k out"],
      },
    },
    {
      id: "terminate-or-delete-db",
      tool: "shell",
      match: cmd(
        ["aws"],
        (p) =>
          !flag(p, "--dry-run") &&
          ((p.sub === "ec2" && op(p) === "terminate-instances") ||
            (p.sub === "rds" && /^delete-db-(instance|cluster)$/.test(op(p))) ||
            (p.sub === "dynamodb" && op(p) === "delete-table")),
      ),
      decision: "block",
      risk: "high",
      reason: "Terminates instances or deletes a database",
      references: [`${REF}ec2/terminate-instances.html`, `${REF}rds/delete-db-instance.html`],
      examples: {
        block: [
          "aws ec2 terminate-instances --instance-ids i-123",
          "aws rds delete-db-instance --db-instance-identifier prod --skip-final-snapshot",
        ],
        allow: [
          "aws ec2 describe-instances",
          "aws ec2 terminate-instances --instance-ids i-1 --dry-run",
        ],
      },
    },
    {
      id: "cloudformation-delete",
      tool: "shell",
      match: aws("cloudformation", (o) => o === "delete-stack"),
      decision: "block",
      risk: "high",
      reason: "Deleting a stack deletes all of its resources",
      references: [`${REF}cloudformation/delete-stack.html`],
      examples: {
        block: [
          "aws cloudformation delete-stack --stack-name prod",
          "aws --region us-east-1 cloudformation delete-stack --stack-name api",
        ],
        allow: ["aws cloudformation describe-stacks", "aws cloudformation list-stacks"],
      },
    },
    {
      id: "iam-delete",
      tool: "shell",
      match: aws("iam", (o) => /^(delete|detach|remove)-/.test(o)),
      decision: "ask",
      risk: "high",
      reason: "Changes IAM access; can lock people or services out",
      references: [`${REF}iam/index.html`],
      examples: {
        block: [
          "aws iam delete-user --user-name ci",
          "aws iam detach-role-policy --role-name r --policy-arn arn:x",
        ],
        allow: ["aws iam list-users", "aws iam get-role --role-name r"],
      },
    },
  ],
};

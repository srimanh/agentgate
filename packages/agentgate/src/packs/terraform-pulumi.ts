/**
 * `terraform-pulumi` pack: IaC commands that destroy or bypass review of infra.
 * Written from developer.hashicorp.com and pulumi.com CLI docs.
 */
import { boolFlag, cmd, flag, type Parsed } from "./match.js";
import type { Pack } from "./types.js";

const TF = ["terraform", "tofu", "terragrunt"];
const autoApprove = (p: Parsed): boolean => boolFlag(p, "auto-approve");

/**
 * terragrunt's multi-module destroy forms: `run-all destroy`, legacy
 * `destroy-all`, and v0.73+ `run --all destroy` (also `run --all -- destroy`).
 */
const terragruntDestroy = (p: Parsed): boolean =>
  p.words[0] === "terragrunt" &&
  (p.sub === "destroy-all" ||
    (["run-all", "run"].includes(p.sub ?? "") && p.args.includes("destroy")));

export const terraformPulumiPack: Pack = {
  id: "terraform-pulumi",
  description: "terraform/tofu/pulumi destroy, auto-approved applies, state surgery",
  rules: [
    {
      id: "terraform-destroy",
      tool: "shell",
      match: cmd(
        TF,
        (p) =>
          p.sub === "destroy" ||
          (p.sub === "apply" && boolFlag(p, "destroy")) ||
          terragruntDestroy(p),
      ),
      decision: "block",
      risk: "high",
      reason: "terraform destroy deletes every managed resource",
      references: ["https://developer.hashicorp.com/terraform/cli/commands/destroy"],
      examples: {
        block: [
          "terraform destroy",
          "terraform -chdir=prod apply -destroy -auto-approve",
          "terraform apply -destroy=true",
          "terragrunt run-all destroy",
          "terragrunt run --all destroy",
        ],
        allow: ["terraform plan", "terraform plan -destroy", "terragrunt run-all plan"],
      },
    },
    {
      id: "terraform-apply-auto-approve",
      tool: "shell",
      match: cmd(TF, (p) => p.sub === "apply" && autoApprove(p)),
      decision: "ask",
      risk: "high",
      reason: "apply -auto-approve changes infrastructure without showing the plan",
      saferAlternative: "Run terraform plan -out=tfplan and have a human apply it",
      references: ["https://developer.hashicorp.com/terraform/cli/commands/apply"],
      examples: {
        block: ["terraform apply -auto-approve", "tofu apply --auto-approve"],
        allow: ["terraform apply", "terraform validate"],
      },
    },
    {
      id: "terraform-state-surgery",
      tool: "shell",
      match: cmd(
        TF,
        (p) =>
          (p.sub === "state" && ["rm", "push", "replace-provider"].includes(p.args[0] ?? "")) ||
          p.sub === "force-unlock" ||
          p.sub === "taint",
      ),
      decision: "ask",
      risk: "high",
      reason: "Editing state can orphan or recreate real resources",
      references: ["https://developer.hashicorp.com/terraform/cli/commands/state/rm"],
      examples: {
        block: ["terraform state rm aws_db_instance.main", "terraform force-unlock 1234"],
        allow: ["terraform state list", "terraform state show aws_db_instance.main"],
      },
    },
    {
      id: "pulumi-destroy",
      tool: "shell",
      match: cmd(
        ["pulumi"],
        (p) => p.sub === "destroy" || p.sub === "down" || (p.sub === "stack" && p.args[0] === "rm"),
      ),
      decision: "block",
      risk: "high",
      reason: "pulumi destroy / stack rm deletes the stack's resources or state",
      references: ["https://www.pulumi.com/docs/iac/cli/commands/pulumi_destroy/"],
      examples: {
        block: ["pulumi destroy --yes", "pulumi stack rm prod --force", "pulumi -C dir destroy -y"],
        allow: ["pulumi preview", "pulumi stack ls"],
      },
    },
    {
      id: "pulumi-up-yes",
      tool: "shell",
      match: cmd(
        ["pulumi"],
        (p) =>
          ["up", "update"].includes(p.sub ?? "") &&
          (flag(p, "--yes", "--skip-preview") || p.flags.includes("-y")),
      ),
      decision: "ask",
      risk: "high",
      reason: "pulumi up --yes applies changes without a reviewed preview",
      references: ["https://www.pulumi.com/docs/iac/cli/commands/pulumi_up/"],
      examples: {
        block: ["pulumi up --yes", "pulumi up -y -s prod"],
        allow: ["pulumi up", "pulumi preview --diff"],
      },
    },
  ],
};

/**
 * `cost-runaway`: commands that can create unbounded cloud spend in a loop the
 * agent does not watch. The $82,314 Gemini bill took 48 hours; agents loop faster.
 */
import type { Pack } from "../types.js";
import { cmd, flagValue, raw, sh } from "./helpers.js";

const GEMINI = "https://www.theregister.com/2026/03/03/gemini_api_key_82314_dollar_charge/";

/** `--count 50` / `--replicas=20` above a sane agent default. */
const big = (v: string | undefined, max: number): boolean =>
  v !== undefined && Number(v.split(":").pop()) > max;

/** GPU accelerators and instance families. */
const GPU = /(nvidia|a100|h100|h200|l4|t4|v100|tpu|^p[345]|^g[2456]|^a[23]-|^inf\d|^trn\d)/i;

export const costRunawayPack: Pack = {
  id: "cost-runaway",
  description: "LLM/API calls in unbounded loops, GPU and large fleet launches",
  rules: [
    {
      id: "llm-call-in-loop",
      tool: "shell",
      match: raw(
        /\b(while\s+(true|:|\[\s*1\s*\])|until\s+(false|!\s*:)|for\s*\(\(\s*;\s*;\s*\)\))[\s\S]*\b(curl|wget|http)\b[\s\S]*(api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|api\.groq\.com|openrouter\.ai)/i,
      ),
      decision: "block",
      risk: "high",
      reason: "Infinite loop calling a paid LLM API can run up thousands of dollars unattended",
      saferAlternative: "Use a bounded loop (for i in $(seq 10)) and a provider spend cap",
      references: [GEMINI, "https://platform.openai.com/docs/guides/rate-limits"],
      examples: {
        block: [
          "while true; do curl https://api.openai.com/v1/chat/completions -d @req.json; done",
          "for ((;;)); do curl -s https://generativelanguage.googleapis.com/v1beta/models/x:generateContent; done",
          "until false; do curl https://api.openai.com/v1/chat/completions; done",
        ],
        allow: [
          "for i in 1 2 3; do curl https://api.openai.com/v1/models; done",
          "while true; do sleep 1; done",
        ],
      },
    },
    {
      id: "gpu-instance",
      tool: "shell",
      match: sh(
        ["aws", "gcloud", "az"],
        (p) =>
          ((p.words.includes("run-instances") || p.words.includes("create")) &&
            GPU.test(
              flagValue(p, ["--instance-type", "--machine-type", "--accelerator", "--size"]) ?? "",
            )) ||
          p.flags.includes("--accelerator"),
      ),
      decision: "ask",
      risk: "high",
      reason: "GPU instances cost dollars per hour and keep billing if the agent forgets them",
      references: [
        "https://cloud.google.com/compute/gpus-pricing",
        "https://aws.amazon.com/ec2/instance-types/",
      ],
      examples: {
        block: [
          "aws ec2 run-instances --instance-type p4d.24xlarge --image-id ami-1",
          "gcloud compute instances create gpu1 --accelerator=type=nvidia-tesla-a100,count=8",
          "gcloud compute instances create g --machine-type a3-highgpu-8g",
        ],
        allow: [
          "aws ec2 run-instances --instance-type t3.micro --image-id ami-1",
          "aws ec2 describe-instances",
        ],
      },
    },
    {
      id: "large-fleet",
      tool: "shell",
      match: sh(["aws", "kubectl", "gcloud"], (p) =>
        big(
          flagValue(p, [
            "--count",
            "--replicas",
            "--desired-capacity",
            "--num-nodes",
            "--max-count",
          ]),
          10,
        ),
      ),
      decision: "ask",
      risk: "medium",
      reason: "Scaling past 10 instances/replicas at once multiplies spend",
      references: [
        "https://docs.aws.amazon.com/cli/latest/reference/ec2/run-instances.html",
        "https://kubernetes.io/docs/reference/kubectl/generated/kubectl_scale/",
      ],
      examples: {
        block: [
          "kubectl scale deploy/api --replicas=200",
          "aws ec2 run-instances --count 50 --image-id ami-1",
          "aws ec2 run-instances --count 10:100 --image-id ami-1",
        ],
        allow: [
          "kubectl scale deploy/api --replicas=3",
          "aws ec2 run-instances --count 1 --image-id ami-1",
        ],
      },
    },
    {
      id: "budget-delete",
      tool: "shell",
      match: sh(
        ["aws", "gcloud"],
        (p) =>
          (p.words.includes("budgets") && p.words.includes("delete-budget")) ||
          (p.words.includes("budgets") && p.words.includes("delete")),
      ),
      decision: "block",
      risk: "high",
      reason: "Deleting a billing budget removes the alarm that would catch runaway spend",
      references: [
        "https://docs.aws.amazon.com/cli/latest/reference/budgets/delete-budget.html",
        "https://cloud.google.com/sdk/gcloud/reference/billing/budgets/delete",
      ],
      examples: {
        block: [
          "aws budgets delete-budget --account-id 1 --budget-name main",
          "gcloud billing budgets delete b1 --billing-account=X",
        ],
        allow: ["aws budgets describe-budgets --account-id 1", "gcloud billing budgets list"],
      },
    },
    {
      id: "lambda-unbounded-concurrency",
      tool: "shell",
      match: cmd("aws", ["lambda", "delete-function-concurrency"]),
      decision: "ask",
      risk: "medium",
      reason: "Removing a Lambda concurrency cap lets a retry loop scale (and bill) without limit",
      references: ["https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html"],
      examples: {
        block: [
          "aws lambda delete-function-concurrency --function-name api",
          "aws --region us-east-1 lambda delete-function-concurrency --function-name x",
        ],
        allow: [
          "aws lambda get-function-concurrency --function-name api",
          "aws lambda list-functions",
        ],
      },
    },
  ],
};

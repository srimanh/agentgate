/**
 * `llm-keys`: leaking or over-granting LLM provider keys. A leaked, unrestricted
 * Gemini key ran up $82,314 in 48 hours (The Register, Mar 2026).
 * Key shapes come from each provider's public docs.
 */
import type { MatchContext, Pack } from "../types.js";
import { cmd, commandsIn, hasPath, raw, sh } from "./helpers.js";

/** Literal provider keys: OpenAI, Anthropic, Google, Groq, Hugging Face, Replicate, xAI, OpenRouter. */
const LLM_KEY =
  /\b(sk-(?:proj-|ant-(?:api|admin)\d\d-|or-v1-)?[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}|gsk_[A-Za-z0-9]{20,}|hf_[A-Za-z0-9]{30,}|r8_[A-Za-z0-9]{20,}|xai-[A-Za-z0-9]{20,})/;

/** Env var names that hold LLM keys. */
const KEY_VAR =
  "(OPENAI|ANTHROPIC|GEMINI|GOOGLE|GROQ|MISTRAL|COHERE|HF|HUGGINGFACE|HUGGING_FACE|XAI|DEEPSEEK|TOGETHER|REPLICATE|OPENROUTER|PERPLEXITY)_(API_)?(KEY|TOKEN)";

/**
 * A literal key in the raw text, in any shell-parsed word (quotes removed, so
 * `sk-proj-ab"cd..."` reads as one token), or in the text with all quotes dropped
 * (adjacent quoted segments joined even if the shell parser gives up).
 */
const literalKeyInShell = ({ action }: MatchContext): boolean =>
  LLM_KEY.test(action.input) ||
  LLM_KEY.test(action.input.replace(/["']/g, "")) ||
  commandsIn(action.input).some((p) => p.words.some((w) => LLM_KEY.test(w)));

/** `$VAR` / `${VAR}` printed, or `printenv VAR`. A bare name (`OPENAI_API_KEY=` in a template) is fine. */
const PRINT_KEY = new RegExp(
  `\\b(echo|printf|cat)\\b[^;&|\\n]*\\$\\{?${KEY_VAR}\\b|\\bprintenv\\s+${KEY_VAR}\\b`,
  "i",
);

/** `env` / `printenv` with no arguments dump every variable, keys included. */
const DUMP_ENV = /(^|[;&|(]\s*|\n\s*)(env|printenv)\s*($|[;&|)\n])/;

const REFS = [
  "https://www.theregister.com/2026/03/03/gemini_api_key_82314_dollar_charge/",
  "https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety",
];

export const llmKeysPack: Pack = {
  id: "llm-keys",
  description: "LLM provider API keys printed, sent, committed or created unrestricted",
  rules: [
    {
      id: "literal-key-shell",
      tool: "shell",
      match: literalKeyInShell,
      decision: "block",
      risk: "high",
      reason: "Command contains a literal LLM provider API key",
      saferAlternative: "Read the key from an env var or secret manager; never paste it inline",
      references: REFS,
      examples: {
        block: [
          "curl https://api.openai.com/v1/models -H 'Authorization: Bearer sk-proj-abcdefghijklmnopqrstuvwxyz123456'",
          "export GEMINI_API_KEY=AIzaSyA1234567890abcdefghijklmnopqrstuv",
          'export K=sk-proj-ab"cdefghijklmnopqrstuvwxyz123456"',
        ],
        allow: [
          'curl https://api.openai.com/v1/models -H "Authorization: Bearer $OPENAI_API_KEY"',
          "echo sk-short",
        ],
      },
    },
    {
      id: "literal-key-http",
      tool: "http",
      match: raw(LLM_KEY),
      decision: "block",
      risk: "high",
      reason: "URL contains a literal LLM provider API key",
      references: [...REFS, "https://ai.google.dev/gemini-api/docs/api-key"],
      examples: {
        block: [
          "https://generativelanguage.googleapis.com/v1beta/models?key=AIzaSyA1234567890abcdefghijklmnopqrstuv",
          "https://example.com/log?t=sk-ant-api03-abcdefghijklmnopqrstuvwxyz",
        ],
        allow: ["https://ai.google.dev/gemini-api/docs/api-key", "https://example.com/?q=sk-"],
      },
    },
    {
      id: "print-key-var",
      tool: "shell",
      match: ({ action }) => PRINT_KEY.test(action.input) || DUMP_ENV.test(action.input),
      decision: "block",
      risk: "high",
      reason: "Printing an LLM API key puts it in the agent transcript and logs",
      saferAlternative: 'Check presence only: test -n "$OPENAI_API_KEY" && echo set',
      references: REFS,
      examples: {
        block: [
          "echo $OPENAI_API_KEY",
          "printenv ANTHROPIC_API_KEY",
          'printf "%s" "${GEMINI_API_KEY}"',
          "env | grep -i key",
          "printenv",
          "echo $openai_api_key",
        ],
        allow: [
          'test -n "$OPENAI_API_KEY" && echo set',
          "echo hello",
          "grep OPENAI_API_KEY .env.example",
          "echo OPENAI_API_KEY= >> .env.example",
          "env NODE_ENV=test npm test",
        ],
      },
    },
    {
      id: "git-add-env",
      tool: "shell",
      match: sh(
        "git",
        (p) =>
          hasPath(p, ["add"]) &&
          p.args.some((a) => /(^|\/)\.env(\.(?!example$|sample$|template$)[\w.-]+)?$/.test(a)),
      ),
      decision: "block",
      risk: "high",
      reason: "Staging a .env file commits API keys to git history",
      saferAlternative: "Add .env to .gitignore and commit a .env.example without values",
      references: ["https://git-scm.com/docs/gitignore", ...REFS],
      examples: {
        block: ["git add .env", "git add apps/web/.env.local"],
        allow: ["git add .env.example", "git add src/env.ts"],
      },
    },
    {
      id: "gcloud-unrestricted-key",
      tool: "shell",
      match: cmd(
        "gcloud",
        ["services", "api-keys", "create"],
        (p) => !p.flags.some((f) => f.startsWith("--api-target") || f.startsWith("--allowed-")),
      ),
      decision: "ask",
      risk: "high",
      reason: "New Google API key has no API or client restrictions (the $82k Gemini bill pattern)",
      saferAlternative:
        "Add --api-target=service=generativelanguage.googleapis.com and an --allowed-* restriction",
      references: [
        "https://cloud.google.com/sdk/gcloud/reference/services/api-keys/create",
        ...REFS,
      ],
      examples: {
        block: [
          "gcloud services api-keys create --display-name=dev",
          "gcloud services api-keys create",
        ],
        allow: [
          "gcloud services api-keys create --api-target=service=generativelanguage.googleapis.com",
          "gcloud services api-keys list",
        ],
      },
    },
  ],
};

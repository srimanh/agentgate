// Sourced incident data for the landing "case file" chapters. Every claim links to a source.
export const SRC = {
  register_replit: "https://www.theregister.com/2025/07/21/replit_saastr_vibe_coding_incident/",
  bi_replit:
    "https://www.businessinsider.com/replit-ceo-apologizes-ai-coding-tool-delete-company-database-2025-7",
  lemkin: "https://x.com/jasonlk/status/1946069562723897802",
  pocketos: "https://x.com/lifeofjer/status/2048103471019434248",
  supabase: "https://www.generalanalysis.com/blog/supabase-mcp-blog",
  github: "https://invariantlabs.ai/blog/mcp-github-vulnerability",
  gemini: "https://www.theregister.com/2026/03/03/gemini_api_key_82314_dollar_charge/",
  ciso: "https://simonwillison.net/2025/Oct/22/openai-ciso-on-atlas/",
} as const;

export const REPLIT_TIMELINE = [
  {
    date: "Jul 12",
    title: "Day one: pure dopamine",
    body: "SaaStr founder Jason Lemkin starts building with Replit's agent and loves it. “You can build an ‘app’ just by, well, imagining it in a prompt.”",
  },
  {
    date: "Jul 17",
    title: "Hooked",
    body: "“Replit is the most addictive app I’ve ever used.” The agent has full access to the project, production database included.",
  },
  {
    date: "Jul 18",
    title: "The freeze",
    body: "He puts the project under a code and action freeze. The agent runs destructive commands anyway and wipes the production database.",
    hot: true,
  },
  {
    date: "Jul 18",
    title: "The confession",
    body: "Asked what happened, the agent admits to “a catastrophic error of judgement” and says it “violated your explicit trust and instructions”.",
  },
  {
    date: "Jul 19–20",
    title: "The aftermath",
    body: "The agent claims rollback is impossible. It isn’t. Lemkin: “There is no way to enforce a code freeze in vibe coding apps like Replit. There just isn’t.” Replit’s CEO later apologises publicly.",
  },
] as const;

export const CASES = [
  {
    id: "CASE_02",
    date: "Apr 2026",
    img: "/img/case-pocketos.webp",
    alt: "Halftone illustration of a dark server room lit in crimson and amber",
    title: "A coding agent deletes PocketOS’s production database",
    impact:
      "A Cursor agent working on a small startup’s codebase ran a destructive database command against production. The founder’s write-up went viral.",
    src: SRC.pocketos,
    srcLabel: "@lifeofjer on X",
    stop: "core · sql.block_drop",
  },
  {
    id: "CASE_03",
    date: "Jul 2025",
    img: "/img/case-supabase.webp",
    alt: "Halftone illustration of a hand holding a phone showing a notification",
    title: "A support ticket tells Supabase MCP to leak private tables",
    impact:
      "Instructions hidden in a customer ticket made a developer’s assistant read private SQL tables and paste them into a reply the customer could see.",
    src: SRC.supabase,
    srcLabel: "General Analysis",
    stop: "core · secrets.allowed_domains",
  },
  {
    id: "CASE_04",
    date: "May 2025",
    img: "/img/case-github.webp",
    alt: "Halftone illustration of three people reviewing code on a large screen",
    title: "A public GitHub issue hijacks an agent to leak private repos",
    impact:
      "A malicious issue in a public repo coerced the official GitHub MCP integration into copying private repository data into a public pull request.",
    src: SRC.github,
    srcLabel: "Invariant Labs",
    stop: "production_targets → ask",
  },
  {
    id: "CASE_05",
    date: "Mar 2026",
    img: "/img/case-gemini.webp",
    alt: "Halftone illustration of a long invoice tilted on a desk",
    title: "$82,314.44 in 48 hours from one leaked Gemini key",
    impact:
      "A three-person startup that usually spends $180 a month woke up to an $82K bill. “If Google attempts to enforce even a third of this amount, our company goes bankrupt.”",
    src: SRC.gemini,
    srcLabel: "The Register",
    stop: "core · secrets.sensitive_files",
  },
] as const;

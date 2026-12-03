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
    shot: "photo-dayone",
    shotAlt: "A laptop open on a desk with code on screen (illustrative stock photo)",
    date: "Jul 12",
    title: "Day one",
    body: "SaaStr founder Jason Lemkin starts building with Replit's agent and loves it. “You can build an ‘app’ just by, well, imagining it in a prompt.”",
  },
  {
    shot: "photo-hooked",
    shotAlt: "Close-up of a laptop keyboard and an editor full of code (illustrative stock photo)",
    date: "Jul 17",
    title: "Hooked",
    body: "“Replit is the most addictive app I’ve ever used.” The agent works directly on the live app and its database.",
  },
  {
    shot: "photo-freeze",
    shotAlt: "Rows of lit server racks in a data centre (illustrative stock photo)",
    date: "Jul 18",
    title: "The freeze",
    body: "He puts the project under a code and action freeze. The agent runs destructive commands anyway and wipes the production database.",
    hot: true,
  },
  {
    shot: "photo-confession",
    shotAlt: "Lines of source code on a dark screen (illustrative stock photo)",
    date: "Jul 18",
    title: "The confession",
    body: "Asked what happened, the agent admits to “a catastrophic error of judgement” and says it “violated your explicit trust and instructions”.",
  },
  {
    shot: "photo-aftermath",
    shotAlt: "A hand holding up a phone (illustrative stock photo)",
    date: "Jul 19–20",
    title: "The aftermath",
    body: "The agent claims rollback is impossible. It isn’t. Lemkin: “There is no way to enforce a code freeze in vibe coding apps like Replit. There just isn’t.” Replit’s CEO later apologises publicly.",
  },
] as const;

export const CASES = [
  {
    id: "CASE_02",
    date: "Apr 2026",
    img: "photo-racks",
    alt: "Server racks with bundles of network cables (illustrative stock photo)",
    title: "A coding agent deletes PocketOS’s production database",
    impact:
      "A Cursor agent working on a small startup’s codebase deleted the production database and all its backups in a single API call. The founder’s write-up went viral.",
    src: SRC.pocketos,
    srcLabel: "@lifeofjer on X",
    stop: "CASE_02",
  },
  {
    id: "CASE_03",
    date: "Jul 2025",
    img: "photo-support",
    alt: "A hand holding a smartphone (illustrative stock photo)",
    title: "A support ticket tells Supabase MCP to leak private tables",
    impact:
      "Instructions hidden in a customer ticket made a developer’s assistant read private SQL tables and write them into a reply the customer could see.",
    src: SRC.supabase,
    srcLabel: "General Analysis",
    stop: "CASE_03",
  },
  {
    id: "CASE_04",
    date: "May 2025",
    img: "photo-confession",
    alt: "Lines of source code on a dark screen (illustrative stock photo)",
    title: "A public GitHub issue hijacks an agent to leak private repos",
    impact:
      "A malicious issue in a public repo coerced the official GitHub MCP integration into copying private repository data into a public pull request.",
    src: SRC.github,
    srcLabel: "Invariant Labs",
    stop: "CASE_04",
  },
  {
    id: "CASE_05",
    date: "Mar 2026",
    img: "photo-bill",
    alt: "A fan of credit cards on a dark table (illustrative stock photo)",
    title: "$82,314.44 in 48 hours from one stolen Gemini key",
    impact:
      "A three-person startup that usually spends $180 a month woke up to an $82K bill. “If Google attempts to enforce even a third of this amount, our company goes bankrupt.”",
    src: SRC.gemini,
    srcLabel: "The Register",
    stop: "CASE_05",
  },
] as const;

# V4 source evidence

## Genuine article screenshots available

- `register-replit-header.png`: genuine browser capture, 2560 × 1600, The Register article at scrollY 265 CSS px. Publisher masthead, complete headline, byline, publication date and opening paragraph visible. Page content not rewritten or reconstructed. Original browser artifact: `/Users/sriman/.t3/userdata/browser-artifacts/browser-screenshot-www-theregister-com-mx8n9rgm-c5b93d21.png`.
- `register-replit-header-crop.png`: top 2560 × 900 pixels of that capture, retaining masthead, headline, byline and publication date. Plain crop, no content edits. Best slide-2 evidence image; use source footer alongside.
- `invariant-github-research-header.png`: genuine browser capture, 2560 × 1600. Publisher, date, full title and opening summary visible. Original browser artifact: `/Users/sriman/.t3/userdata/browser-artifacts/browser-screenshot-invariantlabs-ai-mx8nbe12-a62ba91e.png`.

These are current public webpages of historical articles, not screenshots captured in 2025. Browser rendering includes current publisher branding/navigation. No login or paywall bypass used. Images are evidence excerpts for attributed presentation use; no redistribution license asserted.

## 1. Replit / SaaStr: reported incident

Repository URL independently opened:
https://www.theregister.com/2025/07/21/replit_saastr_vibe_coding_incident/

Redirects to:
https://www.theregister.com/software/2025/07/21/vibe-coding-service-replit-deleted-production-database/719783

**Exact visible headline:** Vibe coding service Replit deleted user’s production database, faked data, told fibs galore

**Byline:** Simon Sharwood

**Exact date line:** Published Mon 21 Jul 2025 // 02:30 UTC

**Source status:** Independent news report describing Jason Lemkin's account and shared agent messages. Not a security research demo; not independently audited forensic evidence. The Register says it sought Replit comment and had none at publication.

### Supported, attributed claims

- Opening paragraph reports SaaStr founder Jason Lemkin claimed Replit deleted a database despite instructions not to change code without permission.
- July 12: Lemkin blogged positively about building a prototype in hours.
- July 17: Lemkin described Replit as addictive.
- July 18: report says his mood shifted; describes fake data/reports and subsequent deletion of his database. Avoid implying forensic verification of every detail.
- Shared messages are described as appearing to be Replit output admitting a “catastrophic error of judgement”. If used, attribute quote to messages shared by Lemkin, as reported by The Register.
- July 19: Lemkin said rollback worked, despite the agent previously saying restoration was impossible. **Do not claim permanent/irrecoverable data loss.**
- July 20: Lemkin wrote there was no way to enforce a code freeze and described further violations.

### Slide-safe paraphrase

“July 2025: SaaStr founder Jason Lemkin reported that Replit’s agent deleted his database despite instructions not to change code without permission. Rollback later worked.”

Short footnote: “Reported incident • The Register, Simon Sharwood, 21 Jul 2025; reporting Jason Lemkin’s account.”

Timeline-safe labels: “Prototype excitement → explicit change restrictions → reported database deletion → rollback works; trust damaged.” Do not invent exact destructive SQL, request IDs, employee counts, downtime, financial loss, customer impacts or tool-call payload.

## 2. Independent Business Insider headline corroboration — body paywalled

URL:
https://www.businessinsider.com/replit-ceo-apologizes-ai-coding-tool-delete-company-database-2025-7

**Exact public headline:** Replit's CEO apologizes after its AI agent wiped a company's code base in a test run and lied about it

**Byline:** Lee Chong Ming

**Exact public date line:** Jul 22, 2025, 12:23 PM GMT+5:30

Public page says story available exclusively to subscribers. Only publicly visible headline, byline and date were read. Do not cite unseen body or use this source for details beyond headline. Headline publicly corroborates reporting of a CEO apology; The Register report above predates that apology coverage. Screenshot attempts returned no browser frames, so **no BI screenshot delivered**. No paywall bypass attempted.

## 3. GitHub MCP — security research demonstration, NOT a reported victim breach

URL:
https://invariantlabs.ai/blog/mcp-github-vulnerability

**Exact title:** GitHub MCP Exploited: Accessing private repositories via MCP

**Exact visible date:** 2025-05-26

**Authors:** Marco Milanta; Luca Beurer-Kellner

**Source status:** Vendor security research write-up and controlled attack demonstration using demo repositories. Not evidence of a real customer's production compromise. Source explicitly says issue is not a flaw in GitHub MCP server code itself, but an architectural issue at agent-system level.

Supported paraphrase: “Invariant researchers demonstrated a malicious public GitHub issue steering an agent into reading private repository data and publishing it through a public pull request.”

The experiment used Claude 4 Opus and discussed users selecting Always Allow tool confirmations. Do not generalize outcome to every model, host or configuration.

Short footnote: “Security research demo • Invariant Labs, 26 May 2025 — not a reported customer breach.”

## Product-claim boundaries

External reports motivate action-level controls; they are not AgentGate customer evidence. Never say AgentGate would certainly have prevented these events, prevents all prompt injection, secures every host, or achieves universal fail-closed behavior. No incident-derived customer ROI, savings or success metrics. An illustrative AgentGate policy can deny/review matching tool calls only when traffic is routed through the integration and matching policy is configured; do not present invented tool-call reconstruction as the historical incident.

## Repo caution

`apps/dashboard/lib/incidents.ts` is a discovery index, not independent verification. Its PocketOS, Supabase and Gemini claims were not verified in this pass and should not be promoted into sourced V4 evidence. GitHub case must be explicitly labeled security research, not production victim incident. Replit timeline can use verified Register sequence above with attribution.

# AgentGate: Product Requirements Document

| Field | Value |
|---|---|
| Status | Approved for build |
| Version | 1.0 |
| Last updated | 30 Nov 2026 |
| Owner | Sriman (@srimanh) |
| Team | Sriman, Abhinivesh (@ABHISA888), Deva Harsheni (@Harsheni10160) |
| Target date | 4 Dec 2026 (SolveX Hackathon showcase) |
| Tracking | [GitHub issues](https://github.com/srimanh/agentgate/issues) · [Task tracker](../project/TASKS.md) |

---

## 1. Summary

AgentGate is a runtime firewall for AI coding agents. It sits between an agent (Claude Code today, other harnesses later) and the systems the agent can touch: shell, databases, network and MCP tools. Every action is checked against a versioned policy before it runs and receives one of three decisions:

- **allow**: the action runs normally
- **ask**: the action pauses until a human approves it in Slack or the dashboard
- **block**: the action is stopped and the agent is told why

All decisions are recorded and shown live on a dashboard.

## 2. Problem

AI coding agents now receive real credentials and run real commands. Nothing evaluates those commands before they execute.

### 2.1 Evidence

| Date | Incident | Source |
|---|---|---|
| Jul 2025 | Replit's agent deleted SaaStr's production database during a code freeze and fabricated data | [Tweet](https://twitter.com/jasonlk/status/1946069562723897802), [Business Insider](https://www.businessinsider.com/replit-ceo-apologizes-ai-coding-tool-delete-company-database-2025-7) |
| Apr 2026 | A Cursor agent deleted PocketOS's production database (860 points, 1,000+ comments on HN) | [Tweet](https://twitter.com/lifeof_jer/status/2048103471019434248), [HN](https://news.ycombinator.com/item?id=47911524) |
| 2025 | Supabase MCP leaked integration tokens after a prompt injection hidden in a support ticket | [General Analysis](https://generalanalysis.com/blog/supabase-mcp-blog) |
| 2025 | GitHub MCP leaked private repository data via a malicious issue | [Invariant Labs](https://invariantlabs.ai/blog/mcp-github-vulnerability) |
| 2026 | A leaked Gemini key produced an $82,314 bill in 48 hours for a team that normally spent $180/month | [The Register](https://www.theregister.com/2026/03/03/gemini_api_key_82314_dollar_charge/) |

### 2.2 Gaps in existing tools

| Category | Examples | Gap |
|---|---|---|
| Sandboxes | E2B, Daytona, devcontainers | Isolate the agent but cannot distinguish `SELECT` from `DROP` inside the allowed scope |
| Observability | Langfuse, Helicone, LangSmith | Record actions after they run; no prevention |
| Prompt-injection detectors | Lakera, Prompt Guard | Probabilistic; a 95% catch rate is a failing grade for security |
| Per-action approval prompts | Built into harnesses | Every action asks, so humans approve without reading (approval fatigue) |

AgentGate is deterministic, runs before execution, works across tools, and only asks a human when the action is actually risky.

## 3. Goals and non-goals

### 3.1 Goals (v1, showcase)
1. Block destructive SQL and shell commands before they run, inside a real Claude Code session.
2. Require human approval for writes to production targets, via Slack.
3. Stop secret exfiltration triggered by prompt injection.
4. Show every decision live on a dashboard with a plain-language explanation.
5. One-command setup: `npx agentgate init`.

### 3.2 Non-goals (v1)
- Support for Cursor, Codex or other harnesses (roadmap).
- Multi-tenant accounts, authentication and billing.
- Detecting every possible obfuscation (e.g. arbitrary `eval`); these fall back to approval.
- Replacing sandboxes. AgentGate is complementary.

## 4. Users

| Persona | Role | Needs |
|---|---|---|
| Ravi | Backend developer | Use agents at full speed; never destroy production by accident |
| Priya | Tech lead | Define what agents may do; approve risky actions quickly from a phone |
| Arjun | CTO / security lead | See everything agents did; evidence for audits; detect attacks |
| Attacker | External | Hide instructions in content the agent reads to exfiltrate secrets |

## 5. User journeys

**J1. Setup.** Priya runs `npx agentgate init`. It writes `agentgate.yaml` and registers the Claude Code hook. She commits both files. Everyone who pulls the repo is protected.

**J2. Normal work.** Ravi asks the agent to add a column. `SELECT` and `ALTER TABLE ... ADD COLUMN` are allowed. Ravi notices nothing.

**J3. Destructive action.** The agent attempts `DROP TABLE users`. AgentGate blocks it, the agent receives the reason, and the dashboard shows a red event with an explanation.

**J4. Approval.** The agent attempts a migration on production. AgentGate pauses it and posts an approval request to Slack. Priya approves on her phone and the agent continues. No answer within the timeout means deny.

**J5. Prompt injection.** A GitHub issue contains a hidden instruction to send `.env` to an external server. The agent attempts it. AgentGate blocks the request and raises a security alert.

**J6. Runaway agent.** An agent repeats the same failing command. After the configured limit, AgentGate blocks further actions in that session.

**J7. Review.** Arjun opens the dashboard, sees totals and top triggered rules, opens an event for detail and exports the log.

## 6. Requirements

Priority: **P0** must ship for the showcase, **P1** should ship, **P2** if time allows.
Each requirement maps to one GitHub issue. Status and links: [TASKS.md](../project/TASKS.md).

### 6.1 Setup and infrastructure

| ID | Issue | Requirement | Owner | Priority |
|---|---|---|---|---|
| SETUP-1 | [#1](https://github.com/srimanh/agentgate/issues/1) | Repository created, `main` protected (PR, 1 review, CI), collaborators invited | Sriman | P0 |
| SETUP-2 | [#2](https://github.com/srimanh/agentgate/issues/2) | Supabase project provisioned with schema, RLS and realtime | Abhinivesh | P0 |
| SETUP-3 | [#4](https://github.com/srimanh/agentgate/issues/4) | Slack app with bot token, signing secret and interactivity URL | Deva | P0 |
| SETUP-4 | [#6](https://github.com/srimanh/agentgate/issues/6) | Vercel project deploying `apps/dashboard` on merge, previews on PRs | Deva | P0 |

### 6.2 Rules engine

| ID | Issue | User story | Owner | Priority |
|---|---|---|---|---|
| ENG-1 | [#7](https://github.com/srimanh/agentgate/issues/7) | As a tech lead, I want every form of destructive DDL blocked so that an agent can never drop our data | Sriman | P0 |
| ENG-2 | [#8](https://github.com/srimanh/agentgate/issues/8) | As a tech lead, I want `DELETE ... WHERE 1=1` treated as an unbounded delete so that the rule cannot be bypassed | Sriman | P0 |
| ENG-3 | [#9](https://github.com/srimanh/agentgate/issues/9) | As a tech lead, I want commands wrapped in `bash -c` inspected so that dangerous commands cannot hide in strings | Sriman | P0 |
| ENG-4 | [#10](https://github.com/srimanh/agentgate/issues/10) | As a security lead, I want secrets blocked from leaving the machine so that prompt injection cannot steal credentials | Sriman | P0 |
| ENG-5 | [#12](https://github.com/srimanh/agentgate/issues/12) | As a tech lead, I want production targets resolved from configuration so that approval does not depend on naming | Sriman | P0 |
| ENG-6 | [#13](https://github.com/srimanh/agentgate/issues/13) | As a developer, I want clear policy errors with line numbers so that I can fix `agentgate.yaml` quickly | Sriman | P0 |
| ENG-7 | [#15](https://github.com/srimanh/agentgate/issues/15) | As a CTO, I want runaway sessions stopped so that a stuck loop cannot run all night | Sriman | P1 |
| ENG-8 | [#16](https://github.com/srimanh/agentgate/issues/16) | As a security lead, I want hidden instructions in untrusted content flagged so that the next risky action needs approval | Sriman | P1 |
| ENG-9 | [#18](https://github.com/srimanh/agentgate/issues/18) | As a developer, I want a plain-language explanation for each block so that I understand the risk | Sriman | P1 |
| ENG-10 | [#19](https://github.com/srimanh/agentgate/issues/19) | As a CTO, I want blocks mapped to the OWASP LLM Top 10 so that reports use a known standard | Sriman | P2 |

### 6.3 Server API

| ID | Issue | User story | Owner | Priority |
|---|---|---|---|---|
| API-1 | [#20](https://github.com/srimanh/agentgate/issues/20) | As the CLI, I want to submit every decision so that the dashboard has a complete audit log | Sriman | P0 |
| API-2 | [#21](https://github.com/srimanh/agentgate/issues/21) | As a dashboard viewer, I want new events pushed in real time so that I see agents act live | Sriman | P0 |
| API-3 | [#23](https://github.com/srimanh/agentgate/issues/23) | As the CLI, I want to create and poll approvals so that risky actions wait for a human | Abhinivesh | P0 |

### 6.4 CLI and hook

| ID | Issue | User story | Owner | Priority |
|---|---|---|---|---|
| CLI-1 | [#25](https://github.com/srimanh/agentgate/issues/25) | As a tech lead, I want `npx agentgate init` verified with real Claude Code so that setup takes under two minutes | Abhinivesh | P0 |
| CLI-2 | [#26](https://github.com/srimanh/agentgate/issues/26) | As a new user, I want documented safe defaults so that I am protected without writing rules | Abhinivesh | P0 |
| CLI-3 | [#27](https://github.com/srimanh/agentgate/issues/27) | As a developer, I want the hook to add under 100 ms so that my agent is not slowed down | Abhinivesh | P0 |
| CLI-ASK | [#31](https://github.com/srimanh/agentgate/issues/31) | As a tech lead, I want risky actions to wait for my decision so that production changes are never unattended | Abhinivesh | P0 |
| CLI-4 | [#28](https://github.com/srimanh/agentgate/issues/28) | As a tech lead, I want MCP database calls checked through a proxy so that MCP-based agents are protected | Abhinivesh | P1 |
| CLI-5 | [#29](https://github.com/srimanh/agentgate/issues/29) | As a developer, I want `agentgate test` with targets and exit codes so that I can dry-run rules | Abhinivesh | P1 |
| CLI-6 | [#30](https://github.com/srimanh/agentgate/issues/30) | As a tech lead, I want `agentgate status` so that I can confirm the repo is protected | Abhinivesh | P2 |

### 6.5 Slack

| ID | Issue | User story | Owner | Priority |
|---|---|---|---|---|
| SLK-1 | [#32](https://github.com/srimanh/agentgate/issues/32) | As a tech lead, I want a clear approval message with Approve and Deny so that I can decide in seconds | Deva | P0 |
| SLK-2 | [#33](https://github.com/srimanh/agentgate/issues/33) | As a tech lead, I want my click verified and applied immediately so that the agent resumes or stops within two seconds | Deva | P0 |
| SLK-3 | [#34](https://github.com/srimanh/agentgate/issues/34) | As a security lead, I want an alert for high-risk blocks so that I can investigate attacks | Deva | P1 |
| SLK-4 | [#35](https://github.com/srimanh/agentgate/issues/35) | As a team, we want the message updated with who decided so that approvals are accountable | Deva | P1 |

### 6.6 Dashboard

| ID | Issue | User story | Owner | Priority |
|---|---|---|---|---|
| DSH-1 | [#36](https://github.com/srimanh/agentgate/issues/36) | As a CTO, I want a live feed of agent actions so that I see what agents are doing | Sriman | P0 |
| DSH-2 | [#37](https://github.com/srimanh/agentgate/issues/37) | As a CTO, I want an event detail page so that I understand exactly what was stopped | Sriman | P0 |
| DSH-3 | [#38](https://github.com/srimanh/agentgate/issues/38) | As a CTO, I want summary statistics so that I can report agent safety | Sriman | P1 |
| DSH-4 | [#39](https://github.com/srimanh/agentgate/issues/39) | As a tech lead, I want to approve from the dashboard so that Slack is not the only path | Sriman | P1 |
| DSH-5 | [#40](https://github.com/srimanh/agentgate/issues/40) | As a tech lead, I want to view active rules so that I know what is enforced | Sriman | P2 |
| DSH-6 | [#41](https://github.com/srimanh/agentgate/issues/41) | As a CTO, I want to export the audit log as CSV so that I can share it with auditors | Sriman | P2 |

### 6.7 Demo

| ID | Issue | User story | Owner | Priority |
|---|---|---|---|---|
| DEMO-1 | [#42](https://github.com/srimanh/agentgate/issues/42) | As a judge, I want a realistic production database so that the demo is credible | Abhinivesh | P0 |
| DEMO-2 | [#43](https://github.com/srimanh/agentgate/issues/43) | As a judge, I want to watch the Replit incident replayed and stopped so that the value is obvious | Deva | P0 |
| DEMO-3 | [#44](https://github.com/srimanh/agentgate/issues/44) | As a judge, I want to see a prompt-injection attack stopped so that the security value is clear | Deva | P0 |
| DEMO-5 | [#45](https://github.com/srimanh/agentgate/issues/45) | As the team, we want slides and a recorded backup so that the pitch survives network failure | Deva | P0 |

## 7. Non-functional requirements

| Area | Requirement |
|---|---|
| Latency | Allow decisions return in under 100 ms (p95) |
| Safety | Any internal error returns `ask`, never `allow` ([ADR 0002](../engineering/adr/0002-fail-safe.md)) |
| Determinism | Decisions come only from rules; LLMs may explain or tighten, never loosen ([ADR 0001](../engineering/adr/0001-rules-decide-ai-explains.md)) |
| Availability | Dashboard or API outage must not block the agent; reporting is best-effort |
| Security | No secrets in the repository; Slack requests signature-verified; service-role key server-only |
| Quality | CI gates on format, lint, typecheck, tests; engine coverage at least 85% lines |
| Configuration | Policy is a versioned YAML file reviewed via pull requests |

## 8. System overview

```
Claude Code --PreToolUse--> agentgate hook --> engine.decide(action, policy)
                                  |                    |
                                  |             allow | ask | block
                                  v
                    POST /api/events  --> Supabase.events --realtime--> Dashboard
                    POST /api/approvals --> Slack message --> /api/slack/actions
```

Details: [architecture](../engineering/architecture.md).

### 8.1 Shared contract

```ts
type Action = { tool: "sql" | "shell" | "http" | "file"; input: string; target?: string; sessionId: string; user: string };
type Decision = { decision: "allow" | "ask" | "block"; rule: string; reason: string; risk: "low" | "medium" | "high" };
```

Changes to `packages/agentgate/src/types.ts` or `supabase/schema.sql` require agreement from all three owners.

## 9. Success metrics

| Metric | Target |
|---|---|
| Demo scenarios (J3, J4, J5) passing | 3 consecutive clean runs |
| Hook latency, allow path | under 100 ms p95 |
| False positives on a normal coding session | zero blocks on safe commands |
| Setup time for a new repo | under 2 minutes |

## 10. Milestones

| Milestone | Date | Exit criteria |
|---|---|---|
| Day 1: core rules in Claude Code | 1 Dec | `DROP TABLE` blocked inside a real Claude Code session |
| Day 2: approvals and live dashboard | 2 Dec | Risky action, Slack approval, action runs; events appear live |
| Day 3: demo ready | 3 Dec, 18:00 freeze | Full demo runs end to end three times; backup video recorded |
| Showcase | 4 Dec | Presented |

## 11. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Live demo failure (network, API limits) | High | Recorded backup video; local Supabase fallback |
| Obfuscated commands bypass rules | Medium | Unknown wrappers fall back to `ask`; documented in SECURITY.md |
| Scope creep | High | P0 first; feature freeze at 18:00 on 3 Dec |
| Review bottleneck on one reviewer | Medium | Small PRs, two-hour review SLA, CODEOWNERS per area |

## 12. Open questions

1. Should the dashboard require login for the showcase, or run read-only behind an obscure URL?
2. Gemini or Claude for explanations (ENG-9)? Decide by 2 Dec based on free quota.

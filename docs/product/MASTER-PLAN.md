# AgentGate — Master Plan

The single source of truth for what AgentGate is, where it stands today, where it is going, and how we get there.

> **Status (December 2026):** AgentGate is transitioning from a hook-based policy prototype to a secure execution gateway. The gateway, isolated executor and credential protection described here are **planned, not implemented**. Do not use AgentGate as a production security boundary yet.

---

## 1. One-line summary

**AI agents request. AgentGate authorizes. Trusted executors execute. Privileged credentials never enter the agent environment.**

AgentGate is an open-source, self-hosted **secure execution gateway for AI agents**. Agents submit structured requests for privileged engineering operations. AgentGate authenticates the requester, validates the operation, applies deterministic policy, obtains human approval when required, and executes the exact approved operation through an isolated executor that alone holds the credentials.

---

## 2. Background: how we got here

### Hackathon origin

AgentGate began at SolveX Hackathon 2026 (Kalvium BuildReal) as a **runtime firewall for AI coding agents**: a Claude Code `PreToolUse` hook that checked SQL and shell commands and returned ALLOW / ASK / BLOCK, with Slack and dashboard approvals. The team received **Special Appreciation** for solving a real problem with a working product.

Team: Sriman (technical lead), Abhinivesh, Deva Harsheni.

### What we learned after the hackathon

Post-hackathon research showed:

1. **Command blocking is a crowded space.** Many open-source tools already block destructive commands, request approval and log activity (see §5).
2. **Hooks are not a strong security boundary.** If the agent environment holds a credential, the agent can use it through another tool, script or route.
3. **Most serious incidents involve excessive authority**, not just a bad command: broad tokens, privileged database roles, self-modifiable agent settings and weak release controls (see §4).
4. **Approval is weak unless bound to execution.** Today, an approved request returns `allow`, and the agent host executes whatever it executes. Nothing proves the executed operation equals the approved one.

### The decision

We pivoted from "AI firewall" to **secure execution gateway**:

- Not a generic AI firewall.
- Not a database-only tool.
- A reusable gateway architecture with typed execution adapters.
- **First adapter: PostgreSQL.**

---

## 3. The problem we solve

AI coding agents increasingly need to help with privileged engineering work: database changes, repository administration, deployments and infrastructure. Teams face a bad choice:

- **Give agents privileged credentials** → fast but dangerous. Prompt injection, mistakes or malicious dependencies can misuse them.
- **Give agents nothing** → safe but the agent cannot help with real operational work.

AgentGate provides the middle path:

> Agents can **propose** privileged operations without ever **holding** the credential to perform them. Every sensitive operation is checked, approved for its exact form, executed under limits, and recorded.

### Key assumption to validate

> Do real teams want AI agents to *request* production changes, rather than restricting agents to read-only access?

We must validate this with external users before expanding beyond PostgreSQL.

---

## 4. Real-world evidence

Verified incidents and vendor-confirmed events:

| Date | Event | Lesson | Source |
|---|---|---|---|
| Jul 21, 2025 | The Register reported Replit's service deleted a user's production database; rollback later succeeded | Agent access to production data needs hard limits | [The Register](https://www.theregister.com/2025/07/21/replit_saastr_vibe_coding_incident/) |
| Mar 2025 | `tj-actions/changed-files` compromise exposed CI secrets (CVE-2025-30066) | CI/CD dependencies can leak powerful credentials | [CISA](https://www.cisa.gov/news-events/alerts/2025/03/18/supply-chain-compromise-third-party-tj-actionschanged-files-cve-2025-30066-and-reviewdogaction) |
| Aug 26, 2025 | Nx malicious npm packages published after GitHub Actions injection stole a publishing token; payload tried to use local AI CLIs to find secrets | Weak release controls + local AI tools | [Nx postmortem](https://nx.dev/blog/s1ngularity-postmortem) |
| 2025 | AWS-2025-015: over-scoped GitHub token allowed malicious code into an Amazon Q VS Code extension release | Broad tokens in pipelines are high impact | [AWS bulletin](https://aws.amazon.com/security/security-bulletins/AWS-2025-015/) |
| Aug 12, 2025 | CVE-2025-53773: prompt injection made Copilot edit workspace settings to auto-approve tools → code execution | Agents modifying their own security config | [Embrace The Red](https://embracethered.com/blog/posts/2025/github-copilot-remote-code-execution-via-prompt-injection/) |

Research demonstrations (not confirmed customer breaches):

| Date | Demonstration | Source |
|---|---|---|
| May 26, 2025 | GitHub MCP prompt injection leaked private repo data | [Invariant Labs](https://invariantlabs.ai/blog/mcp-github-vulnerability) |
| Jul 8, 2025 | Supabase MCP with `service_role` leaked dummy private tables | [General Analysis](https://generalanalysis.com/blog/supabase-mcp-blog) |
| Jun 16, 2025 | "Lethal trifecta": private data + untrusted content + external communication | [Simon Willison](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/) |

Publicly reported but not independently verified: a reported AI-agent deletion of a production database via a Railway volume API ([HN discussion](https://news.ycombinator.com/item?id=47911524)).

**Pattern:** the root cause is usually **authority** — the agent or its tools held access that should have been isolated.

---

## 5. Competitive landscape

Snapshot from December 2026 research. Claims come from project documentation; we did not independently test them.

| Project | Approach | Implication for us |
|---|---|---|
| [Destructive Command Guard](https://github.com/Dicklesworthstone/destructive_command_guard) (~6.4k★) | Fast hook blocking destructive commands across many agents | Command blocking is already well served |
| [Cordum](https://github.com/cordum-io/cordum) (~500★) | Agent control plane: policy, approvals, audit; Claude Code hook path | Generic approval is contested |
| [HOL Guard](https://github.com/hashgraph-online/hol-guard) (~1.1k★) | Local "antivirus" for agents, approvals, dashboard | Broad AI-firewall positioning is crowded |
| [Pipelock](https://github.com/pipelab-org/pipelock) (~1k★) | Egress/MCP firewall with signed action receipts | Verifiable evidence is a trend |
| [SolonGate](https://github.com/solongate/agent-security) | Local gateway, sandbox, tamper protection | Local enforcement + sandbox is strong |
| [JanuScope](https://github.com/giancarloerra/JanuScope) | Local MCP proxy with SQL mutation gate | Database proxying is not unique |
| [Bytebase](https://github.com/bytebase/bytebase) (~14.8k★) | Database governance for humans and agents | Strong incumbent for DB change review |
| [IBM ContextForge](https://github.com/IBM/mcp-context-forge) (~4.9k★) | Enterprise MCP/API gateway | Enterprise MCP gateways exist |
| [Invariant Guardrails](https://github.com/invariantlabs-ai/invariant) | Rule-based MCP/LLM proxy | Tool-flow policy exists |
| Native controls (Claude Code sandbox and managed settings, Codex sandbox) | OS-level sandboxes, managed policy | Don't rebuild sandboxing |

### Where AgentGate is different

Not differentiators: blocking `rm -rf`, Slack approval, dashboards, YAML policy, prompt-injection detection.

**Our differentiators:**

1. **Credential isolation** — the agent never holds the privileged credential; only the executor does.
2. **Exact approval binding** — approval applies to one canonical operation digest (SQL, parameters, target, policy version, limits, expiry). Any change invalidates it.
3. **Single-use execution authority** — an approval is consumed atomically; replays fail.
4. **Execution under limits** — transactions, timeouts and affected-row ceilings enforced by the executor.
5. **Verifiable receipts** — every request, decision and outcome recorded with evidence.

---

## 6. Current state (what exists today)

Verified on `main` at commit `2bddc0b`: **1,709 package tests + 369 dashboard tests pass** (Node 22).

### Working

- npm package [`agentgate-guard@0.1.0`](https://www.npmjs.com/package/agentgate-guard) (executable `agentgate`).
- Claude Code `PreToolUse` hook.
- Strict `agentgate.yaml` validation (unknown keys rejected, bounded limits).
- SQL analysis via `node-sql-parser` with conservative fallbacks (DROP, TRUNCATE, unfiltered DELETE/UPDATE, CTE writes).
- Shell, secrets and rule-pack checks.
- ALLOW / ASK / BLOCK decisions.
- Remote approval polling with expiry and race-safe conditional updates.
- Password-protected dashboard (HMAC session), same-origin decision API.
- Slack signature verification and message refresh code.
- Private dashboard reads (no anon/authenticated Supabase access).
- Prototype deployment: https://agentgate-kku3.vercel.app

### Not secure for the gateway vision

| Gap | Why it matters |
|---|---|
| Agent-side database MCP holds the DB URL | Credentials live in the agent environment |
| Approval not bound to execution | Executed operation can differ from approved |
| Shared project key + local `$USER` | Requester identity is weak |
| Shared dashboard password; Slack users not authorized | Reviewer identity is weak; no self-approval prevention |
| One project per deployment | No real project isolation |
| Event + approval inserted separately | Non-atomic records |
| Hooks as enforcement | Bypassable |
| `node-sql-parser`, regex `isWriteSql` | Not PostgreSQL-native |
| Some failures fall back to local `ask` | Gateway must fail closed |
| No executor, no credential store, no receipts | Core gateway missing |

---

## 7. Target architecture

A **modular monolith plus an isolated executor**. No premature microservices.

```text
Developer / agent sandbox
┌───────────────────────────────┐
│ Claude Code                   │
│   ▼ MCP (stdio)               │
│ AgentGate MCP client          │
│  - gateway token only         │
│  - NO database credentials    │
└──────────────┬────────────────┘
               │ HTTPS
               ▼
AgentGate control plane
┌───────────────────────────────┐
│ Authentication & projects     │
│ Operation validation          │
│ Deterministic policy          │
│ Approval binding              │
│ Reviewer API (dashboard/Slack)│
│ Audit records                 │
└──────────────┬────────────────┘
               ▼
AgentGate state database (operation ledger)
               │ claim approved work
               ▼
Isolated executor
┌───────────────────────────────┐
│ Credential provider           │
│ Binding re-verification       │
│ PostgreSQL adapter            │
│ Transaction & limits          │
└──────────────┬────────────────┘
               │ private network
               ▼
Protected PostgreSQL
```

### Trust boundaries

- **Untrusted:** the AI agent, prompts, repository content, MCP client, developer workstation, requested SQL.
- **Partially trusted:** authenticated requester, Slack callbacks (after signature and identity mapping), reviewer browser session.
- **Trusted and critical:** control-plane authorization, policy versions, state database, executor, credential provider.
- **External authority:** PostgreSQL role permissions remain authoritative.

### Credential isolation rules

- Agent and MCP client hold only an AgentGate request token.
- Only the executor can use protected credentials.
- Agent network cannot reach the protected database.
- Control plane cannot read target credentials.
- Executor database role is least privilege.

AgentGate cannot stop a human from separately giving an agent another credential. Setup diagnostics should detect obvious cases.

### Lifecycles

**Request:**
1. Agent calls AgentGate MCP tool.
2. Control plane authenticates requester and resolves project.
3. Target resource resolved from server-side registry.
4. PostgreSQL adapter validates SQL and parameters.
5. Policy returns `allow`, `deny` or `approval_required`.
6. Operation recorded with canonical digest and fixed expiry.

**Approval:**
`pending_approval` → `approved` | `denied` | `expired` — by an authorized reviewer who is not the requester, bound to the stored digest.

**Execution:**
`approved` → executor atomically claims → re-verifies digest, expiry, policy → consumes approval → executes in a transaction with timeouts and row limits → `succeeded` | `failed` | `outcome_unknown` → bounded result returned to agent.

`outcome_unknown` is never retried automatically for writes.

### Example canonical operation

```json
{
  "version": 1,
  "adapter": "postgres.execute.v1",
  "projectId": "proj_123",
  "requester": "principal:alice",
  "resourceId": "orders-staging",
  "sql": "UPDATE orders SET status = $1 WHERE id = $2",
  "parametersDigest": "sha256:...",
  "limits": { "maxAffectedRows": 1, "statementTimeoutMs": 5000, "lockTimeoutMs": 1000 },
  "policyDigest": "sha256:...",
  "expiresAt": "2026-12-10T10:15:00Z",
  "nonce": "random-unique-value"
}
```

### Deterministic vs AI

Must be deterministic (never AI): authentication, authorization, policy evaluation, approval requirements, approval binding, credential access, execution limits, failure behaviour, audit records. AI may only summarise or explain.

### When AgentGate fails

- Policy, identity or approval failure → **deny, do not execute**.
- Credential unavailable → deny.
- Executor fails mid-execution → use target transaction state; record `failed` or `outcome_unknown`; never assume success.
- Emergency access is a separate human break-glass process, never an agent-accessible bypass.

---

## 8. First MVP: PostgreSQL execution gateway

**Statement:** Claude Code can request supported PostgreSQL operations through AgentGate without receiving database credentials.

### Must support

- Local Docker environment: AgentGate state DB, separate protected PostgreSQL, agent container without route to protected DB, executor with private access.
- AgentGate MCP server with structured tools (`query_postgres`, `request_postgres_change`, `get_operation_status`).
- Single statement, parameterized SQL only.
- Reads: read-only transaction, statement timeout, row and byte limits.
- Writes (`INSERT`/`UPDATE`/`DELETE`): one registered table, parseable, deterministic filter for UPDATE/DELETE, mandatory affected-row ceiling.
- Named reviewers, explicit membership, no self-approval, one approval required for writes.
- Approval bound to canonical digest; fixed expiry; single-use consumption.
- Executor-only credentials; `statement_timeout`, `lock_timeout`; rollback if rows exceed ceiling.
- Audit: requester, reviewer, resource, operation digest, policy digest, decision, attempt, outcome, timestamps.

### Must not support

Arbitrary shell, multiple statements, DDL, `TRUNCATE`, `COPY`, `DO`/`CALL`, transaction control, string interpolation, unsupported syntax, production claims, multi-tenant SaaS, hooks as enforcement, AI authorization, other adapters, secret retrieval, unlimited exports.

Open question: functions in `SELECT` can have side effects — use a function allowlist and a restricted read role.

---

## 9. Reuse, improve, redesign, remove

| Existing | Action |
|---|---|
| SQL parser and classification | **Improve** — move into PostgreSQL adapter, prefer PostgreSQL-native parsing, deny unknown |
| Policy loading/validation | **Improve** — versioned, digestible policy |
| Approval expiry and race handling | **Reuse and extend** — fixed `expires_at`, execution consumption |
| Slack signature verification | **Reuse** — add reviewer identity mapping and authorization |
| Dashboard components | **Improve** — redesign around operation review |
| Tests | **Reuse** — add real-PostgreSQL, adversarial and concurrency tests |
| Generic `Action` hook contract | **Redesign** — typed operation contract |
| Shared project key / password | **Redesign** — scoped identities |
| Events/approvals tables | **Redesign** — operation ledger |
| Supabase/Vercel coupling | **Redesign** — standard PostgreSQL, self-hosted |
| Shell/HTTP/file rule packs | **Keep outside gateway** — optional local hook protection |
| GitHub PR receiver, landing variants | **Defer** — not product priority |
| Hook package | **Keep working** until gateway path is proven |

---

## 10. Five product epics

Tracked on the [project board](https://github.com/users/srimanh/projects/7).

| Epic | Scope |
|---|---|
| [#141 Operation Ledger & Approval Binding](https://github.com/srimanh/agentgate/issues/141) | Operation contract, digest, state machine, approval binding, expiry, single-use claims, audit lifecycle |
| [#142 Identity, Projects & Resource Management](https://github.com/srimanh/agentgate/issues/142) | Projects, principals, memberships, hashed scoped credentials, resource registry |
| [#143 Policy Engine & PostgreSQL Validation](https://github.com/srimanh/agentgate/issues/143) | Versioned policy, PostgreSQL validation, supported subset, parameter validation, limits |
| [#144 Isolated Execution & Credential Security](https://github.com/srimanh/agentgate/issues/144) | Executor, credential provider, transactions, timeouts, row limits, uncertain-outcome handling |
| [#145 Agent Integration, Governance & Audit](https://github.com/srimanh/agentgate/issues/145) | MCP server, Claude Code integration, reviewer dashboard, Slack, receipts, adapter architecture |

### Epic 1 implementation issues (current focus)

| Issue | Objective |
|---|---|
| [#146](https://github.com/srimanh/agentgate/issues/146) | Typed operation contract and canonical SHA-256 digest — **start here** |
| [#147](https://github.com/srimanh/agentgate/issues/147) | Operation ledger schema and state machine |
| [#148](https://github.com/srimanh/agentgate/issues/148) | Bind approvals immutably to digest and expiry |
| [#149](https://github.com/srimanh/agentgate/issues/149) | Atomic single-use claims and execution attempts |
| [#150](https://github.com/srimanh/agentgate/issues/150) | Append-only lifecycle audit records |
| [#151](https://github.com/srimanh/agentgate/issues/151) | Real-PostgreSQL concurrency, replay and tamper tests |

**Why Epic 1 first:** it defines what an operation is, what exactly gets approved, when approval expires and how it is consumed. Starting with MCP or UI would wrap an unsafe approval model; starting with the executor without binding could run something different from what was approved.

---

## 11. Roadmap (ordered, no dates)

### Phase 1 — Foundation
Epic 1 → Epic 2 → Epic 3. Threat model document, operation ledger, identities, PostgreSQL validation.

**Done when:** approval binding invariants pass against real PostgreSQL; no shared key or anonymous reviewer in gateway paths; unsupported SQL denied.

### Phase 2 — Functional product
Epic 4 → Epic 5 (MCP and dashboard review first, Slack after).

**Done when:** Claude Code completes a controlled PostgreSQL read and an approved write through AgentGate only; agent container has no DB credential or route.

### Phase 3 — Security hardening
Adversarial and bypass testing, parser differential tests, race and failure injection, credential-leak scans, external security review, documented limitations.

**Done when:** no known critical bypass in supported path; results and limitations published.

### Phase 4 — Open-source adoption
Docker Compose, `agentgate doctor`, example repository, quickstart, contributor guide, signed releases with npm provenance.

**Done when:** an external user completes setup without private help.

### Later (only after PostgreSQL is secure)
Typed adapters: Terraform saved-plan apply, GitHub deployment/repository operations, CI/CD, cloud infrastructure. OIDC/SSO, tamper-evident receipt chains with external anchoring, multi-team organizations.

---

## 12. Risks

| Risk | Mitigation |
|---|---|
| Agent retains another credential | Network isolation, setup diagnostics |
| SQL parser mismatch | PostgreSQL-native parser, supported subset, deny unknown |
| Function side effects | Function allowlist, restricted roles |
| Executor compromise | Least privilege, isolation, rotation |
| Control-plane compromise | Strong auth, audit, no credentials in control plane |
| Replay / double execution | Atomic single-use consumption |
| Time-of-check vs time-of-use | Execution-time limits and preconditions |
| Crash after target commit | `outcome_unknown`, no automatic write retry |
| Setup complexity hurts adoption | Docker Compose, `doctor`, clear docs |
| Teams prefer read-only agents | Validate demand early |
| Strong incumbents (Bytebase, MCP gateways) | Stay focused on agent credential isolation and exact binding |

---

## 13. Open-source strategy

- MIT licensed, self-hosted first.
- Publish the threat model, limitations and bypass test cases.
- Clear vulnerability reporting via [SECURITY.md](../../SECURITY.md).
- Demo shows: safe read allowed, destructive op denied, change approved, modified op rejected after approval, replay rejected, gateway outage blocks execution.
- Measure honestly: completed installs, repeat use, time to first protected operation, false positives, security fixes, external contributors. Stars are visibility, not proof.

---

## 14. Engineering principles

1. Agents never receive privileged credentials.
2. Rules decide; AI never authorizes.
3. Fail closed.
4. Approval binds to exact operations and is single-use.
5. No arbitrary shell execution through the gateway.
6. One secure adapter before adding more.
7. Working enforcement before UI polish.
8. No security claim without a test proving it.
9. Preserve useful existing code; rewrite only with justification.

---

## 15. Career and learning value

Building this demonstrates: threat modeling, credential isolation, authorization design, transactional state machines, concurrency and race handling, idempotency, protocol/API design (MCP), partial-failure handling, PostgreSQL internals (transactions, locks, timeouts, roles), adversarial testing and self-hosted operations.

Résumé claims must match implementation. After the MVP is genuinely built:

> Built an open-source execution gateway that lets AI coding agents request PostgreSQL changes without access to privileged credentials, using exact single-use approvals, execution limits and auditable receipts.

---

## 16. Immediate next step

Start [#146 — Define typed operation contract and canonical SHA-256 digest](https://github.com/srimanh/agentgate/issues/146) in a new gateway module, without changing the existing hook package.

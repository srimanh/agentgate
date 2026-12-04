# agentgate

Runtime firewall for AI coding agents. Checks every action **before** it runs and decides **allow**, **ask** (human approval) or **block**.

```bash
# From a local tarball (npm pack) or once published to npm
npm install -D --save-exact --ignore-scripts agentgate-guard@0.1.0
npx agentgate init
```

This creates `agentgate.yaml` (default rules) and registers a Claude Code `PreToolUse` hook (`npx agentgate hook`) in `.claude/settings.json` with an explicit `timeout` in seconds (`Math.ceil(approval.timeout_seconds) + 10`, `910` by default in this source tree; published npm `0.1.0` still uses `130` unless policy is explicitly configured). Existing `.claude/settings.json` entries for `agentgate hook` are migrated idempotently when `timeout` is missing, invalid, or lower than the required value, while larger user-configured timeouts and unrelated hooks remain preserved. If `.claude/settings.json` or `agentgate.yaml` already exists with invalid JSON/YAML or an invalid `approval.timeout_seconds`, `init` exits non-zero without modifying files.

### Verify locally without a Claude Code account

```bash
echo '{"session_id":"s1","tool_name":"Bash","tool_input":{"command":"ls -la"}}' | npx --no-install agentgate hook
# -> permissionDecision: "allow"

echo '{"session_id":"s1","tool_name":"Bash","tool_input":{"command":"rm -rf ./tmp"}}' | npx --no-install agentgate hook
# -> permissionDecision: "deny"
```

## Commands

| Command                        | What it does                                    |
| ------------------------------ | ----------------------------------------------- |
| `agentgate init`               | Protect the current repo (idempotent)           |
| `agentgate test "<cmd>"`       | Show the decision for a shell command           |
| `agentgate test --sql "<sql>"` | Show the decision for SQL                       |
| `agentgate hook`               | Used by Claude Code; reads a tool call on stdin |
| `agentgate explain "<cmd>"`    | Explain a verdict: rule, pack, why, safer path  |

## `agentgate explain`

```
agentgate explain [--sql|--shell|--http] [--target <name>] [--json] "<input>"
```

Shows the verdict, the rule (and pack) that decided, why, and a safer alternative when one is known.

```
$ agentgate explain "find . -name '*.log' -delete"
╭────────────────────────────────────────────────────────────────────────╮
│ BLOCK                                                                  │
├────────────────────────────────────────────────────────────────────────┤
│ rule: pack.core.find-delete                                            │
│ pack: core                                                             │
│ why: "find -delete" removes every matched file with no undo            │
│ safer: Run the same find with -print first, then delete specific paths │
│ risk: high                                                             │
╰────────────────────────────────────────────────────────────────────────╯
```

- In a terminal the verdict is coloured (ALLOW green, ASK yellow, BLOCK red). Set `NO_COLOR` to turn colour off.
- When stdout is not a terminal (pipes, CI) it prints plain lines with no box or colour.
- `--json` prints the full explanation object (`decision`, `pack`, `rule`, `reason`, `saferAlternative`).
- Exit code: `0` allow, `2` ask, `1` block. An invalid `agentgate.yaml` prints a clean error and exits `1`.

## What it blocks by default

- `DROP` / `TRUNCATE`, `DELETE` or `UPDATE` without `WHERE`
- `rm -rf` (any flag order, with `sudo`, inside `&&` chains), `git push --force`, `terraform destroy`
- Secrets (`.env`, `*_KEY`, `*_TOKEN`) sent to unknown domains
- The same action repeated more than 20 times in a session

Writes to targets listed in `production_targets` need human approval. For MCP tools the target is the server name from `.mcp.json` (`mcp__<server>__<tool>`), matched case-insensitively; unknown tools and SQL tools whose SQL cannot be read on a production server also ask. For Bash, `psql`/`mysql`/`pg_dump`/`pg_restore` commands are matched when a target name appears in the command (`-h`, `host=`, `PGHOST=`, URLs); this is best effort, since env vars set elsewhere and service files are not resolved.

## AI-era packs

Fifteen opt-in packs for risks that exist because agents now drive real platforms, keys and registries. Enable them in `agentgate.yaml`, e.g. `packs: [core, vibe-platforms, llm-keys]`. List them with `agentgate packs list`. Every rule cites the official docs it was written from (`references` in `src/packs/ai/`).

| Pack                    | Guards against                                                                                                | Incident / risk it addresses                                                                                                                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vibe-platforms`        | Remote resets/deletes on Supabase, Neon, PlanetScale, Railway, Vercel, Firebase; `DISABLE ROW LEVEL SECURITY` | [Replit agent deleted SaaStr's prod DB](https://www.businessinsider.com/replit-ceo-apologizes-ai-coding-tool-delete-company-database-2025-7) · [PocketOS founder reports a Cursor agent deleted its prod DB](https://twitter.com/lifeof_jer/status/2048103471019434248) |
| `llm-keys`              | Literal LLM keys, printing key env vars, `git add .env`, unrestricted Google API keys                         | [$82,314 bill from a leaked Gemini key](https://www.theregister.com/2026/03/03/gemini_api_key_82314_dollar_charge/)                                                                                                                                                     |
| `hallucinated-packages` | `npx -y`, extra package indexes, installs from raw URLs, `--break-system-packages`                            | [Slopsquatting: LLMs hallucinate package names (arXiv 2406.10279)](https://arxiv.org/abs/2406.10279)                                                                                                                                                                    |
| `mcp-poisoning`         | Agent rewriting MCP config, `mcp add`, making repos/gists public, service-role key use                        | [Supabase MCP data leak](https://generalanalysis.com/blog/supabase-mcp-blog) · [GitHub MCP private repo leak](https://invariantlabs.ai/blog/mcp-github-vulnerability)                                                                                                   |
| `cost-runaway`          | Infinite loops calling LLM APIs, GPU instances, >10 replicas, deleting budgets or Lambda caps                 | [$82,314 Gemini bill in 48 hours](https://www.theregister.com/2026/03/03/gemini_api_key_82314_dollar_charge/)                                                                                                                                                           |
| `package-publish`       | `npm publish`/`unpublish`/`deprecate`, PyPI, crates.io and RubyGems publishing                                | Supply-chain blast radius ([npm unpublish policy](https://docs.npmjs.com/policies/unpublish))                                                                                                                                                                           |
| `ci-secrets`            | `gh secret set/delete`, `toJSON(secrets)`, `pull_request_target` workflows, disabling workflows               | [GitHub Actions "pwn requests"](https://securitylab.github.com/resources/github-actions-preventing-pwn-requests/)                                                                                                                                                       |
| `payments`              | Live Stripe keys, refunds/payouts/charges, PayPal payouts                                                     | Agents moving real money ([Stripe API keys](https://docs.stripe.com/keys))                                                                                                                                                                                              |
| `email-messaging`       | SendGrid/Resend/Postmark/Mailgun/Twilio sends, SES/SNS, Slack/Discord posts                                   | Injected agents spamming customers ([OWASP LLM01](https://genai.owasp.org/llmrisk/llm01-prompt-injection/))                                                                                                                                                             |
| `dns-cdn`               | Route 53/Cloud DNS/Cloudflare record or zone deletes, full CDN purges                                         | One DNS change takes the product offline ([Route 53 docs](https://docs.aws.amazon.com/cli/latest/reference/route53/change-resource-record-sets.html))                                                                                                                   |
| `auth-identity`         | Admin IAM grants, access/service-account keys, IdP user deletes, `SUPERUSER`/`BYPASSRLS`                      | [AWS IAM best practices](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html)                                                                                                                                                                          |
| `backups`               | Snapshot/backup deletes, `--skip-final-snapshot`, retention 0, S3 versioning off                              | [PocketOS prod DB deletion (founder's account)](https://twitter.com/lifeof_jer/status/2048103471019434248)                                                                                                                                                              |
| `data-export`           | Uploads to paste/file-drop sites, DB dumps piped to the network, public buckets, `COPY TO`/`OUTFILE`          | [Supabase MCP exfiltration](https://generalanalysis.com/blog/supabase-mcp-blog) · [GitHub MCP exfiltration](https://invariantlabs.ai/blog/mcp-github-vulnerability)                                                                                                     |
| `prompt-injection`      | `curl \| sh`, sending credential files or `env` to the network, secrets/blobs in URL queries                  | [GitHub MCP malicious-issue injection](https://invariantlabs.ai/blog/mcp-github-vulnerability) · [OWASP LLM01](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)                                                                                                 |
| `vector-db`             | Deleting Pinecone/Qdrant/Weaviate/Chroma/Milvus collections, dropping pgvector                                | Re-embedding a corpus costs money and hours ([Pinecone delete_index](https://docs.pinecone.io/reference/api/2025-01/control-plane/delete_index))                                                                                                                        |

## Programmatic use

```ts
import { decide, loadPolicy } from "agentgate";

decide({ tool: "sql", input: "DROP TABLE users", sessionId: "s1", user: "ravi" }, loadPolicy());
// { decision: "block", rule: "sql.no-drop", reason: "DROP table is not allowed", risk: "high" }
```

## Remote human approval polling (`CLI-ASK`)

When `AGENTGATE_API_URL` is configured, `agentgate hook` uses remote approval only for SQL tool calls that ask under `prod.approval` or `sql.drop-index-prod`. Shell calls, unreadable or unverified SQL, and other asks stay local.

- **Environment variables**: set `AGENTGATE_API_URL` (`http:` or `https:`, with HTTPS recommended in production and no embedded URL credentials) and `AGENTGATE_PROJECT_KEY` (sent as `x-agentgate-key`). Never set or expose `SUPABASE_SERVICE_ROLE_KEY` in the CLI environment.
- **Create & poll lifecycle**: sends one `POST /api/approvals` (no automatic retries) and polls `GET /api/approvals/:id` sequentially every `1000 ms` (`POLL_INTERVAL_MS`), using a bounded `5000 ms` per-request timeout (`APPROVAL_REQUEST_TIMEOUT_MS`) separated from best-effort telemetry timeouts (compatible with PR #68 reporting changes).
- **15-minute default migration (source change, not a published release)**: This source tree defaults new policies and the server to `900 s` (15 minutes). Published npm `agentgate-guard@0.1.0` is immutable and still defaults to `120 s`; no version bump or publication is included. Existing installs must explicitly set `approval.timeout_seconds: 900` in their own `agentgate.yaml`, then, after the pinned install above, re-run `npx --no-install agentgate init` to raise the command-hook timeout to at least `910 s`. Set `AGENTGATE_APPROVAL_TIMEOUT_SECONDS=900` on the dashboard server and restart/redeploy it separately. Existing explicit policy values are preserved by init; neither existing user policies nor database/history are migrated. Local policy and server deadlines both apply, so changing only one does not ensure a 15-minute wait. Configured `900 s` and a generated `910 s` host timeout are not proof that a deployed server or real Claude Code host sustains a 900-second approval wait; that requires separate hosted/real-host validation.
- **Deadlines & host timeout compatibility**: AgentGate bounds approval waiting monotonically to the earlier of local `approval.timeout_seconds` (`900 s` default in `agentgate.yaml`, including `POST` latency) and server `expiresAt`, rejecting late approvals as `deny`. To keep the host runner alive past the approval deadline, `agentgate init` sets Claude Code's `PreToolUse` command-hook `"timeout"` (in seconds) to `Math.ceil(approval.timeout_seconds) + 10` (`910 s` default; fractional values round up, e.g. `120.4 s` → `131 s`). `agentgate init` enforces only JavaScript positive finite/safe-integer bounds without imposing an arbitrary policy ceiling (the dashboard API separately limits `AGENTGATE_APPROVAL_TIMEOUT_SECONDS` to `1–86400 s`), which is distinct from any host-side timeout limits Claude Code itself may enforce at runtime. Re-running `agentgate init` upgrades missing, invalid, or smaller timeouts in existing `agentgate hook` entries while preserving larger user-configured timeouts and unrelated hooks; re-run `agentgate init` after increasing `approval.timeout_seconds` so the host timeout grows accordingly. Current [Claude Code hook documentation](https://code.claude.com/docs/en/hooks) specifies a `600 s` default timeout for `command` hooks, though hosts treat hook timeouts as non-blocking unless `"onFailure": "block"` is configured on supported Claude Code versions (`agentgate init` does not add `onFailure` automatically). This `+10 s` margin reduces premature host-termination risk across shorter or custom host limits, but cannot guarantee protection against every process or wrapper failure.
- **HTTP `502` handling**: if `POST /api/approvals` returns `502` with a valid retained `{ id, eventId, status: "pending", expiresAt }` payload, the CLI logs a sanitized warning to `stderr` and polls that same approval ID without retrying `POST`.
- **Duplicate event prevention & audit limits**: General event telemetry omits raw tool input and dynamic decision reasons. The remote approval request records its own audit event; the hook does not send a separate event on that path. If approval creation fails, local review does not guarantee audit delivery.
- **Remote review scope**: Remote approval is limited to supported SQL approval rules for `query` on a configured MCP server, with exactly one string `sql` argument that fits in Slack without truncation or detected redaction. Only enable this for servers where `query` has that contract and targets a fixed database. A configured label identifies the MCP registration, not its underlying endpoint. Eligible SQL is sent to reviewers; do not put credentials or private data in it. Unverified destinations, opaque input, and session-risk signals stay local.
- **Decision mapping & limitations**: `approved` → `allow`; `denied`, `expired`, or deadline expiration → `deny`. If the API is unconfigured, misconfigured, or unreachable before the deadline, the CLI falls back to local `ask` (`permissionDecision: "ask"`), delegating confirmation to the host tool rather than enforcing mandatory remote approval. End-to-end live Slack approvals still await Issues #32/#33 (`SLK-1`/`SLK-2`).

```bash
# Simulated PreToolUse check for a production SQL write (payload is never executed)
echo '{"session_id":"s1","tool_name":"mcp__prod-db__query","tool_input":{"sql":"DELETE FROM users WHERE id = 1"}}' | npx --no-install agentgate hook
```

## Design

Rules decide; AI only explains. On any internal error AgentGate asks a human; it never silently allows.

## Hook Performance & Resilience

- **Lazy SQL parser loading**: `node-sql-parser` is loaded lazily via `createRequire` only when SQL inspection runs, avoiding ~191 ms of startup cost on shell, file, and HTTP hook checks while still failing safe (`ask`) if the parser fails to load.
- **Stdout-first reporting & bounded timeout**: `agentgate hook` writes the PreToolUse JSON decision to `stdout` before awaiting best-effort `POST /api/events` telemetry (`REPORT_TIMEOUT_MS = 400` ms, lowered from 1500 ms). Callers reading `stdout` receive the decision immediately (`~224 ms` subprocess `stdout` time in local Linux testing) while process exit waits at most the bounded timeout window for telemetry to flush (`~647 ms` total on a hanging endpoint). Requests taking longer than 400 ms (e.g., slow networks or cold TLS handshakes) are aborted and dropped cleanly without altering `allow`, `ask`, or `block` decisions.
- **Benchmarking (`scripts/bench-hook.mjs`)**: Run `npm run build -w agentgate && node ../../scripts/bench-hook.mjs` from `packages/agentgate` (or `node scripts/bench-hook.mjs` from repo root) to measure 50 sequential built-CLI subprocess runs using `performance.now()` and nearest-rank `p95`. Note that empty Node.js subprocess spawn on the test host (`v22.22.1`, Linux x64) already measures `152.51–177.29 ms` avg (`210.37–257.85 ms` p95); lazy-loading improved safe Bash CLI latency from `485.25 ms` avg (`596.45 ms` p95) to `258.64 ms` avg (`348.65 ms` p95), whereas in-process `evaluateHook()` runs in `21.24 ms` cold and `1.48 ms` warm avg.

MIT licensed.

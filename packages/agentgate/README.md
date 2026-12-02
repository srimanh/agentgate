# agentgate

Runtime firewall for AI coding agents. Checks every action **before** it runs and decides **allow**, **ask** (human approval) or **block**.

```bash
# From a local tarball (npm pack) or once published to npm
npm install -D ./agentgate-0.1.0.tgz   # or: npx agentgate init
npx --no-install agentgate init
```

This creates `agentgate.yaml` (default rules) and registers a Claude Code `PreToolUse` hook (`npx agentgate hook`) in `.claude/settings.json` with an explicit `timeout` in seconds (`Math.ceil(approval.timeout_seconds) + 10`, `130` by default). Existing `.claude/settings.json` entries for `agentgate hook` are migrated idempotently when `timeout` is missing, invalid, or lower than the required value, while larger user-configured timeouts and unrelated hooks remain preserved. If `.claude/settings.json` or `agentgate.yaml` already exists with invalid JSON/YAML or an invalid `approval.timeout_seconds`, `init` exits non-zero without modifying files.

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

## Programmatic use

```ts
import { decide, loadPolicy } from "agentgate";

decide({ tool: "sql", input: "DROP TABLE users", sessionId: "s1", user: "ravi" }, loadPolicy());
// { decision: "block", rule: "sql.no-drop", reason: "DROP table is not allowed", risk: "high" }
```

## Remote human approval polling (`CLI-ASK`)

When `agentgate hook` returns `ask` on a guarded action (for example a write to a server in `production_targets`, excluding internal `agentgate.error` or unknown-tool fallbacks) and `AGENTGATE_API_URL` is configured:

- **Environment variables**: set `AGENTGATE_API_URL` (`http:` or `https:`, with HTTPS recommended in production and no embedded URL credentials) and `AGENTGATE_PROJECT_KEY` (sent as `x-agentgate-key`). Never set or expose `SUPABASE_SERVICE_ROLE_KEY` in the CLI environment.
- **Create & poll lifecycle**: sends one `POST /api/approvals` (no automatic retries) and polls `GET /api/approvals/:id` sequentially every `1000 ms` (`POLL_INTERVAL_MS`), using a bounded `5000 ms` per-request timeout (`APPROVAL_REQUEST_TIMEOUT_MS`) separated from best-effort telemetry timeouts (compatible with PR #68 reporting changes).
- **Deadlines & host timeout compatibility**: AgentGate bounds approval waiting monotonically to the earlier of local `approval.timeout_seconds` (`120 s` default in `agentgate.yaml`, including `POST` latency) and server `expiresAt`, rejecting late approvals as `deny`. To keep the host runner alive past the approval deadline, `agentgate init` sets Claude Code's `PreToolUse` command-hook `"timeout"` (in seconds) to `Math.ceil(approval.timeout_seconds) + 10` (`130 s` default; fractional values round up, e.g. `120.4 s` → `131 s`). `agentgate init` enforces only JavaScript positive finite/safe-integer bounds without imposing an arbitrary policy ceiling (the dashboard API separately limits `AGENTGATE_APPROVAL_TIMEOUT_SECONDS` to `1–86400 s`), which is distinct from any host-side timeout limits Claude Code itself may enforce at runtime. Re-running `agentgate init` upgrades missing, invalid, or smaller timeouts in existing `agentgate hook` entries while preserving larger user-configured timeouts and unrelated hooks; re-run `agentgate init` after increasing `approval.timeout_seconds` so the host timeout grows accordingly. Current [Claude Code hook documentation](https://code.claude.com/docs/en/hooks) specifies a `600 s` default timeout for `command` hooks, though hosts treat hook timeouts as non-blocking unless `"onFailure": "block"` is configured on supported Claude Code versions (`agentgate init` does not add `onFailure` automatically). This `+10 s` margin reduces premature host-termination risk across shorter or custom host limits, but cannot guarantee protection against every process or wrapper failure.
- **HTTP `502` handling**: if `POST /api/approvals` returns `502` with a valid retained `{ id, eventId, status: "pending", expiresAt }` payload, the CLI logs a sanitized warning to `stderr` and polls that same approval ID without retrying `POST`.
- **Duplicate event prevention & audit limits**: skips `POST /api/events` whenever `AGENTGATE_API_URL` is configured on a guarded `ask` (including invalid URLs or missing keys before `POST` runs, so fallback `ask` does not guarantee remote audit delivery).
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

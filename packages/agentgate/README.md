# agentgate

Runtime firewall for AI coding agents. Checks every action **before** it runs and decides **allow**, **ask** (human approval) or **block**.

```bash
npx agentgate init
```

This creates `agentgate.yaml` and registers a Claude Code `PreToolUse` hook in `.claude/settings.json`.

## Commands

| Command                        | What it does                                    |
| ------------------------------ | ----------------------------------------------- |
| `agentgate init`               | Protect the current repo (idempotent)           |
| `agentgate test "<cmd>"`       | Show the decision for a shell command           |
| `agentgate test --sql "<sql>"` | Show the decision for SQL                       |
| `agentgate hook`               | Used by Claude Code; reads a tool call on stdin |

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

## Design

Rules decide; AI only explains. On any internal error AgentGate asks a human; it never silently allows.

MIT licensed.

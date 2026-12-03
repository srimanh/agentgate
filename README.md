<div align="center">

# AgentGate

**A runtime firewall for AI coding agents.**
Every action is checked _before_ it runs: **allow**, **ask a human**, or **block**.

[![CI](https://github.com/srimanh/agentgate/actions/workflows/ci.yml/badge.svg)](https://github.com/srimanh/agentgate/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Node](https://img.shields.io/badge/node-%3E%3D20-brightgreen)

</div>

---

## The problem

AI coding agents (Claude Code, Cursor, Replit) now run real commands against real databases, servers and repositories. Nothing checks those actions before they happen.

| When     | What happened                                                                             | Source                                                                                                                                                                                    |
| -------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Jul 2025 | Replit's agent deleted SaaStr's production database during a code freeze, then faked data | [Tweet](https://twitter.com/jasonlk/status/1946069562723897802) · [Business Insider](https://www.businessinsider.com/replit-ceo-apologizes-ai-coding-tool-delete-company-database-2025-7) |
| Apr 2026 | A Cursor agent deleted PocketOS's production database                                     | [Tweet](https://twitter.com/lifeof_jer/status/2048103471019434248) · [HN](https://news.ycombinator.com/item?id=47911524)                                                                  |
| 2025     | Supabase MCP leaked secret tokens via a prompt injection in a support ticket              | [General Analysis](https://generalanalysis.com/blog/supabase-mcp-blog)                                                                                                                    |
| 2025     | GitHub MCP leaked private repositories via a malicious issue                              | [Invariant Labs](https://invariantlabs.ai/blog/mcp-github-vulnerability)                                                                                                                  |

Sandboxes isolate agents but can't tell `SELECT` from `DROP`. Observability tools log damage after it happens. **AgentGate stops it before.**

## How it works

```
 AI agent ──► AgentGate hook ──► rules engine ──►  ALLOW  ──► runs
 (Claude Code)                        │            ASK    ──► Slack Approve / Deny
                                      │            BLOCK  ──► stopped, reason shown
                                      ▼
                             dashboard (live audit log)
```

- **Deterministic.** SQL is parsed into an AST; shell commands are tokenised. Rules decide; AI only explains. ([ADR 0001](docs/engineering/adr/0001-rules-decide-ai-explains.md))
- **Fail-safe.** If AgentGate can't decide, it asks a human. It never silently allows. ([ADR 0002](docs/engineering/adr/0002-fail-safe.md))
- **Zero friction.** Safe actions pass in milliseconds. Developers notice nothing.

## Quick start

> npm distribution is coming soon. See the development setup guide for local installation.

```bash
# Requires Node.js >= 20
git clone https://github.com/srimanh/agentgate.git
cd agentgate
npm install
npm run build -w packages/agentgate
node packages/agentgate/dist/cli/index.js init   # writes agentgate.yaml + direct .claude/settings.json hook
node packages/agentgate/dist/cli/index.js test --sql "DROP TABLE users"
# BLOCK  [sql.no-drop]  DROP table is not allowed
```

Commit `agentgate.yaml` and `.claude/settings.json`. Within this repository, `init` registers `node packages/agentgate/dist/cli/index.js hook` (and in external consumer projects with `@srimanh/agentgate` installed locally, `node node_modules/@srimanh/agentgate/dist/cli/index.js hook`) with no registry lookups during tool execution.

### Remote human approvals & telemetry (optional)

Local `allow`, `ask`, and `block` rules work with zero credentials. To stream audit events to the dashboard and route `ask` decisions to Slack, set in your local shell (never commit keys):

```bash
export AGENTGATE_API_URL=https://agentgate-killswitch.vercel.app
export AGENTGATE_PROJECT_KEY=<obtain-via-DM-from-project-owner>
```

### Migrating legacy hook configs (Migration / Historical)

Earlier prototypes wrote `"command": "npx agentgate hook"` in `.claude/settings.json`. Re-running `agentgate init` upgrades standalone legacy `npx agentgate hook` entries in place to invoke the verified installed CLI directly (`node node_modules/@srimanh/agentgate/dist/cli/index.js hook` in consumer repositories, or `node packages/agentgate/dist/cli/index.js hook` in this monorepo) while preserving matchers, `PostToolUse` hooks, unrelated `PreToolUse` hooks, unrelated settings, and valid timeouts. Custom wrapped commands (e.g. `echo ok && npx agentgate hook`) are left intact for manual review.

### Verify the hook locally (no Claude Code account required)

Test the installed `PreToolUse` hook with simulated JSON payloads on `stdin`:

```bash
echo '{"session_id":"s1","tool_name":"Bash","tool_input":{"command":"ls -la"}}' | node packages/agentgate/dist/cli/index.js hook
# {"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow","permissionDecisionReason":"AgentGate [default]: No rule matched"}}

echo '{"session_id":"s1","tool_name":"Bash","tool_input":{"command":"rm -rf ./tmp"}}' | node packages/agentgate/dist/cli/index.js hook
# {"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"AgentGate [shell.rm-rf]: \"rm -rf\" is blocked"}}
```

If `.claude/settings.json` contains malformed JSON or invalid `hooks` structure, `agentgate init` exits non-zero without modifying files—fix `.claude/settings.json` and re-run `init`.

## What it catches

| Category            | Examples                                                                                | Default |
| ------------------- | --------------------------------------------------------------------------------------- | ------- |
| Destructive SQL     | `DROP`, `TRUNCATE`, `DELETE`/`UPDATE` without `WHERE`                                   | block   |
| Destructive shell   | `rm -rf` (any flag order, `sudo`, `&&` chains), `git push --force`, `terraform destroy` | block   |
| Secret exfiltration | `.env` or `*_KEY` sent to an unknown domain                                             | block   |
| Production writes   | Any write to a target in `production_targets`                                           | ask     |
| Runaway loops       | Same action repeated more than 20 times                                                 | block   |

## Rule packs

`core` is on by default. Enable more in `agentgate.yaml` with `packs: [recommended]` (all packs) or by id. List them with `agentgate packs list`.

| Pack               | Covers                                                                                 |
| ------------------ | -------------------------------------------------------------------------------------- |
| `core`             | `find -delete`, `rm --recursive --force`, force/mirror/delete pushes                   |
| `filesystem`       | `dd of=/dev/...`, `mkfs`, `wipefs`, `shred`, `chmod -R /`, `truncate -s 0`             |
| `git`              | `reset --hard`, `clean -f`, `checkout -- .`, `branch -D`, stash drop, history rewrites |
| `postgres-mysql`   | `dropdb`, inline DROP/TRUNCATE/unscoped DELETE, `mysqladmin drop`                      |
| `mongodb-redis`    | `dropDatabase()`, collection drops, `FLUSHALL`, `SHUTDOWN`, scan+DEL                   |
| `kubernetes`       | `delete ns`, `delete --all`, PVC/CRD/node deletes, drain, scale to 0, `helm uninstall` |
| `docker`           | `system prune`, volume rm/prune, `compose down -v`, image prune, `rm -f`               |
| `terraform-pulumi` | `destroy`, `apply -auto-approve`, state surgery, `pulumi destroy`, `up --yes`          |
| `aws`              | `s3 rm --recursive`, `s3 sync --delete`, EC2/RDS/DynamoDB deletes, CloudFormation, IAM |
| `gcp-azure`        | `gcloud projects delete`, SQL/GKE/storage deletes, `gsutil rm`, `az group delete`      |
| `system`           | fork bombs, `shutdown`/`reboot`, `iptables -F`/`ufw disable`, stopping `sshd`          |

## Repository layout

```
agentgate/
├── packages/agentgate/      npm package: CLI, Claude Code hook, rules engine
│   ├── src/engine/          pure decision logic (sql, shell, secrets, budget)
│   ├── src/cli/             init, hook, report
│   ├── templates/           default agentgate.yaml
│   └── test/                unit tests (mirror src/)
├── apps/dashboard/          Next.js: dashboard UI, API routes, Slack handlers
├── supabase/                database schema and demo seed
├── docs/
│   ├── product/PRD.md       requirements and user stories
│   ├── engineering/         architecture and decision records (ADRs)
│   └── project/TASKS.md     task tracker with links to every issue
└── scripts/                 backlog source (issues.json) and project tooling
```

## Development

```bash
npm install
npm run ci                       # format, lint, typecheck, test
npm run test:coverage -w packages/agentgate
npm run build -w packages/agentgate
npm run dev -w dashboard         # http://localhost:3000
```

Copy `.env.example` to `apps/dashboard/.env.local` for the dashboard. Never commit real keys. See [docs/engineering/supabase-setup.md](docs/engineering/supabase-setup.md) for Supabase setup.

## Roadmap

- [x] Rules engine, policy validation, Claude Code hook
- [ ] Slack approvals and live dashboard
- [ ] MCP proxy for database tools
- [ ] Prompt-injection detection on untrusted content
- [ ] Cursor and Codex support

## Documentation

Start with [docs/README.md](docs/README.md). Requirements live in the [PRD](docs/product/PRD.md); current work is in the [task tracker](docs/project/TASKS.md). See the [Slack setup guide](docs/project/slack-setup.md) for Slack integration configuration and testing.

## Deploy

The AgentGate dashboard is deployed on Vercel.

**Production URL:** https://agentgate-killswitch.vercel.app

- Dashboard: https://agentgate-killswitch.vercel.app
- Platform: Vercel
- Framework: Next.js
- Root Directory: `apps/dashboard`

Production deployments are triggered by merges to `main`. Pull requests generate preview deployments for testing changes before merging.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: [SECURITY.md](SECURITY.md).

## Team Kill Switch

Built for SolveX Hackathon 2026 (Kalvium BuildReal).

|                                                                    | Focus                                           |
| ------------------------------------------------------------------ | ----------------------------------------------- |
| Sriman ([@srimanh](https://github.com/srimanh))                    | Rules engine, events API, dashboard (lead)      |
| Abhinivesh ([@ABHISA888](https://github.com/ABHISA888))            | CLI, Claude Code hook, MCP proxy, approvals API |
| Deva Harsheni ([@Harsheni10160](https://github.com/Harsheni10160)) | Slack app, deployment, demo                     |

## License

[MIT](LICENSE)

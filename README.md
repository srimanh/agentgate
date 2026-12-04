<div align="center">

# AgentGate

**A runtime firewall for AI coding agents.**
Every action is checked _before_ it runs: **allow**, **ask a human**, or **block**.

[![CI](https://github.com/srimanh/agentgate/actions/workflows/ci.yml/badge.svg)](https://github.com/srimanh/agentgate/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/agentgate-guard)](https://www.npmjs.com/package/agentgate-guard)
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

## Published npm version

**Latest published version: [`agentgate-guard@0.1.0`](https://www.npmjs.com/package/agentgate-guard/v/0.1.0).** Install the package named `agentgate-guard`; its executable is named `agentgate`.

GitHub `main`, the dashboard deployment and npm releases are separate. New fixes merged into `main` do **not** automatically update npm `0.1.0`. A new tested package version must be published to distribute those fixes.

- **Live website:** https://agentgate-kku3.vercel.app
- **Team setup and technical guide:** [preparation.md](preparation.md)

### Approval timeout defaults

Current source defaults new policies and the server to **900 seconds (15 minutes)**. Published npm `agentgate-guard@0.1.0` still defaults to **120 seconds**. After the pinned install below, set `approval.timeout_seconds: 900` in your repository policy, rerun `npx --no-install agentgate init`, and separately set server `AGENTGATE_APPROVAL_TIMEOUT_SECONDS=900` followed by a restart/redeploy. Existing policies are not overwritten. See [migration and host-timeout limits](packages/agentgate/README.md#remote-human-approval-polling-cli-ask). These settings alone do not prove that every real agent host sustains a 900-second wait.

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

```bash
npm install -D --save-exact --ignore-scripts agentgate-guard@0.1.0
npx --no-install agentgate init   # writes agentgate.yaml + .claude/settings.json hook
npx --no-install agentgate test --sql "DROP TABLE users"
# BLOCK  [sql.no-drop]  DROP table is not allowed
```

Commit `agentgate.yaml`, `.claude/settings.json`, your package manifest and lockfile. Each developer must install dependencies, configure the host environment and verify the hook actually runs. Pulling the repository alone does not activate protection.

### Verify the hook locally (no Claude Code account required)

Test the installed `PreToolUse` hook with simulated JSON payloads on `stdin`:

```bash
echo '{"session_id":"s1","tool_name":"Bash","tool_input":{"command":"ls -la"}}' | npx --no-install agentgate hook
# {"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow","permissionDecisionReason":"AgentGate [default]: No rule matched"}}

echo '{"session_id":"s1","tool_name":"Bash","tool_input":{"command":"rm -rf ./tmp"}}' | npx --no-install agentgate hook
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
npm run test:coverage -w agentgate
npm run dev -w dashboard         # http://localhost:3000
```

Copy `.env.example` to `apps/dashboard/.env.local` for the dashboard. Never commit real keys. See [docs/engineering/supabase-setup.md](docs/engineering/supabase-setup.md) for Supabase setup.

## Current status and roadmap

- [x] Rules engine, policy validation and Claude Code hook
- [x] Authenticated live dashboard and dashboard approval decisions
- [x] Slack integration code; workspace setup required (Slack is not configured on the judge deployment)
- [ ] Publish a new npm version containing the later `main` fixes
- [ ] Finish persistent loop-counter and prompt-injection hook integration
- [ ] Verify real-host timeout and live Slack approval paths end to end
- [ ] Organization membership, individual reviewer roles and scoped project keys
- [ ] Expand verified host and MCP proxy coverage, including Cursor and Codex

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

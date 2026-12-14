<div align="center">

# AgentGate

**An open-source, self-hosted secure execution gateway for AI agents.**

AI agents request. AgentGate authorizes. Trusted executors execute. Privileged credentials never enter the agent environment.

[![CI](https://github.com/srimanh/agentgate/actions/workflows/ci.yml/badge.svg)](https://github.com/srimanh/agentgate/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/agentgate-guard)](https://www.npmjs.com/package/agentgate-guard)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Node](https://img.shields.io/badge/node-%3E%3D20-brightgreen)

</div>

---

> **Project status:** AgentGate is moving from a hook-based policy prototype to a secure execution gateway. The gateway, isolated executor and credential protection are **not implemented yet**. Do not use AgentGate as a production security boundary.

## The problem

AI coding agents increasingly need to help with privileged engineering work: database changes, repository administration, deployments and infrastructure. Giving agents direct production credentials creates risk. Hooks and prompts can help, but they do not remove a credential already available to the agent.

| When     | Event                                                                                                      | Source                                                                                     |
| -------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Jul 2025 | The Register reported that Replit's service deleted a user's production database; rollback later succeeded | [The Register](https://www.theregister.com/2025/07/21/replit_saastr_vibe_coding_incident/) |
| May 2025 | Research demonstration: GitHub MCP prompt injection exposed private repository data                        | [Invariant Labs](https://invariantlabs.ai/blog/mcp-github-vulnerability)                   |
| Jul 2025 | Research demonstration: privileged Supabase MCP access leaked dummy private data                           | [General Analysis](https://generalanalysis.com/blog/supabase-mcp-blog)                     |

## Product vision

AgentGate will sit between AI agents and protected engineering systems. It will authenticate requests, validate typed operations, enforce deterministic policy, obtain human approval when required, and send authorized work to isolated executors that hold credentials.

```text
AI agent ──structured request──► AgentGate control plane
                                  │ identity, policy and approval
                                  ▼
                           operation ledger
                                  │ exact approved operation
                                  ▼
                         isolated trusted executor ──► protected system
```

### Five product capabilities

1. **Operation ledger and approval binding** — exact operation digests, immutable approval, expiry and single-use execution authority.
2. **Identity, projects and resources** — scoped requesters, reviewers and protected resource registration.
3. **Policy and PostgreSQL validation** — deterministic validation, supported SQL subset and execution limits.
4. **Isolated execution and credential security** — executor-only credentials, bounded transactions and failure recovery.
5. **Agent integration, governance and audit** — MCP integration, reviewer interfaces, Slack approval and receipts.

### First MVP: PostgreSQL execution gateway

The first implementation will let an MCP client request supported PostgreSQL operations without receiving database credentials. Sensitive operations will require authorized approval bound to the exact request, target, limits and expiry. An isolated executor will execute approved operations and record outcomes.

Development begins with [Epic 1: Operation Ledger & Approval Binding](https://github.com/srimanh/agentgate/issues/141). Track all work in the [project board](https://github.com/users/srimanh/projects/7). Full context: [Master Plan](docs/product/MASTER-PLAN.md).

## What works today

The current package and dashboard are a **local-hook policy prototype**:

- Claude Code `PreToolUse` hook integration.
- Strict `agentgate.yaml` validation.
- Deterministic SQL, shell, secret and rule-pack checks.
- ALLOW / ASK / BLOCK decisions.
- Remote approval polling for eligible hook requests.
- Password-protected dashboard and Slack integration code.

Current approvals are **not** bound to execution, and the target system is still executed by the agent host or its tools. The current hook is useful local protection, not the future gateway boundary.

## Published npm version

**Latest published version: [`agentgate-guard@0.1.0`](https://www.npmjs.com/package/agentgate-guard/v/0.1.0).** Install the package named `agentgate-guard`; its executable is named `agentgate`.

GitHub `main`, the dashboard deployment and npm releases are separate. New fixes merged into `main` do **not** automatically update npm `0.1.0`. A new tested package version must be published to distribute those fixes.

- **Live website:** https://agentgate-kku3.vercel.app
- **Team setup and technical guide:** [preparation.md](preparation.md)

### Approval timeout defaults

Current source defaults new policies and the server to **900 seconds (15 minutes)**. Published npm `agentgate-guard@0.1.0` still defaults to **120 seconds**. After the pinned install below, set `approval.timeout_seconds: 900` in your repository policy, rerun `npx --no-install agentgate init`, and separately set server `AGENTGATE_APPROVAL_TIMEOUT_SECONDS=900` followed by a restart/redeploy. Existing policies are not overwritten. See [migration and host-timeout limits](packages/agentgate/README.md#remote-human-approval-polling-cli-ask). These settings alone do not prove that every real agent host sustains a 900-second wait.

## Current hook prototype

```
 AI agent ──► AgentGate hook ──► rules engine ──►  ALLOW  ──► runs
 (Claude Code)                        │            ASK    ──► Slack Approve / Deny
                                      │            BLOCK  ──► stopped, reason shown
                                      ▼
                             dashboard (live audit log)
```

- **Deterministic.** SQL is parsed into an AST; shell commands are tokenised. Rules decide; AI only explains. ([ADR 0001](docs/engineering/adr/0001-rules-decide-ai-explains.md))
- **Fail-safe.** If AgentGate can't decide, it asks a human. It never silently allows. ([ADR 0002](docs/engineering/adr/0002-fail-safe.md))
- **Not an execution boundary.** The host still executes allowed actions; hooks can be misconfigured or bypassed.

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

## Prototype rule coverage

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

## Security model and limitations

**Target security property:** protected credentials exist only in isolated executors, never in the agent environment.

Current status:

- No AgentGate executor or credential provider exists yet.
- Current approvals do not prove the executed operation matches what was approved.
- Hook protection can be bypassed by unsupported tools or direct credentials.
- Dashboard access uses a shared deployment password, not individual reviewer accounts.
- CLI authentication uses a shared deployment key.
- AI models must never make authorization decisions.

## Roadmap

- **Now:** Epic 1 — operation ledger and approval binding.
- **Next:** identity/project resources, deterministic PostgreSQL policy and isolated execution.
- **Then:** AgentGate MCP integration, reviewer interfaces, Slack approval and receipts.
- **Later:** typed adapters for GitHub, CI/CD, cloud infrastructure and other privileged systems—only after PostgreSQL is secure.

## Documentation

Start with [docs/README.md](docs/README.md). Requirements live in the [PRD](docs/product/PRD.md); current work is in the [task tracker](docs/project/TASKS.md). See the [Slack setup guide](docs/project/slack-setup.md) for Slack integration configuration and testing.

## Current prototype deployment

A hackathon prototype dashboard is deployed at https://agentgate-kku3.vercel.app. It demonstrates the current hook and approval workflow only. It is not a secure execution gateway deployment.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Start with the ready Epic 1 issues; security-sensitive changes need tests for failure, replay and concurrency behaviour. Security issues: [SECURITY.md](SECURITY.md).

## Team Kill Switch

Built for SolveX Hackathon 2026 (Kalvium BuildReal).

|                                                                    | Focus                                           |
| ------------------------------------------------------------------ | ----------------------------------------------- |
| Sriman ([@srimanh](https://github.com/srimanh))                    | Rules engine, events API, dashboard (lead)      |
| Abhinivesh ([@ABHISA888](https://github.com/ABHISA888))            | CLI, Claude Code hook, MCP proxy, approvals API |
| Deva Harsheni ([@Harsheni10160](https://github.com/Harsheni10160)) | Slack app, deployment, demo                     |

## License

[MIT](LICENSE)

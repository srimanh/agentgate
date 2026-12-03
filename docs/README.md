# Documentation

| Folder | Contents | Audience |
|---|---|---|
| [`product/`](product/) | [PRD](product/PRD.md): problem, users, requirements, metrics | Everyone |
| [`engineering/`](engineering/) | [Architecture](engineering/architecture.md), [approval contract](engineering/approval-contract.md), [decision records](engineering/adr/), [demo database](engineering/demo-database.md), [Supabase setup](engineering/supabase-setup.md), and [Supabase verification](engineering/supabase-verification.md) | Contributors |
| [`project/`](project/) | [Task tracker](project/TASKS.md) and [learning plan](project/LEARNING-PLAN.md), [Day 1 report](project/DAY-1-REPORT.md), [Day 2 plan](project/DAY-2-PLAN.md), and [dogfooding guide](project/DOGFOODING.md) | Team |

## Reading order for new contributors

1. [Root README](../README.md): what AgentGate is and how to run it
2. [PRD](product/PRD.md): why it exists and what we are building
3. [Architecture](engineering/architecture.md): how the pieces fit
4. [ADRs](engineering/adr/): why key decisions were made
5. [CONTRIBUTING](../CONTRIBUTING.md): how to open a pull request

## Conventions

- Product decisions go in the PRD. Engineering decisions get a new ADR (`NNNN-title.md`, never edited after acceptance; supersede instead).
- `project/TASKS.md` is generated. Run `node scripts/generate-tasks.mjs` after changing `scripts/issues.json`.

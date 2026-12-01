# Contributing

## Setup

```bash
npm install        # also enables the pre-commit hook
npm run ci
```

## Flow

1. Pick the next issue from your section of [`docs/project/TASKS.md`](docs/project/TASKS.md). Read its acceptance criteria and test plan.
2. Branch from an up-to-date `main`: `feat/<story-id>-short-name` (e.g. `feat/eng-2-tautological-where`). Fixes: `fix/...`, docs: `docs/...`.
3. Small commits using [Conventional Commits](https://www.conventionalcommits.org): `feat(engine): block UPDATE without WHERE`.
4. Run `npm run ci` locally before pushing.
5. Open a PR with `Closes #<n>`. CI must be green. One approval from a code owner.
6. **Squash merge.** Delete the branch.

## Rules

- **One story per PR.** Under ~300 changed lines where possible.
- **Tests with every engine change.** Coverage gate: 85% lines.
- **Never commit secrets.** Use `.env` (git-ignored). `.env.example` lists the names only.
- **Shared contract** (`packages/agentgate/src/types.ts`, `supabase/schema.sql`) changes need agreement from the whole team.
- **Fail safe.** If AgentGate can't decide, it must `ask`, never `allow`.
- **Rules decide, AI explains.** An LLM must never change a decision.

## Review SLA

Reviews within 2 hours, 10 AM–10 PM. Check-ins at 10 AM and 9 PM.
Feature freeze: **3 Dec, 6 PM**. After that, bug fixes only.

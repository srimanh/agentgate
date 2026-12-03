# Scripts

Project tooling. Requires the GitHub CLI (`gh`) authenticated with access to the repository.

| Script               | Purpose                                                               |
| -------------------- | --------------------------------------------------------------------- |
| `issues.json`        | Source of truth for the backlog: one entry per user story             |
| `create-issues.mjs`  | Creates labels, milestones and issues from `issues.json`              |
| `generate-tasks.mjs` | Writes `docs/project/TASKS.md` with live issue numbers                |
| `bench-hook.mjs`     | Benchmarks 50 sequential built-CLI `hook` subprocess runs (avg & p95) |

```bash
node scripts/create-issues.mjs --dry-run   # preview, no changes
node scripts/create-issues.mjs             # create missing labels, milestones, issues
node scripts/create-issues.mjs --update    # sync title, body, labels, assignee, milestone
node scripts/create-issues.mjs --assign    # assign owners to unassigned issues
node scripts/generate-tasks.mjs            # regenerate the task tracker

npm run build -w packages/agentgate
node scripts/bench-hook.mjs                # 50 safe Bash allow subprocess runs + empty-Node ref
node scripts/bench-hook.mjs --include-sql  # also benchmark 50 safe SQL SELECT subprocess runs
node scripts/bench-hook.mjs --json         # structured JSON output with raw sample arrays
```

### `bench-hook.mjs` methodology

- **Measurement boundary**: full built CLI subprocess (`node packages/agentgate/dist/cli/index.js hook`) with an isolated temp policy and `AGENTGATE_API_URL` / `AGENTGATE_PROJECT_KEY` unset (reporting disabled).
- **Warm-up vs measured runs**: defaults to 2 excluded warm-up iterations followed by 50 measured iterations timed with `performance.now()`. Slow samples are never discarded; failed runs are tracked separately.
- **Percentiles**: nearest-rank calculation ($k = \lceil (p / 100) \times N \rceil$ on ascending sorted samples; index `47` for $N = 50, p = 95$).
- **Observed results (`Node v22.22.1`, Linux `7.0.0-44-generic` x64, i7-13620H)**: lazy-loading `node-sql-parser` cut 50-run safe Bash subprocess latency from `485.25 ms` avg (`596.45 ms` p95) to `258.64 ms` avg (`348.65 ms` p95) — `-46.7%` avg / `-41.6%` p95. Because empty `node -e ""` startup alone averages `152.51–177.29 ms` on this host, cold Node CLI subprocesses do not meet `< 100 ms` here (repeat on target native/CI environments to compare).

To change an issue, edit `issues.json`, run `--update`, then regenerate the tracker, and commit both files in one pull request.

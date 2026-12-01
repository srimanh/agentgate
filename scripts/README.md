# Scripts

Project tooling. Requires the GitHub CLI (`gh`) authenticated with access to the repository.

| Script               | Purpose                                                   |
| -------------------- | --------------------------------------------------------- |
| `issues.json`        | Source of truth for the backlog: one entry per user story |
| `create-issues.mjs`  | Creates labels, milestones and issues from `issues.json`  |
| `generate-tasks.mjs` | Writes `docs/project/TASKS.md` with live issue numbers    |

```bash
node scripts/create-issues.mjs --dry-run   # preview, no changes
node scripts/create-issues.mjs             # create missing labels, milestones, issues
node scripts/create-issues.mjs --update    # sync title, body, labels, assignee, milestone
node scripts/create-issues.mjs --assign    # assign owners to unassigned issues
node scripts/generate-tasks.mjs            # regenerate the task tracker
```

To change an issue, edit `issues.json`, run `--update`, then regenerate the tracker, and commit both files in one pull request.

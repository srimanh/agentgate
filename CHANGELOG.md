# Changelog

All notable changes are documented here. Format: [Keep a Changelog](https://keepachangelog.com), versioning: [SemVer](https://semver.org).

## [Unreleased]

### Added

- Rules engine: SQL (AST-based), shell, secret exfiltration, production approval, loop breaker.
- Strict `agentgate.yaml` validation.
- Claude Code `PreToolUse` hook with fail-safe behaviour.
- CLI: `init`, `hook`, `test`.
- Dashboard skeleton with events, approvals and Slack API routes.
- Supabase schema and demo seed.

### Changed

- **Breaking:** production approval: an MCP server is production only when its name is listed in `production_targets` (case-insensitive). Servers merely named like `prod-analytics` or `production` no longer need approval unless listed. Unknown tools and unreadable SQL input on a production server ask (`prod.unknown-tool`, `prod.unreadable-input`). Bash `psql`/`mysql` target detection is best effort.
- SQL: `DROP INDEX` is no longer blocked by `sql.no-drop`. It now returns **ask** (`sql.drop-index-prod`) when the target is production or missing/unknown, and is allowed only when an explicit non-production target is given. Unparsed `DROP INDEX` forms follow the same rule.
- SQL: `DELETE`/`UPDATE` WHERE checks fail closed. A WHERE counts only if it compares a column to something other than itself (`id = 5`, `created_at < now()`); constant, self-comparing, cast, function, `EXISTS` and `NOT (...)` predicates are treated as no WHERE and blocked.

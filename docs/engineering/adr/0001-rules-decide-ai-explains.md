# ADR 0001: Rules decide, AI explains

**Status:** accepted · 30 Nov 2026

**Context.** Prompt injection can manipulate any LLM. If an LLM made allow/block decisions, an attacker could talk it into allowing `DROP TABLE`.

**Decision.** All allow/ask/block decisions come from deterministic parsers (SQL AST, shell tokens) and YAML rules. LLMs are used only to (a) write human explanations and (b) raise risk on suspicious untrusted text. They can make a decision stricter, never looser.

**Consequences.** Predictable, testable, demo-safe. Novel attacks not covered by rules fall back to production approval.

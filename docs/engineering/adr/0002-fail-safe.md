# ADR 0002: Fail safe, not fail open

**Status:** accepted · 30 Nov 2026

**Decision.** Any error inside AgentGate (bad hook JSON, invalid policy, engine exception) returns `ask`. Dashboard/API outages do **not** block the agent: events are best-effort, decisions are local.

**Why.** A security guard that silently lets everything through when it breaks is worse than no guard. A guard that blocks all work when a website is down won't be adopted.

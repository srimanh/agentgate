# ADR 0003: Monorepo with npm workspaces

**Status:** accepted · 30 Nov 2026

**Decision.** One repo: `packages/agentgate` (npm package) + `apps/dashboard` (Next.js incl. API + Slack routes). npm workspaces (no extra tooling to install). Backend lives in Next.js API routes: one deploy instead of three.

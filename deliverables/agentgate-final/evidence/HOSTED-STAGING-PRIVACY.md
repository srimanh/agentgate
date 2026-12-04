# Hosted isolated staging privacy checks

Project: cyhrczlxfpyzbbtoigzj. No production database actions.

## Schema and access

Read-only catalog inspection found empty public schema, no migration table. Installed repository supabase/schema.sql in transaction, then applied supabase/migrations/202612030001_private_dashboard_reads.sql successfully. This is a fresh staging initialization, not verification of an existing production migration.

Both tables have RLS. Effective table and column client privileges false for anon/authenticated. No supabase_realtime publication tables after migration.

## Hosted REST and Auth

Temporary confirmed Auth user created through staging admin API, signed in through same-project password endpoint. Actual REST outcomes:

- anon events/approvals: HTTP401, PostgreSQL42501 permission denied.
- authenticated events/approvals: HTTP403, PostgreSQL42501 permission denied.
- server event/approval insert201; exact-ID reads200 with one matching row each; synthetic approval update200.
- Exact-ID cleanup successful; temporary Auth user deleted. Subsequent catalog counts events0/approvals0.

## Realtime observed window

First attempt attached private and positive-control bindings to one channel. It received no positive controls: inconclusive, NOT a pass. All fixtures cleaned.

Second attempt used separate private/control channels on each client connection, one anon and one same-project authenticated. Created uniquely named temporary RLS-enabled control table, SELECT policy for both client roles, explicit publication membership, REPLICA IDENTITY FULL. Both connections received INSERT/UPDATE/DELETE controls. Issued synthetic INSERT/UPDATE/DELETE against events and approvals, then additional positive control mutations on same client connections. No private callbacks observed during window. All exact synthetic rows, temporary control table/publication membership, and Auth user removed.

Limitations: private channel subscription statuses were not separately asserted; zero private callbacks alone cannot prove successful private subscription or universal non-disclosure. Positive control types were aggregated across observation window, not separately asserted before/after. Publication exclusion and effective grants were independently checked. This is observed-window evidence, not exhaustive security certification.

## Other gates

Signed dashboard login and no-store authenticated setup status previously passed. Source candidate 8073710 required CI and both Vercel deployment checks green when checked. Deployed SHA not independently attested here. Production target/environment/schema/backup and event-clearance gate not verified. No production merge or deployment performed. No privileged values stored in this evidence.

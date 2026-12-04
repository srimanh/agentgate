# Staging access checks

Deployment: https://agentgate-kku3-95yl4isyk-srimans-projects.vercel.app

After project automation bypass configured securely:

- Landing GET200.
- `/setup` GET200, expected guided setup marker present.
- `/api/setup/status` unauthenticated401 and cache-control:no-store.
- Staging dashboard login200, session cookie received; no password/cookie recorded.
- Signed `/api/setup/status`200 and no-store: project/dashboardAuth/supabaseServer configured; Slack not_configured; GitHub receiver disabled/not_configured.
- Signed `/dashboard`200, private/no-cache/no-store response.

Configuration is not connectivity verification. No Supabase migration/catalog/REST/Realtime verification, no fixture writes, no approval decision mutations, no Slack delivery rehearsal. Dashboard200 alone is not proof database queries succeeded. No deployed SHA attestation from hosting API. Production unchanged.

Secrets supplied through secure cards, read only by commands; no secret values in evidence.

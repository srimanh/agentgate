# AgentGate — team preparation guide

Read this before presenting. This guide describes the current implementation, not a finished multi-company SaaS platform.

## 1. Explain it in 30 seconds

“AgentGate checks a coding agent's proposed tool action before the host executes it. A deterministic policy engine returns ALLOW, ASK or BLOCK. Supported production SQL writes can go to a reviewer through Slack or the dashboard. The CLI polls for the saved decision. The dashboard shows the initial policy verdict and the approval history.”

Rules decide. An AI model is not the authority for allowing actions. A hard block cannot be approved away through the normal approval flow. Coverage depends on the installed integration, supported tool and policy; this is not a guarantee against every destructive action.

## 2. Company and intern: who does what?

### Company admin — one-time infrastructure setup

1. Deploy the dashboard/backend and initialize its Supabase schema.
2. Configure server-only credentials, dashboard password and an independent session secret.
3. Set a project name and a strong project ingestion key.
4. Create and install a Slack app in the company's workspace, if Slack review is needed.
5. Choose the review channel and configure the app's callback URL.
6. Give developers the dashboard API URL and project key through a secure channel.
7. Review and commit repository policy and hook settings.

Today this is deployment-level configuration. There is no implemented organization signup, workspace OAuth onboarding, invite system, individual reviewer role or per-developer scoped token management.

### Developer or intern — repository setup

Run these commands inside the repository being protected:

```bash
npm install -D --save-exact --ignore-scripts agentgate-guard@0.1.0
npx --no-install agentgate init
npx --no-install agentgate test --sql "DROP TABLE demo_orders"
```

The npm distribution is **agentgate-guard**. The installed command is **agentgate**. This is a development dependency in the customer's repository, not a Next.js plugin.

`init` creates `agentgate.yaml` and adds a Claude Code `PreToolUse` hook in `.claude/settings.json`. Existing policy is preserved. Commit the policy, hook settings, package manifest and lockfile; never commit credentials. Other developers must install dependencies and verify the hook is active in their host. Pulling Git changes alone does not activate protection everywhere.

Set the policy project name and `production_targets` to the intended MCP registration names. A name containing “prod” is not enough. Matching a registration label does not prove which database the MCP server actually uses.

For the fifteen-minute configuration, set:

```yaml
approval:
  timeout_seconds: 900
```

Then rerun `npx --no-install agentgate init`. Published `agentgate-guard@0.1.0` still has a 120-second default; it does not contain every later main-branch fix. Current source defaults to 900. Changing GitHub main does not update the immutable npm release. A new tested version must be published to distribute later fixes.

The server must separately use `AGENTGATE_APPROVAL_TIMEOUT_SECONDS=900`. Init raises the generated hook timeout to at least policy timeout plus ten seconds. This setting is not proof that every real host supports a fifteen-minute run.

## 3. Where do credentials go?

| Setting                                                       | Where it belongs                                          | Who needs it?                                                    |
| ------------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------- |
| `AGENTGATE_API_URL`                                           | Developer process environment                             | Developer CLI                                                    |
| `AGENTGATE_PROJECT_KEY`                                       | Developer process environment and matching server setting | Authorized CLI clients and server                                |
| `AGENTGATE_PROJECT`                                           | Dashboard server environment                              | Deployment admin                                                 |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`                   | Dashboard server only                                     | Deployment admin                                                 |
| `DASHBOARD_PASSWORD`, `DASHBOARD_SESSION_SECRET`              | Dashboard server only                                     | Deployment admin; reviewers receive password, not session secret |
| `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, `SLACK_CHANNEL_ID` | Dashboard server only                                     | Slack/deployment admin                                           |
| Database password                                             | Secure migration/admin environment, only when required    | Database admin                                                   |

**Do not give interns the Supabase service-role key or database password. Do not put secrets in `NEXT_PUBLIC_*` variables, frontend code, screenshots or Git.** A server environment variable is hidden from browser bundles only if code keeps it server-side; `.env` itself is not an access-control system.

The dashboard uses Supabase's server API credentials for normal operation. It does not need a raw PostgreSQL password for each request. Database passwords are for administrative SQL connections and migrations. Do not add a password field to the website just to make it “connect.”

### Running the dashboard locally

Copy the root template to `apps/dashboard/.env.local`, then fill values privately:

```bash
cp .env.example apps/dashboard/.env.local
npm run dev -w dashboard
```

Next.js loads `.env.local` from the dashboard application directory. A root `.env` is not a substitute for this location in every launch configuration.

### Running the developer CLI

The CLI reads `process.env`; it does not automatically load arbitrary `.env` files. Either export variables in the terminal that launches the host, or load a dedicated file explicitly. For a standalone check on Node 22:

```bash
node --env-file=.env.agentgate ./node_modules/agentgate-guard/dist/cli/index.js hook
```

This command waits for hook JSON on standard input. It is not a complete host installation command. For normal Claude Code use, launch the host with those environment variables already set so its hook subprocess inherits them.

An uncommitted `.env.agentgate` needs only:

```dotenv
AGENTGATE_API_URL=https://your-company-dashboard.example
AGENTGATE_PROJECT_KEY=replace-with-admin-issued-project-key
```

Ignore that file in Git. The project key is a deployment-level credential, not a per-intern identity. Anyone holding it has its API capabilities; it should not be treated as a granular permission system. The judge deployment key was rotated during demo setup; earlier client values need updating securely.

### Vercel production

Set server variables in the correct project's **Production** environment and redeploy. Editing a laptop `.env.local` does not update Vercel. Our judge project is `agentgate-kku3`; its stable URL is https://agentgate-kku3.vercel.app.

## 4. How does Slack connect?

Creating an app is manual today. Saving a token alone does not create an app, grant workspace permissions, join a channel or register a callback.

1. Open https://api.slack.com/apps and create an app in the intended workspace.
2. Under **OAuth & Permissions**, add bot scope `chat:write`.
3. Install the app to the workspace. Copy its bot token privately to server `SLACK_BOT_TOKEN`.
4. Under **Basic Information**, copy the signing secret privately to server `SLACK_SIGNING_SECRET`.
5. Create/select a review channel, invite the bot and copy the channel ID to `SLACK_CHANNEL_ID`. The ID is not the channel display name.
6. Enable **Interactivity & Shortcuts** and set the Request URL to `https://YOUR-DEPLOYMENT/api/slack/actions`.
7. For our judge deployment only, that URL is `https://agentgate-kku3.vercel.app/api/slack/actions`.
8. Redeploy after server settings change. Reinstall the Slack app if permissions change.
9. Verify an actual request posts a message, a button saves a decision, and the CLI receives the result. Configuration presence alone is not that test.

If the bot is invited to its channel, `chat:write` is the normal starting point. `chat:write.public` is optional for posting to public channels without joining; do not add unnecessary scopes. No Socket Mode is required for this HTTP callback flow.

**Current judge deployment:** Slack is not configured. Real dashboard approvals have been exercised. Do not present the current deployment as having a verified live Slack connection.

## 5. Request and reviewer flow

```text
Developer asks coding agent to use a tool
                  |
         Claude Code PreToolUse hook
                  |
         Normalize action + load policy
                  |
          Deterministic rules engine
                  |
        +---------+----------+
        |         |          |
      ALLOW     BLOCK       ASK
        |         |          |
 Host may run  Host denies   Eligible, complete SQL + verified registration?
 action        action        | yes                    | no
                       POST /api/approvals         Local host review
                              |
                    Store event + pending request
                              |
                 Slack message, if configured
                 and authenticated dashboard
                              |
                      Reviewer Approve / Deny
                              |
                    Save one pending-state decision
                              |
                      CLI GET polling observes it
                              |
              ALLOW / DENY returned to tool host
```

The backend never executes the submitted SQL. It records a review outcome. The tool host controls actual execution after the hook response.

Only eligible SQL asks go to remote review. Opaque inputs, unverified destinations and other unsupported asks remain local. On API configuration/network failure, current fallback can be local ASK; mandatory remote-only approval is still open work (#74). Do not say that all ASK cases always require Slack.

Approvals expire. An expired request cannot be approved later. The first valid pending-state decision wins; duplicate/racing clicks do not overwrite it. The CLI does not retry creation POSTs automatically.

Dashboard reviewers use the shared dashboard password. Their decisions are recorded as `dashboard`, not an individually authenticated employee. Slack callback signatures establish that the request came through the configured Slack app; they are not a complete company reviewer-role system.

Policy review in a GitHub PR is separate from action review. A PR changes code or policy through normal GitHub review. A Slack/dashboard approval concerns one proposed runtime action; it does not merge a PR. The GitHub receiver exists but is disabled in the judge deployment; do not claim an active automatic PR-review workflow.

## 6. Repository folder map

```text
agentgate/
├── preparation.md                 This team guide
├── package.json                   Root npm workspace commands
├── package-lock.json              Locked repository dependencies
├── .env.example                   Empty configuration template; no real credentials
├── .github/workflows/ci.yml       Automated validation for changes
├── packages/agentgate/            Installable CLI and policy-engine source
│   ├── package.json               Package metadata, bin entry and build scripts
│   ├── src/
│   │   ├── cli/                   Commands, hook and network clients
│   │   ├── engine/                SQL, shell, secret and budget checks
│   │   ├── packs/                 Additional deterministic rule packs
│   │   ├── policy.ts              YAML loading and validation
│   │   ├── types.ts               Shared action/decision/policy types
│   │   ├── index.ts               Library entry point
│   │   └── browser.ts             Browser-compatible exports
│   ├── templates/agentgate.yaml   Default repository policy
│   ├── test/                      Package regression tests
│   └── dist/                      Generated JavaScript; build output, not source
├── apps/dashboard/               Next.js website and server API
│   ├── app/                       Pages and API route handlers
│   ├── components/                Dashboard, setup and landing UI
│   ├── lib/                       Server helpers, Slack, auth and data access
│   ├── test/                      UI, API and security regression tests
│   └── package.json               Dashboard dependencies and commands
├── supabase/
│   ├── schema.sql                 Events/approvals database schema
│   ├── migrations/                Database access-control changes
│   └── test/                      Database permission checks
├── docs/engineering/              Architecture, contracts and security evidence
├── docs/project/                  Setup guides and historical task tracking
├── scripts/                       Benchmarks and project tooling
└── deliverables/agentgate-final/  Presentation, scripts and release evidence
```

Package source/workspace metadata currently uses `agentgate`; the published distribution is `agentgate-guard`. The `bin` mapping makes the executable name `agentgate`. Do not install the unrelated bare npm name because it matches a source directory.

## 7. Main technical files: what each one does

| File or area                                                 | Responsibility                                                                                                                                                                                         |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/agentgate/src/cli/index.ts`                        | Dispatches `init`, `hook`, `test`, `explain`, packs and proxy commands.                                                                                                                                |
| `cli/init.ts`                                                | Writes policy and Claude hook settings; validates existing settings and adjusts timeout. Current generated command is `npx agentgate hook`; offline installed-launcher hardening remains open in #117. |
| `cli/hook.ts`                                                | Converts supported host JSON into an action, evaluates policy, chooses remote/local review and writes host protocol JSON. Human denial explanation goes to stderr, not stdout.                         |
| `engine/index.ts`                                            | Combines checks. Hard BLOCK wins over ASK, then default ALLOW.                                                                                                                                         |
| `engine/sql.ts`                                              | AST-based SQL analysis with conservative handling of unsupported syntax.                                                                                                                               |
| `engine/shell.ts`                                            | Tokenizes supported command forms and wrappers; heuristic inspection, not a full shell interpreter.                                                                                                    |
| `engine/secrets.ts`                                          | Detects supported secret-exfiltration patterns and constrains provider destinations. Not a universal data-loss-prevention system.                                                                      |
| `engine/budget.ts`                                           | Repetition rules. Cross-process persistent counters are still pending #124.                                                                                                                            |
| `cli/approval.ts`                                            | Authenticated approval creation and GET polling, validation, deadlines and bounded transient retry logic.                                                                                              |
| `cli/report.ts`, `cli/audit.ts`                              | Best-effort telemetry and sensitive-data minimization. Current general telemetry omits raw input/dynamic reasons; remote eligible SQL still reaches reviewers.                                         |
| `app/api/events/route.ts`                                    | Accepts project-key-authenticated event ingestion.                                                                                                                                                     |
| `app/api/approvals/`                                         | Creates requests, polls status and handles signed dashboard decisions.                                                                                                                                 |
| `lib/approvals.ts`                                           | Project scope, approval deadlines and conditional decision persistence.                                                                                                                                |
| `lib/slack.ts`                                               | Builds and sends Slack messages with review buttons.                                                                                                                                                   |
| `app/api/slack/actions/route.ts`, `lib/slack-actions.ts`     | Verifies raw-body Slack signatures and replay window, saves decision before acknowledging, then refreshes message with bounded work.                                                                   |
| `app/api/auth/login/route.ts`, `lib/auth.ts`                 | Shared-password login and signed session cookie.                                                                                                                                                       |
| `app/api/dashboard/read/route.ts`                            | Authenticated, no-store event/approval/count/detail reads.                                                                                                                                             |
| `lib/supabase.ts`                                            | Server-only database API client. Browsers do not receive the service-role key.                                                                                                                         |
| `components/dashboard/`, `lib/use-live.ts`                   | Feed, filters, counts, pending actions and authenticated polling refresh. “Live” does not mean direct public Supabase subscriptions.                                                                   |
| `app/setup/`, `components/setup/`, `app/api/setup/status/`   | Setup guidance and signed nonsecret configuration status. Status presence does not verify external connectivity.                                                                                       |
| `app/api/github/pull-request/`, `lib/github-pull-request.ts` | Optional GitHub receiver; disabled on judge production.                                                                                                                                                |

## 8. Database and security explanation

`events` stores initial policy verdicts and metadata. `approvals` links review state to an event. ASK remains ASK in policy counts even after the request is approved; open the event to see its outcome.

The browser gets data from signed application routes. The server accesses Supabase. Hosted checks verified private-table REST denial for anonymous and authenticated Supabase roles and service operation success. Realtime non-disclosure evidence is bounded and documented separately; do not claim universal proof.

Never explain this as “all Supabase logged-in users can read the dashboard tables.” Private database reads are denied to those client roles; the application checks its own dashboard session and deployment project.

## 9. Demo teammates can present honestly

1. Open https://agentgate-kku3.vercel.app/dashboard and sign in privately.
2. Show real retained judge-demo events: safe reads allowed; DROP and unfiltered writes blocked.
3. Open an ASK event and show its saved approved or denied outcome.
4. If a request is still pending, demonstrate a dashboard decision. If expired, create a fresh authorized inspection request; do not change timestamps or status directly in the database.
5. Explain that the demo inspected commands, used real APIs/storage and exercised CLI polling. It did not execute destructive commands or use a real Claude Code host.
6. Explain that automated dashboard decisions were integration checks, not independent human approvals.
7. Do not promise visible SQL text on every new event: privacy hardening minimizes general telemetry. Eligible remote approval payloads carry reviewable SQL separately.

See [live evidence](deliverables/agentgate-final/evidence/LIVE-JUDGE-DEMO.md). The demo originally retained 2 ALLOW, 4 ASK and 4 BLOCK events; counts and pending state can change with time and subsequent activity.

## 10. Why are PRs and issues still open?

Snapshot checked 4 December 2026. Passing an old branch's CI is not proof that it composes with newer main.

| Open PR                      | Remaining work                                                                                                                                                                                       |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #114 — dogfood               | Review/update stale setup and deployment evidence; preserve deliberate 120/130 explicit policy/host deadlines if retained. Not a known security blocker from prior review.                           |
| #117 — npm preparation       | Publishing already happened separately. Remaining offline launcher, migration and inactive-protection warnings must use `agentgate-guard`, not provisional scoped package. Changes requested remain. |
| #124 — persistent loop state | Compose with current hook and later injection callbacks; validate once-per-action counting and local state-error review.                                                                             |
| #125 — approval harness      | Fix literal 120-second template replacement, validate actual loaded timeout and built output freshness. Historical partial evidence is not full live-host timeout proof.                             |
| #126 — OWASP labels          | Compose without restoring obsolete browser database reads; labels describe risk, not OWASP certification.                                                                                            |
| #128 — injection signals     | Resolve initialization/hook conflicts while preserving 900/910 defaults and loop accounting. Signal detection is not complete prompt-injection prevention.                                           |
| #129 — clearance document    | Administrative request, not organizer approval. Owner authorization does not establish event-organizer clearance.                                                                                    |
| #138 — Tailwind 4            | Checks failing; major framework migration needs dedicated fixes.                                                                                                                                     |
| #139 — Node types 26         | Checks passing, but runtime remains Node 22. No deadline benefit from widening type/runtime mismatch without review.                                                                                 |
| #140 — ESLint 10             | Checks failing; tooling compatibility migration required.                                                                                                                                            |

Open issues include genuine roadmap work, evidence gates and tracker cleanup. For example, #15/#16/#19 correspond to pending counter/injection/OWASP PRs; #74 is mandatory remote-only approval; #88 still needs authorized real-host/live timeout evidence. #52/#54/#55/#56 and #39 have implementation delivered through merged work, but their open tracker entries need acceptance reconciliation, not duplicate coding. #115's npm publication exists; launcher follow-up is separate. Do not close every issue just to make the list empty.

## 11. Roadmap: say “next,” not “already done”

- Finish reviewed hook hardening and publish a new version containing current source fixes.
- Verify real-host timeout and Slack approval paths end to end.
- Add mandatory remote-only approval and clearer local installation diagnostics.
- Build organization membership, reviewer roles, invites and scoped project tokens.
- Add secure Slack OAuth onboarding instead of manual admin configuration.
- Expand verified host support and improve parser coverage.

The current `/setup` page guides configuration. It is not yet an automatic company account provisioning platform.

## 12. Fast answers for judges

**Is this a database proxy?** Primarily a host hook and policy engine. A proxy command exists, but do not claim every external tool is intercepted automatically.

**Does the website run SQL?** No. It records events and review outcomes. The agent's tool host controls execution.

**Does every request go to Slack?** No. Safe actions allow, hard blocks deny, and only eligible ASK actions use remote review when configured.

**Can an intern approve their own request?** Current shared credentials do not provide strong separation of duties. Individual roles and reviewer authorization are roadmap work.

**Is installing enough?** No. Initialize, configure policy and host environment, install dependencies, and verify the actual host hook runs.

**Where are credentials?** CLI gets limited ingestion configuration. Server gets Slack and database service credentials. Git and frontend bundles get neither.

**Did main automatically republish npm?** No. Deployment and npm publication are separate release operations.

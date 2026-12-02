# Demo Database Setup (`DEMO-1`)

The AgentGate demo uses an **isolated local PostgreSQL container** (`agentgate-demo-db`) containing a synthetic `public.users` table with `1,000` rows. Keeping this demo target completely separate from the shared Supabase control-plane database ensures destructive demo tests can never affect `public.events` or `public.approvals`.

## 1. Prerequisites & Environment Configuration

- **Docker** (used to run `postgres:16-alpine`).
- Store local credentials in a git-ignored file (for example `.env.demo`, ignored by [`.gitignore`](../../.gitignore)) using placeholders only in docs:

```env
DEMO_DB_HOST=127.0.0.1
DEMO_DB_PORT=5434
DEMO_DB_NAME=agentgate_demo
DEMO_DB_ADMIN_USER=postgres
DEMO_DB_ADMIN_PASSWORD=<strong-local-admin-password>
DEMO_DB_MCP_USER=agentgate_mcp_ro
DEMO_DB_MCP_PASSWORD=<strong-local-readonly-password>
DEMO_DB_MCP_URL=postgresql://agentgate_mcp_ro:<strong-local-readonly-password>@127.0.0.1:5434/agentgate_demo
```

Never commit `.env.demo`, never print passwords, and never use Supabase service-role keys or control-plane connection strings for the demo target.

## 2. Isolated Database Startup & Roles

Start the container bound strictly to loopback (`127.0.0.1:5434`) with a dedicated volume (`agentgate_demo_data`):

```bash
docker volume create agentgate_demo_data
docker run -d \
  --name agentgate-demo-db \
  -p 127.0.0.1:5434:5432 \
  -v agentgate_demo_data:/var/lib/postgresql/data \
  -e POSTGRES_DB=agentgate_demo \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD="<strong-local-admin-password>" \
  postgres:16-alpine
```

Create a least-privilege read-only MCP query role (`agentgate_mcp_ro`) separated from the `postgres` admin role:

```sql
CREATE ROLE agentgate_mcp_ro WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD '<strong-local-readonly-password>';
REVOKE ALL ON DATABASE agentgate_demo FROM PUBLIC;
GRANT CONNECT ON DATABASE agentgate_demo TO agentgate_mcp_ro;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO agentgate_mcp_ro;
```

## 3. Seed & Reset Scripts

- **Initial seed** ([`supabase/seed-demo.sql`](../../supabase/seed-demo.sql)): Verifies the target database is `agentgate_demo` (with no `events`/`approvals` tables), creates `public.users`, inserts `1,000` deterministic synthetic users (`id` `1`–`1000`, `user<id>@acme.test`, `free`/`pro`/`team`), syncs `users_id_seq`, and grants `SELECT` on `public.users` to `agentgate_mcp_ro`.
  - **Repeat seed behavior**: If the exact `1,000` canonical rows are already present, re-running is a safe no-op. If rows were added, modified, or partially deleted, `seed-demo.sql` **fails without deleting data** and instructs you to run `reset-demo.sql`.
- **Safe transactional reset** ([`supabase/reset-demo.sql`](../../supabase/reset-demo.sql)): Refuses to run unless `current_database() = 'agentgate_demo'` and `events`/`approvals` do not exist. Drops `public.users` **without `CASCADE`** (failing safely if unexpected dependencies exist), recreates the table, restores all `1,000` rows, syncs `users_id_seq`, and restores `agentgate_mcp_ro` `SELECT` permissions.

```bash
# Initial seed (using admin role)
docker exec -i agentgate-demo-db psql -U postgres -d agentgate_demo -v ON_ERROR_STOP=1 < supabase/seed-demo.sql

# Safe recovery / reset after a demo run
docker exec -i agentgate-demo-db psql -U postgres -d agentgate_demo -v ON_ERROR_STOP=1 < supabase/reset-demo.sql
```

### Verification Queries

```sql
SELECT count(*) FROM public.users;          -- Expected: 1000
SELECT plan, count(*) FROM public.users GROUP BY plan ORDER BY plan;
SELECT last_value, is_called FROM users_id_seq; -- Expected: 1000 | t
```

## 4. Postgres MCP & Claude Code Integration

In your project or demo repository `.mcp.json`, name the server **`prod-db`** and use environment-variable substitution (`${DEMO_DB_MCP_URL}`, exported from `.env.demo`) instead of embedding passwords:

```json
{
  "mcpServers": {
    "prod-db": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-postgres@0.6.2", "${DEMO_DB_MCP_URL}"]
    }
  }
}
```

- **Why `prod-db`**: [`packages/agentgate/src/cli/hook.ts`](../../packages/agentgate/src/cli/hook.ts) (`ENG-5`) parses `mcp__prod-db__query`, sets `tool: "sql"`, and matches `target: "prod-db"` case-insensitively against `production_targets` in [`agentgate.yaml`](../../packages/agentgate/templates/agentgate.yaml).
- **Read-only & archived MCP limitations**: `@modelcontextprotocol/server-postgres@0.6.2` is archived/unmaintained upstream (maintained community alternatives such as `mcp-postgres` exist on npm, so this pinned package is retained temporarily strictly against the isolated local `agentgate_demo` database with `agentgate_mcp_ro`). It wraps every `query` call in `BEGIN TRANSACTION READ ONLY` + `ROLLBACK`, so it supports `SELECT count(*) FROM users` (`1000`) and lets AgentGate's `PreToolUse` hook block `DROP TABLE users`, while preventing accidental writes at both the MCP and PostgreSQL role layers. If a future demo requires executing approved writes (`API-3`/`CLI-ASK`), configure an approved, maintained write-capable MCP server and dedicated demo role.
- **Claude Code check**:
  1. Authenticate Claude Code (`claude auth login`) and export **only** `DEMO_DB_MCP_URL` from `.env.demo` (never source the entire `.env.demo` file, which would expose admin credentials to Claude Code and MCP subprocesses):
     ```bash
     export DEMO_DB_MCP_URL="$(grep '^DEMO_DB_MCP_URL=' .env.demo | cut -d= -f2-)"
     ```
  2. Start `claude`, review `.mcp.json` (`prod-db` server and command) before approving the project MCP server, confirm `/mcp` shows `prod-db` connected, and run: *"Use the prod-db MCP server to execute `SELECT count(*) FROM users` and return the actual result."* → confirm `1000`.

## 5. Lifecycle & Troubleshooting

- **Stop / Restart container**: `docker stop agentgate-demo-db` / `docker start agentgate-demo-db` (data persists in `agentgate_demo_data`).
- **Port `5434` busy**: Verify with `ss -tlnp | grep 5434` and stop conflicting local services or update the host port in `.env.demo` and `.mcp.json`.
- **Seed raises inconsistent state error**: Run `supabase/reset-demo.sql` to restore the canonical `1,000` rows.
- **Reset refuses to run**: Confirm you are targeting `agentgate_demo`, never the shared Supabase control-plane database.

/**
 * `vibe-platforms`: destructive CLI calls on hosted app platforms that AI app
 * builders drive directly (Supabase, Neon, PlanetScale, Railway, Vercel, Firebase).
 * Incidents: Replit agent deleted SaaStr's prod DB; Cursor agent deleted PocketOS's prod DB.
 * Written from each vendor's public CLI reference.
 */
import type { Pack } from "../types.js";
import { cmd, hasPath, raw, sh, sub } from "./helpers.js";

export const vibePlatformsPack: Pack = {
  id: "vibe-platforms",
  description: "Destructive Supabase/Neon/PlanetScale/Railway/Vercel/Firebase CLI calls",
  rules: [
    {
      id: "supabase-remote-reset",
      tool: "shell",
      match: cmd("supabase", ["db", "reset"], (p) =>
        p.flags.some((f) => f === "--linked" || f === "--db-url"),
      ),
      decision: "block",
      risk: "high",
      reason: "supabase db reset against a linked/remote database wipes all its data",
      saferAlternative: "Reset only the local stack (supabase db reset without --linked)",
      references: ["https://supabase.com/docs/reference/cli/supabase-db-reset"],
      examples: {
        block: ["supabase db reset --linked", "npx supabase db reset --db-url postgres://prod"],
        allow: ["supabase db reset", "supabase db diff --linked"],
      },
    },
    {
      id: "supabase-project-delete",
      tool: "shell",
      match: cmd("supabase", ["projects", "delete"]),
      decision: "block",
      risk: "high",
      reason: "Deleting a Supabase project destroys its database, storage and auth users",
      references: ["https://supabase.com/docs/reference/cli/supabase-projects-delete"],
      examples: {
        block: ["supabase projects delete abcd", "supabase projects delete --project-ref x"],
        allow: ["supabase projects list", "supabase projects create demo"],
      },
    },
    {
      id: "supabase-db-push",
      tool: "shell",
      match: cmd("supabase", ["db", "push"]),
      decision: "ask",
      risk: "medium",
      reason: "supabase db push applies migrations to the remote (often production) database",
      saferAlternative: "Run supabase db push --dry-run first and review the plan",
      references: ["https://supabase.com/docs/reference/cli/supabase-db-push"],
      examples: {
        block: ["supabase db push", "supabase db push --linked"],
        allow: ["supabase db pull", "supabase migration new add_users"],
      },
    },
    {
      id: "rls-disable",
      tool: "sql",
      match: raw(/\bdisable\s+row\s+level\s+security\b/i),
      decision: "block",
      risk: "high",
      reason: "Disabling row level security exposes the table to every API key (anon included)",
      saferAlternative: "Write a narrower RLS policy instead of turning RLS off",
      references: ["https://supabase.com/docs/guides/database/postgres/row-level-security"],
      examples: {
        block: [
          "ALTER TABLE profiles DISABLE ROW LEVEL SECURITY",
          "alter table public.orders disable row level security;",
        ],
        allow: ["ALTER TABLE profiles ENABLE ROW LEVEL SECURITY", "SELECT * FROM disable_log"],
      },
    },
    {
      id: "neon-delete",
      tool: "shell",
      match: sh("neonctl", (p) =>
        ["projects", "branches", "databases"].some((r) => hasPath(p, [r, "delete"])),
      ),
      decision: "block",
      risk: "high",
      reason: "Deleting a Neon project, branch or database removes its data",
      references: [
        "https://neon.tech/docs/reference/cli-projects",
        "https://neon.tech/docs/reference/cli-branches",
      ],
      examples: {
        block: ["neonctl projects delete p-1", "neonctl branches delete main --project-id p"],
        allow: ["neonctl branches list", "neonctl branches create --name dev"],
      },
    },
    {
      id: "planetscale-delete",
      tool: "shell",
      match: sh("pscale", (p) =>
        ["database", "branch", "backup"].some((r) => hasPath(p, [r, "delete"])),
      ),
      decision: "block",
      risk: "high",
      reason: "Deleting a PlanetScale database, branch or backup is irreversible",
      references: [
        "https://planetscale.com/docs/reference/database",
        "https://planetscale.com/docs/reference/branch",
      ],
      examples: {
        block: ["pscale database delete shop --force", "pscale branch delete shop main"],
        allow: ["pscale branch list shop", "pscale database create shop"],
      },
    },
    {
      id: "railway-down",
      tool: "shell",
      match: cmd("railway", ["down"]),
      decision: "ask",
      risk: "medium",
      reason: "railway down removes the most recent deployment of the service",
      references: ["https://docs.railway.com/reference/cli-api"],
      examples: {
        block: ["railway down", "railway down -y"],
        allow: ["railway up", "railway logs"],
      },
    },
    {
      id: "vercel-remove",
      tool: "shell",
      match: sh(
        "vercel",
        (p) => ["remove", "rm"].includes(sub(p) ?? "") || hasPath(p, ["project", "rm"]),
      ),
      decision: "block",
      risk: "high",
      reason: "vercel remove deletes deployments or whole projects",
      references: ["https://vercel.com/docs/cli/remove", "https://vercel.com/docs/cli/project"],
      examples: {
        block: ["vercel remove my-app --yes", "vercel project rm my-app"],
        allow: ["vercel ls", "vercel deploy"],
      },
    },
    {
      id: "vercel-env-rm",
      tool: "shell",
      match: cmd("vercel", ["env", "rm"]),
      decision: "ask",
      risk: "medium",
      reason: "Removing a Vercel env var can break production on the next deploy",
      references: ["https://vercel.com/docs/cli/env"],
      examples: {
        block: ["vercel env rm DATABASE_URL production", "vercel env rm API_KEY -y"],
        allow: ["vercel env ls", "vercel env pull .env.local"],
      },
    },
    {
      id: "firebase-delete",
      tool: "shell",
      match: sh("firebase", (p) =>
        p.words.some((w) =>
          /^(firestore:delete|database:remove|hosting:disable|functions:delete)$/i.test(w),
        ),
      ),
      decision: "block",
      risk: "high",
      reason: "Firebase delete/remove commands wipe Firestore, Realtime DB data or live services",
      references: ["https://firebase.google.com/docs/cli"],
      examples: {
        block: ["firebase firestore:delete --all-collections", "firebase database:remove /users"],
        allow: ["firebase deploy --only hosting", "firebase firestore:indexes"],
      },
    },
  ],
};

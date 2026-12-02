/**
 * `vibe-platforms`: destructive CLI calls on hosted app platforms that AI app
 * builders drive directly (Supabase, Neon, PlanetScale, Railway, Vercel, Firebase).
 * Incidents: Replit agent deleted SaaStr's prod DB; Cursor agent deleted PocketOS's prod DB.
 * Written from each vendor's public CLI reference.
 */
import type { Pack } from "../types.js";
import type { MatchContext } from "../types.js";
import { type AiParsed, cmd, sh, sqlCode, sub, sub2 } from "./helpers.js";

/** `<resource> <verb>` where both accept the CLI's documented aliases. */
const resVerb =
  (resources: readonly string[], verbs: readonly string[]) =>
  (p: AiParsed): boolean =>
    resources.includes(sub(p) ?? "") && verbs.includes(sub2(p) ?? "");

const DELETE = ["delete", "rm", "remove"];

/** RLS turned off (or no longer forced) in SQL code, not in comments or string literals. */
const RLS_OFF = /\b(disable|no\s+force)\s+row\s+level\s+security\b/i;
const rlsOff = ({ action }: MatchContext): boolean => RLS_OFF.test(sqlCode(action.input));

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
      match: rlsOff,
      decision: "block",
      risk: "high",
      reason: "Disabling row level security exposes the table to every API key (anon included)",
      saferAlternative: "Write a narrower RLS policy instead of turning RLS off",
      references: ["https://supabase.com/docs/guides/database/postgres/row-level-security"],
      examples: {
        block: [
          "ALTER TABLE profiles DISABLE ROW LEVEL SECURITY",
          "alter table public.orders disable/**/row level security;",
        ],
        allow: [
          "ALTER TABLE profiles ENABLE ROW LEVEL SECURITY",
          "SELECT 'disable row level security' FROM disable_log",
        ],
      },
    },
    {
      id: "neon-delete",
      tool: "shell",
      match: sh(
        "neonctl",
        resVerb(
          ["projects", "project", "branches", "branch", "databases", "database", "db"],
          DELETE,
        ),
      ),
      decision: "block",
      risk: "high",
      reason: "Deleting a Neon project, branch or database removes its data",
      references: [
        "https://neon.tech/docs/reference/cli-projects",
        "https://neon.tech/docs/reference/cli-branches",
      ],
      examples: {
        block: ["neonctl projects delete p-1", "neon branch rm main --project-id p"],
        allow: ["neonctl branches list", "neonctl branches create --name dev"],
      },
    },
    {
      id: "planetscale-delete",
      tool: "shell",
      match: sh("pscale", resVerb(["database", "db", "branch", "backup"], DELETE)),
      decision: "block",
      risk: "high",
      reason: "Deleting a PlanetScale database, branch or backup is irreversible",
      references: [
        "https://planetscale.com/docs/reference/database",
        "https://planetscale.com/docs/reference/branch",
      ],
      examples: {
        block: ["pscale db delete shop --force", "pscale branch delete shop main"],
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
      id: "railway-delete",
      tool: "shell",
      match: sh(
        "railway",
        (p) => sub(p) === "delete" || resVerb(["service", "environment", "volume"], DELETE)(p),
      ),
      decision: "block",
      risk: "high",
      reason: "railway delete removes a whole project, service, environment or volume",
      references: ["https://docs.railway.com/reference/cli-api"],
      examples: {
        block: ["railway delete -y", "railway --service api service delete"],
        allow: ["railway up", "railway service status"],
      },
    },
    {
      id: "vercel-remove",
      tool: "shell",
      match: sh(
        "vercel",
        (p) =>
          ["remove", "rm"].includes(sub(p) ?? "") ||
          resVerb(["project", "projects"], ["rm", "remove"])(p),
      ),
      decision: "block",
      risk: "high",
      reason: "vercel remove deletes deployments or whole projects",
      references: ["https://vercel.com/docs/cli/remove", "https://vercel.com/docs/cli/project"],
      examples: {
        block: ["vercel --token x remove my-app --yes", "vercel projects remove my-app"],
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
          /^(firestore:delete|firestore:databases:delete|database:remove|database:instances:delete|hosting:disable|functions:delete|projects:delete)$/i.test(
            w,
          ),
        ),
      ),
      decision: "block",
      risk: "high",
      reason: "Firebase delete/remove commands wipe Firestore, Realtime DB data or live services",
      references: ["https://firebase.google.com/docs/cli"],
      examples: {
        block: [
          "npx firebase-tools firestore:delete --all-collections",
          "firebase database:remove /users",
          "firebase firestore:databases:delete db",
        ],
        allow: ["firebase deploy --only hosting", "firebase firestore:indexes"],
      },
    },
  ],
};

import type { SupabaseClient } from "@supabase/supabase-js";

let client: Promise<SupabaseClient | null> | undefined;

/** True when the public Supabase env is present (inlined by Next at build time). */
export function hasBrowserDb(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/**
 * API-2: browser Supabase client (anon key, RLS read-only), loaded as a separate
 * async chunk so the dashboard shell paints before supabase-js downloads.
 * Resolves null when NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY are
 * missing so the UI shows "not connected" instead of crashing. Next inlines
 * NEXT_PUBLIC_* at build time, so they must be set in Vercel before deploying.
 */
export function browserDb(): Promise<SupabaseClient | null> {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  client =
    url && key
      ? import("@supabase/supabase-js").then(({ createClient }) =>
          createClient(url, key, { auth: { persistSession: false } }),
        )
      : Promise.resolve(null);
  return client;
}

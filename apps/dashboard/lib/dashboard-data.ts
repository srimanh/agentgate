import type { serverDb } from "@/lib/supabase";

export const EVENT_FIELDS =
  "id,created_at,project,session_id,user,tool,input,target,decision,rule,reason,risk,ai_explanation";
export const APPROVAL_FIELDS = "id,event_id,status,decided_by,decided_at,created_at";

export function projectEvents(db: ReturnType<typeof serverDb>, project: string) {
  return db.from("events").select(EVENT_FIELDS).eq("project", project);
}

export function hasDashboardDb() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

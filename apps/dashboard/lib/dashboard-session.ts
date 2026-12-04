import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME, verifySession } from "@/lib/auth";

export async function hasDashboardSession() {
  return verifySession((await cookies()).get(SESSION_COOKIE_NAME)?.value);
}

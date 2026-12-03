import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { GridBackground } from "@/components/ui";
import { LoginForm } from "@/components/dashboard/LoginForm";
import { sanitizeNextPath, SESSION_COOKIE_NAME, verifySession } from "@/lib/auth";

export const metadata = { title: "Sign in — AgentGate" };
export const dynamic = "force-dynamic";

// DSH-7: password gate login page.
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const nextPath = sanitizeNextPath(next);
  const initialError = error === "1" ? "Invalid password or unable to sign in." : null;
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (await verifySession(token)) {
    redirect(nextPath);
  }

  return (
    <main className="relative mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-12 sm:px-6">
      <GridBackground />
      <nav className="mb-6">
        <Link href="/" className="ag-label hover:text-text">
          ← AgentGate
        </Link>
      </nav>
      <LoginForm nextPath={nextPath} initialError={initialError} />
    </main>
  );
}

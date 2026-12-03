"use client";
import { useState, type FormEvent } from "react";

function safeRedirectTarget(raw: unknown, fallback: string): string {
  if (typeof raw !== "string" || raw.length === 0) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  return raw;
}

/** DSH-7: password sign-in form for the protected dashboard routes. */
export function LoginForm({
  nextPath = "/dashboard",
  initialError = null,
}: {
  nextPath?: string;
  initialError?: string | null;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(initialError);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, next: nextPath }),
      });

      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        redirectTo?: string;
      } | null;

      if (!res.ok || !data?.ok) {
        setError(data?.error ?? "Unable to sign in. Please try again.");
        setSubmitting(false);
        return;
      }

      window.location.assign(safeRedirectTarget(data.redirectTo, nextPath));
    } catch {
      setError("Network error. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <form
      method="post"
      action="/api/auth/login"
      onSubmit={handleSubmit}
      className="flex flex-col gap-5 border border-line bg-surface p-6 sm:p-8"
    >
      <input type="hidden" name="next" value={nextPath} />
      <div className="flex flex-col gap-2">
        <p className="ag-label">AgentGate · Access</p>
        <h1 className="font-display text-3xl font-semibold tracking-tightest">Dashboard sign in</h1>
        <p className="text-sm text-muted">
          Enter the dashboard password to view live agent activity and approvals.
        </p>
      </div>

      {error && (
        <p role="alert" className="border border-block/50 bg-block/10 px-3 py-2 text-sm text-block">
          {error}
        </p>
      )}

      <label className="flex flex-col gap-2">
        <span className="ag-label">Password</span>
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={submitting}
          placeholder="Enter dashboard password"
          className="w-full border border-line bg-bg px-3 py-2.5 text-sm text-text placeholder:text-muted focus:outline focus:outline-1 focus:outline-ask disabled:opacity-60"
        />
      </label>

      <button
        type="submit"
        disabled={submitting}
        className="ag-label border border-text bg-text px-4 py-3 text-bg transition-colors hover:bg-transparent hover:text-text disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? "Signing in…" : "Unlock dashboard"}
      </button>
    </form>
  );
}

"use client";
import { useEffect, useState } from "react";
import { relativeAgo } from "@/lib/feed";
import type { LiveStatus } from "@/lib/use-live";
import { cn } from "@/components/ui";

const LABEL: Record<LiveStatus | "demo", string> = {
  loading: "CONNECTING",
  live: "LIVE",
  offline: "NOT CONNECTED",
  error: "ERROR",
  disconnected: "RECONNECTING",
  demo: "DEMO DATA",
};

/** "LIVE · last event 4s ago". Re-renders itself once a second; the feed does not. */
export function ConnectionIndicator({
  status,
  lastAt,
}: {
  status: LiveStatus | "demo";
  lastAt: number | null;
}) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const ok = status === "live";
  return (
    <p role="status" aria-live="polite" className="ag-label flex items-center gap-2">
      <span
        aria-hidden
        className={cn(
          "h-2 w-2",
          ok ? "animate-blink bg-allow" : status === "loading" ? "bg-ask" : "bg-muted",
          (status === "error" || status === "disconnected") && "bg-block",
        )}
      />
      <span className={ok ? "text-allow" : "text-text"}>{LABEL[status]}</span>
      {lastAt && now && (
        <span className="tabular-nums">· last event {relativeAgo(lastAt, now)}</span>
      )}
    </p>
  );
}

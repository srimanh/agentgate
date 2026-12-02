import type { Decision } from "@/lib/feed";
import type { Verdict } from "@/components/ui";

export const verdictOf = (d: Decision): Verdict => d;

/** HH:MM:SS local time, mono-friendly. */
export function clock(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleTimeString("en-GB", { hour12: false });
}

export function fullTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("en-GB", { hour12: false });
}

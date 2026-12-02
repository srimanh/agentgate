import Link from "next/link";
import { Badge, GridBackground, SectionLabel } from "@/components/ui";

export const metadata = { title: "Dashboard — AgentGate" };

// DSH-1 / DSH-2 / DSH-3: live feed, event detail, stats. Placeholder.
export default function DashboardPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-6 px-6">
      <GridBackground />
      <SectionLabel index="00">Dashboard</SectionLabel>
      <h1 className="font-display text-4xl font-semibold tracking-tightest">
        Live feed coming soon.
      </h1>
      <p className="text-muted">Every agent action will stream here with its verdict.</p>
      <div className="flex gap-2">
        <Badge verdict="allow">allow</Badge>
        <Badge verdict="ask">ask</Badge>
        <Badge verdict="block">block</Badge>
      </div>
      <Link href="/" className="ag-label w-fit hover:text-text">
        ← Back home
      </Link>
    </main>
  );
}

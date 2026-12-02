import Link from "next/link";
import { GridBackground } from "@/components/ui";
import { LiveDashboard } from "@/components/dashboard/LiveDashboard";

export const metadata = { title: "Dashboard — AgentGate" };

// DSH-1 / DSH-3: live feed + stats. Data comes from the browser via Realtime (API-2).
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ demo?: string }>;
}) {
  const { demo } = await searchParams;
  return (
    <main className="relative mx-auto min-h-screen max-w-7xl px-4 py-8 sm:px-8">
      <GridBackground />
      <nav className="mb-10 flex items-center justify-between">
        <Link href="/" className="ag-label hover:text-text">
          ← AgentGate
        </Link>
      </nav>
      <LiveDashboard demo={demo === "1"} />
    </main>
  );
}

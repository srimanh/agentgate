import Link from "next/link";
import { GridBackground } from "@/components/ui";
import { LiveDashboard } from "@/components/dashboard/LiveDashboard";
import { LogoutButton } from "@/components/dashboard/LogoutButton";
import { hasDashboardDb } from "@/lib/dashboard-data";

export const metadata = { title: "Dashboard — AgentGate" };

// DSH-1 / DSH-3 / DSH-7: live feed + stats, protected by dashboard password middleware.
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ demo?: string }>;
}) {
  const { demo } = await searchParams;
  return (
    <main className="relative mx-auto min-h-screen max-w-7xl px-4 py-8 sm:px-8">
      <GridBackground />
      <nav className="mb-10 flex items-center justify-between gap-4">
        <Link href="/" className="ag-label hover:text-text">
          ← AgentGate
        </Link>
        <LogoutButton />
      </nav>
      <LiveDashboard demo={demo === "1"} connected={hasDashboardDb()} />
    </main>
  );
}

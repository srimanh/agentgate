import Link from "next/link";
import { GridBackground } from "@/components/ui";
import { EventDetail } from "@/components/dashboard/EventDetail";

export const metadata = { title: "Event — AgentGate" };

// DSH-2: event detail. Client fetch with the anon key so no server secrets are needed.
export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="relative mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-8">
      <GridBackground />
      <nav className="mb-10">
        <Link href="/dashboard" className="ag-label hover:text-text">
          ← Live feed
        </Link>
      </nav>
      <EventDetail id={id} />
    </main>
  );
}

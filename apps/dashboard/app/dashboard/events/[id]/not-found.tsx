import Link from "next/link";
import { GridBackground } from "@/components/ui";

export default function EventNotFound() {
  return (
    <main className="relative mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-8">
      <GridBackground />
      <div className="flex flex-col gap-3 border border-dashed border-line px-6 py-16 text-center">
        <h1 className="font-display text-2xl">404 · Event not found</h1>
        <p className="mx-auto max-w-md text-sm text-muted">
          It may belong to another project or the id is wrong.
        </p>
        <Link href="/dashboard" className="ag-label mx-auto hover:text-text">
          ← Back to feed
        </Link>
      </div>
    </main>
  );
}

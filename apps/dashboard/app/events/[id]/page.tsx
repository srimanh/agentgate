import { redirect } from "next/navigation";

// DSH-2: short deep link `/events/:id` (used by Slack) → canonical detail page.
export default async function EventShortLink({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/dashboard/events/${encodeURIComponent(id)}`);
}

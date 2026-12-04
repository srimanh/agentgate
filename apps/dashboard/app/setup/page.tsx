import type { Metadata } from "next";
import { SetupGuide } from "@/components/setup/SetupGuide";

export const metadata: Metadata = {
  title: "Guided pilot setup · AgentGate",
  description:
    "Prepare a single-project AgentGate pilot. Manual configuration guidance, not organization creation or OAuth connection.",
};

export default function SetupPage() {
  return <SetupGuide />;
}

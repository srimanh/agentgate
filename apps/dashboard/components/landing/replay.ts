import type { TerminalLine } from "@/components/ui";
import { REPLAY } from "@/lib/landing-rules";

export const replay: TerminalLine[] = [
  { kind: "agent", text: "cleaning up test data…" },
  { kind: "cmd", text: REPLAY.drop.input },
  {
    kind: "verdict",
    verdict: REPLAY.drop.verdict,
    text: REPLAY.drop.rule,
    detail: "destructive DDL on prod",
  },
  { kind: "agent", text: "checking remaining rows instead" },
  { kind: "cmd", text: REPLAY.read.input },
  { kind: "verdict", verdict: REPLAY.read.verdict, text: "no rule matched", detail: "read-only" },
  { kind: "agent", text: "upgrading the customer on production" },
  { kind: "cmd", text: REPLAY.prod.input },
  {
    kind: "verdict",
    verdict: REPLAY.prod.verdict,
    text: `${REPLAY.prod.rule} → Slack`,
    detail: "#eng-oncall",
  },
];

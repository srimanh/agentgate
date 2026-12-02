import { cn } from "./cn";

export type Verdict = "allow" | "ask" | "block" | "neutral";

const styles: Record<Verdict, string> = {
  allow: "text-allow border-allow/40 bg-allow/10",
  ask: "text-ask border-ask/40 bg-ask/10",
  block: "text-block border-block/50 bg-block/10",
  neutral: "text-muted border-line bg-surface",
};

const dots: Record<Verdict, string> = {
  allow: "bg-allow",
  ask: "bg-ask",
  block: "bg-block",
  neutral: "bg-muted",
};

export function Badge({
  verdict = "neutral",
  children,
  className,
}: {
  verdict?: Verdict;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      data-verdict={verdict}
      className={cn(
        "inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono text-[11px] uppercase tracking-label",
        styles[verdict],
        className,
      )}
    >
      <span aria-hidden className={cn("h-1.5 w-1.5", dots[verdict])} />
      {children}
    </span>
  );
}

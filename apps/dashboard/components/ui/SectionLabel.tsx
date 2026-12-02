import { cn } from "./cn";

export function SectionLabel({
  index,
  children,
  className,
}: {
  index: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p className={cn("ag-label flex items-center gap-3", className)}>
      <span className="text-text tabular-nums">{index}</span>
      <span aria-hidden>/</span>
      <span>{children}</span>
      <span aria-hidden className="h-px flex-1 bg-line" />
    </p>
  );
}

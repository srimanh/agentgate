import { cn } from "./cn";

export function Stat({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className={cn("flex items-baseline gap-2 font-mono", className)}>
      <dt className="text-[11px] uppercase tracking-label text-label sm:text-xs">{label}</dt>
      <dd className="text-sm tabular-nums text-text">{value}</dd>
    </div>
  );
}

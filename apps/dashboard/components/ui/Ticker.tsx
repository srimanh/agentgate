import { cn } from "./cn";

export function Ticker({ items, className }: { items: readonly string[]; className?: string }) {
  const row = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined} className="flex shrink-0 items-center">
      {items.map((item) => (
        <li key={item} className="flex items-center gap-6 whitespace-nowrap px-6">
          <span aria-hidden className="h-1.5 w-1.5 bg-block" />
          <span className="font-mono text-xs uppercase tracking-label text-text/90">{item}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <div
      className={cn(
        "group relative overflow-hidden border-y border-line bg-surface py-3",
        className,
      )}
      role="region"
      aria-label="Recent AI agent incidents"
    >
      <div className="flex w-max animate-marquee group-hover:[animation-play-state:paused] motion-reduce:animate-none">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}

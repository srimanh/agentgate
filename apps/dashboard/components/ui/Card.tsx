import { cn } from "./cn";

export function Card({
  label,
  index,
  children,
  className,
  as: Tag = "section",
}: {
  label?: string;
  index?: string;
  children: React.ReactNode;
  className?: string;
  as?: "section" | "article" | "div";
}) {
  return (
    <Tag className={cn("relative border border-line bg-surface", className)}>
      {(label || index) && (
        <header className="flex items-center justify-between border-b border-line px-4 py-2">
          <span className="ag-label">{label}</span>
          {index && <span className="ag-label tabular-nums">{index}</span>}
        </header>
      )}
      <div className="p-4">{children}</div>
      {/* corner ticks */}
      <span
        aria-hidden
        className="absolute -left-px -top-px h-2 w-2 border-l border-t border-text/60"
      />
      <span
        aria-hidden
        className="absolute -bottom-px -right-px h-2 w-2 border-b border-r border-text/60"
      />
    </Tag>
  );
}

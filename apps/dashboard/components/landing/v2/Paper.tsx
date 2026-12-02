import { cn } from "@/components/ui/cn";

/** Paper chapter shell: warm off-white, ruled texture, 2px ink rule on top. */
export function PaperChapter({
  id,
  labelledBy,
  className,
  children,
}: {
  id?: string;
  labelledBy: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      data-chapter="paper"
      className={cn("ag-paper relative isolate border-t-2 border-line font-serif", className)}
    >
      <div aria-hidden className="ag-paper-tex pointer-events-none absolute inset-0 -z-10" />
      {children}
    </section>
  );
}

/** `[CASE_01] ── FILE NAME` mono tag row. */
export function FileTag({ code, children }: { code: string; children: React.ReactNode }) {
  return (
    <p className="ag-tag flex items-center gap-3 text-label">
      <span className="bg-text px-1.5 py-0.5 text-bg">[{code}]</span>
      <span>{children}</span>
      <span aria-hidden className="h-0.5 flex-1 bg-line" />
    </p>
  );
}

/** Condensed uppercase display heading. */
export function Headline({
  id,
  children,
  className,
}: {
  id: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <h2
      id={id}
      data-fx="rise"
      className={cn(
        "font-cond text-[2.6rem] font-bold uppercase leading-[0.92] tracking-[-0.01em] sm:text-6xl lg:text-7xl",
        className,
      )}
    >
      {children}
    </h2>
  );
}

/** Handwritten marker annotation. Use sparingly (max ~5 per page). */
export function Note({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("font-hand text-2xl leading-none text-crimson sm:text-3xl", className)}>
      {children}
    </span>
  );
}

export function Src({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="ag-tag inline-flex min-h-6 items-center gap-1 text-label underline decoration-1 underline-offset-4 hover:text-text"
    >
      src: {children} ↗
    </a>
  );
}

/** Boxed line icon (bits&bytes-style square frame). */
export function BoxIcon({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("grid h-12 w-12 shrink-0 place-items-center border-2 border-line", className)}
    >
      <svg
        viewBox="0 0 24 24"
        className="h-6 w-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        {children}
      </svg>
    </span>
  );
}

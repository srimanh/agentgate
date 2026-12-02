import { EXAMPLE_LABELS } from "./playgroundExamples";

/**
 * Server-renderable placeholder with the same footprint as the live playground,
 * so swapping in the engine chunk causes no layout shift.
 */
export function PlaygroundSkeleton({ status }: { status: string }) {
  return (
    <div
      className="grid border border-line bg-surface/90 lg:grid-cols-[1.1fr_1fr]"
      aria-busy="true"
    >
      <div className="flex flex-col gap-5 border-line p-5 sm:p-6 max-lg:border-b lg:border-r">
        <div className="flex h-11 items-center gap-2">
          <span className="ag-label">tool</span>
          <span className="h-11 w-36 border border-line" />
        </div>
        <div className="h-[104px] border border-line bg-bg" />
        <ul className="flex flex-wrap gap-2" aria-hidden>
          {EXAMPLE_LABELS.map((x) => (
            <li
              key={x}
              className="min-h-11 border border-line px-3 py-3 font-mono text-xs text-muted"
            >
              {x}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex min-h-[320px] flex-col justify-center p-5 sm:p-6">
        <p className="ag-label">{status}</p>
      </div>
    </div>
  );
}

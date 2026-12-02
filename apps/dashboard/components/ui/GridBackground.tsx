import { cn } from "./cn";

/** Fixed grid lines, content column guides and film grain. Purely decorative. */
export function GridBackground({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none fixed inset-0 -z-10", className)}>
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.075) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.075) 1px, transparent 1px)",
          backgroundSize: "88px 88px",
          backgroundPosition: "center top",
          maskImage: "linear-gradient(to bottom, #000 0%, #000 60%, rgba(0,0,0,0.45) 100%)",
          WebkitMaskImage: "linear-gradient(to bottom, #000 0%, #000 60%, rgba(0,0,0,0.45) 100%)",
        }}
      />
      {/* Column guides aligned to the max-w-7xl content edges */}
      <div className="absolute inset-y-0 left-1/2 w-full max-w-7xl -translate-x-1/2 px-5 sm:px-8">
        <div className="grid h-full grid-cols-2 border-x border-white/[0.12] md:grid-cols-4">
          <span className="border-r border-dashed border-white/[0.08]" />
          <span className="border-r border-dashed border-white/[0.08] max-md:hidden" />
          <span className="border-r border-dashed border-white/[0.08] max-md:hidden" />
          <span />
        </div>
      </div>
      <div className="ag-grain absolute inset-0 opacity-[0.07]" />
    </div>
  );
}

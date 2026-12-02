import { cn } from "./cn";

/** Fixed grid lines + film grain. Purely decorative. */
export function GridBackground({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none fixed inset-0 -z-10", className)}>
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(to right, var(--ag-line) 1px, transparent 1px), linear-gradient(to bottom, var(--ag-line) 1px, transparent 1px)",
          backgroundSize: "88px 88px",
          maskImage: "radial-gradient(ellipse at 50% 20%, #000 30%, transparent 85%)",
          WebkitMaskImage: "radial-gradient(ellipse at 50% 20%, #000 30%, transparent 85%)",
          opacity: 0.55,
        }}
      />
      <div className="ag-grain absolute inset-0 opacity-[0.07] mix-blend-screen" />
    </div>
  );
}

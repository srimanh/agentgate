/**
 * Torn-paper edge between a night chapter and a paper chapter. Pure SVG, decorative.
 * `from` = colour above, `to` = colour below.
 */
const PAPER = "#f4f1ea";
const NIGHT = "#050505";

// Hand-tuned jagged edge (viewBox 0 0 1440 40).
const EDGE =
  "M0 22 L38 14 L71 25 L104 11 L140 20 L177 8 L205 23 L246 16 L281 28 L316 12 L352 19 L388 6 L420 21 L459 15 L492 27 L530 10 L566 18 L601 9 L640 24 L676 13 L708 26 L746 11 L781 20 L820 7 L853 22 L889 16 L926 29 L960 12 L998 19 L1034 8 L1066 23 L1104 15 L1139 26 L1175 10 L1210 21 L1246 13 L1281 27 L1318 9 L1352 20 L1391 14 L1440 24 L1440 40 L0 40 Z";

export function Tear({ from, to }: { from: "paper" | "night"; to: "paper" | "night" }) {
  return (
    <div
      aria-hidden
      className="v4-tear relative z-10 -my-px h-6 sm:h-10"
      style={{ background: from === "paper" ? PAPER : NIGHT }}
    >
      <svg
        viewBox="0 0 1440 40"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
      >
        <path d={EDGE} fill={to === "paper" ? PAPER : NIGHT} />
        <path
          d={EDGE.replace(/ L1440 40 L0 40 Z$/, "")}
          fill="none"
          stroke={to === "paper" ? "#d8d1c0" : "#2a0a10"}
          strokeWidth="3"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

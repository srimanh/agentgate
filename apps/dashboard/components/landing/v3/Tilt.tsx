"use client";

import { useRef } from "react";
import { tilt } from "@/lib/motion";

type Props = React.HTMLAttributes<HTMLElement> & {
  as?: "li" | "div" | "figure";
  max?: number;
  children: React.ReactNode;
};

/**
 * 3D tilt that follows a fine pointer. Sets --rx/--ry (deg) and --mx/--my (%) on the
 * element; CSS (`.ag-tilt`) does the rest. No-op for touch and reduced motion.
 */
export function Tilt({ as: Tag = "div", max = 6, className, children, ...rest }: Props) {
  const ref = useRef<HTMLElement>(null);
  const ok = () =>
    typeof window !== "undefined" &&
    window.matchMedia(
      "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
    ).matches;
  const move = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse" || !ok()) return;
    const t = tilt(e.clientX, e.clientY, el.getBoundingClientRect(), max);
    el.style.setProperty("--rx", `${t.rx}deg`);
    el.style.setProperty("--ry", `${t.ry}deg`);
    el.style.setProperty("--mx", `${t.mx}%`);
    el.style.setProperty("--my", `${t.my}%`);
    el.dataset.tilting = "";
  };
  const leave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    delete el.dataset.tilting;
  };
  return (
    <Tag
      ref={ref as never}
      onPointerMove={move}
      onPointerLeave={leave}
      className={`ag-tilt ${className ?? ""}`}
      {...rest}
    >
      {children}
    </Tag>
  );
}

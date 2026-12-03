"use client";

import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/idle";

const WORD = "AGENTGATE";

/**
 * Giant outlined wordmark. Letters fill in (outline → solid) as the footer scrolls in, and
 * lift towards a nearby mouse cursor. Static, solid text without JS / reduced motion.
 */
export function Wordmark() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || prefersReducedMotion()) return;
    el.classList.add("wm-on");
    const letters = Array.from(el.querySelectorAll<HTMLElement>("[data-l]"));
    let raf = 0;
    const reveal = () => {
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (window.innerHeight - r.top) / (r.height * 1.6)));
      el.style.setProperty("--wp", p.toFixed(3));
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(reveal);
    };
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const move = (e: PointerEvent) => {
      for (const l of letters) {
        const b = l.getBoundingClientRect();
        const d = Math.hypot(
          e.clientX - (b.left + b.width / 2),
          e.clientY - (b.top + b.height / 2),
        );
        const k = Math.max(0, 1 - d / 260);
        l.style.setProperty("--lift", k.toFixed(3));
      }
    };
    const leave = () => letters.forEach((l) => l.style.setProperty("--lift", "0"));
    reveal();
    window.addEventListener("scroll", onScroll, { passive: true });
    if (fine) {
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerleave", leave);
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  }, []);

  return (
    <div ref={root} className="v4-wm mx-auto max-w-[100rem] select-none px-3 pb-4 pt-6">
      <p className="sr-only">AgentGate</p>
      <p
        aria-hidden
        className="flex justify-between font-cond text-[19vw] font-bold leading-[0.8] tracking-tight 2xl:text-[17rem]"
      >
        {WORD.split("").map((c, i) => (
          <span key={i} data-l className="wm-l" style={{ ["--i" as string]: i }}>
            {c}
          </span>
        ))}
      </p>
    </div>
  );
}

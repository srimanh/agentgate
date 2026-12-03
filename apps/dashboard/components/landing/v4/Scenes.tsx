"use client";

import { useEffect } from "react";
import { prefersReducedMotion } from "@/lib/idle";

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/**
 * One scroll loop for every v4 scroll moment. Server HTML is always the final, fully
 * visible state; this only *arms* elements, and never under reduced motion.
 *
 * - `[data-scene]` (with `data-steps="N"`): gets `.scene-on` (CSS makes it tall, the
 *   inner `.scene-stage` is `position: sticky`), then `--p` (0..1) and `.at-0..at-N-1`
 *   classes (cumulative) + `data-step` (current) as you scroll through it.
 * - `[data-zoom]`: `--zin` (0..1 entering) and `--zout` (0..1 leaving) for the
 *   chapter zoom-in / zoom-out.
 * - `[data-fill]`: `--p` for the word-by-word grey→ink fill.
 */
export function Scenes() {
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const html = document.documentElement;
    const scenes = Array.from(document.querySelectorAll<HTMLElement>("[data-scene]"));
    const zooms = Array.from(document.querySelectorAll<HTMLElement>("[data-zoom]"));
    const fills = Array.from(document.querySelectorAll<HTMLElement>("[data-fill]"));
    html.classList.add("v4-on");
    scenes.forEach((s) => s.classList.add("scene-on"));
    fills.forEach((f) => f.classList.add("fill-on"));

    let raf = 0;
    const update = () => {
      const vh = window.innerHeight;
      for (const s of scenes) {
        const r = s.getBoundingClientRect();
        if (r.bottom < -vh || r.top > vh * 2) continue;
        const n = Number(s.dataset.steps ?? 1);
        const tall = r.height > vh * 1.4;
        const p = tall
          ? clamp(-r.top / (r.height - vh))
          : clamp((vh * 0.8 - r.top) / (r.height * 0.9));
        const step = Math.min(n - 1, Math.floor(p * n * 0.999 + (tall ? 0 : 0.2)));
        s.style.setProperty("--p", p.toFixed(4));
        if (s.dataset.step !== String(step)) {
          s.dataset.step = String(step);
          for (let i = 0; i < n; i++) s.classList.toggle(`at-${i}`, i <= step);
        }
      }
      for (const z of zooms) {
        const r = z.getBoundingClientRect();
        if (r.bottom < -vh || r.top > vh * 1.5) continue;
        z.style.setProperty("--zin", clamp((vh - r.top) / (vh * 0.7)).toFixed(3));
        z.style.setProperty("--zout", clamp((vh * 0.6 - r.bottom) / (vh * 0.6)).toFixed(3));
      }
      for (const f of fills) {
        const r = f.getBoundingClientRect();
        if (r.bottom < -vh || r.top > vh * 1.5) continue;
        const tall = r.height > vh * 1.4;
        const p = tall
          ? clamp(-r.top / (r.height - vh) / 0.85)
          : clamp((vh * 0.85 - r.top) / (vh * 0.6));
        f.style.setProperty("--p", p.toFixed(4));
      }
    };
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      html.classList.remove("v4-on");
    };
  }, []);
  return null;
}

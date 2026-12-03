"use client";

import { useEffect } from "react";
import { prefersReducedMotion } from "@/lib/idle";

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Stacked chapters. Every `.stk` is `position: sticky` (only once `.stk-on` is set, so no-JS
 * and reduced motion keep normal flow). Its `top` is `min(0, 100vh - height)`, so a tall
 * chapter scrolls normally and pins when its *bottom* reaches the viewport bottom. The next
 * `.stk` then slides up over it, and `--cov` (0..1 = how much of the viewport the next one
 * covers) shrinks, rounds and darkens the one underneath.
 */
export function Stack() {
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const html = document.documentElement;
    const els = Array.from(document.querySelectorAll<HTMLElement>(".stk"));
    if (!els.length) return;
    let raf = 0;
    const measure = () => {
      const vh = window.innerHeight;
      for (const el of els) {
        const h = el.offsetHeight;
        el.style.top = `${Math.min(0, vh - h)}px`;
        // zoom around the middle of the part that is on screen while pinned
        el.style.transformOrigin = `50% ${Math.max(vh / 2, h - vh / 2)}px`;
      }
      update();
    };
    const update = () => {
      const vh = window.innerHeight;
      for (let i = 0; i < els.length - 1; i++) {
        const next = els[i + 1].getBoundingClientRect().top;
        const cov = next > vh ? 0 : clamp((vh - next) / vh);
        const prev = els[i].style.getPropertyValue("--cov");
        const val = cov.toFixed(3);
        if (prev !== val) els[i].style.setProperty("--cov", val);
      }
    };
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    html.classList.add("stk-on");
    measure();
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    });
    els.forEach((el) => ro.observe(el));
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      html.classList.remove("stk-on");
    };
  }, []);
  return null;
}

/** One stacked chapter. `hold` adds a short pinned pause (desktop) before the next one arrives. */
export function Chapter({
  children,
  tone,
  hold = true,
}: {
  children: React.ReactNode;
  tone: "paper" | "night";
  hold?: boolean;
}) {
  return (
    <div className={`stk stk-${tone}${hold ? " stk-hold" : ""}`}>
      {children}
      <div aria-hidden className="stk-shade" />
    </div>
  );
}

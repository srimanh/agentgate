"use client";

import { useEffect } from "react";
import { afterIdle, prefersReducedMotion } from "@/lib/idle";

const BG = { paper: "#f4f1ea", night: "#050505" } as const;

/** Count `el` from 0 to its exact value once (ends on the exact source number). */
function countUp(el: HTMLElement) {
  const v = Number(el.dataset.count);
  const final = v.toLocaleString("en-US");
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 800);
    el.textContent =
      k >= 1 ? final : Math.round(v * (1 - Math.pow(1 - k, 3))).toLocaleString("en-US");
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/**
 * One tiny controller for every v2 scroll moment (no GSAP needed for these):
 * - `[data-fx]` below the fold is armed (hidden) and revealed once on intersect.
 * - `[data-progress]` gets `--p` (0..1) = how far the element has crossed the viewport.
 * - `[data-count]` counts up once (800ms) when it enters view; text is always the exact
 *   value before and after.
 * - `[data-chapter="paper|night"]` fades from the previous chapter's colour as it enters.
 * Server HTML is the final state; reduced motion never arms anything.
 */
export function ScrollFx() {
  useEffect(() => {
    const html = document.documentElement;
    const late = html.dataset.lateFonts;
    const applyFonts = () => late && html.classList.add(...late.split(" "));
    if (document.readyState === "complete") applyFonts();
    else window.addEventListener("load", applyFonts, { once: true });
    if (prefersReducedMotion()) return;
    let io: IntersectionObserver | undefined;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    let P: HTMLElement[] = [];
    let C: HTMLElement[] = [];
    function update() {
      const vh = window.innerHeight;
      for (const el of P) {
        const r = el.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (vh * 0.8 - r.top) / (r.height || 1)));
        el.style.setProperty("--p", p.toFixed(3));
      }
      for (const el of C) {
        const top = el.getBoundingClientRect().top;
        const t = Math.min(1, Math.max(0, (vh - top) / (vh * 0.6)));
        el.style.setProperty("--t", t.toFixed(3));
      }
    }
    const cancel = afterIdle(() => {
      const vh = window.innerHeight;
      io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            const el = e.target as HTMLElement;
            if (el.dataset.count) countUp(el);
            else el.classList.add("fx-on");
            io?.unobserve(el);
          }
        },
        { rootMargin: "0px 0px 4% 0px" },
      );
      document.querySelectorAll<HTMLElement>("[data-fx]").forEach((el) => {
        if (el.getBoundingClientRect().top < vh) return; // already on screen: keep final state
        el.classList.add("fx-arm");
        io?.observe(el);
      });
      document.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
        if (el.getBoundingClientRect().top > vh) io?.observe(el);
      });
      P = Array.from(document.querySelectorAll<HTMLElement>("[data-progress]"));
      const chapters = Array.from(document.querySelectorAll<HTMLElement>("[data-chapter]"));
      C = [];
      chapters.forEach((el, i) => {
        const prev = chapters[i - 1]?.dataset.chapter as keyof typeof BG | undefined;
        if (!prev || prev === el.dataset.chapter) return;
        if (el.getBoundingClientRect().top < vh) return;
        el.style.setProperty("--from", BG[prev]);
        el.style.setProperty("--t", "0");
        C.push(el);
      });
      update();
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", onScroll, { passive: true });
    }, 1500);
    return () => {
      cancel();
      io?.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);
  return null;
}

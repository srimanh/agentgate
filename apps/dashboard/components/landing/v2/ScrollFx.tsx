"use client";

import { useEffect } from "react";
import { afterIdle, prefersReducedMotion } from "@/lib/idle";

/**
 * One tiny controller for every v2 scroll moment (no GSAP needed for these):
 * - `[data-fx]` below the fold is armed (hidden) and revealed once on intersect.
 * - `[data-progress]` gets `--p` (0..1) = how far the element has crossed the viewport.
 * - `[data-scrub]` text counts to its value while scrolling through its section.
 * - `[data-theme-switch]` toggles `data-ink` on <html> for the header colour.
 * Server HTML is the final state; reduced motion never arms anything.
 */
export function ScrollFx() {
  useEffect(() => {
    if (prefersReducedMotion()) return;
    let io: IntersectionObserver | undefined;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    const prog = () => Array.from(document.querySelectorAll<HTMLElement>("[data-progress]"));
    const scrub = () => Array.from(document.querySelectorAll<HTMLElement>("[data-scrub]"));
    let P: HTMLElement[] = [];
    let S: HTMLElement[] = [];
    function update() {
      const vh = window.innerHeight;
      for (const el of P) {
        const r = el.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (vh * 0.75 - r.top) / (r.height || 1)));
        el.style.setProperty("--p", p.toFixed(3));
      }
      for (const el of S) {
        const r = el.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.6)));
        const v = Number(el.dataset.scrub);
        const e = Math.max(Number(el.dataset.p ?? 0), 1 - Math.pow(1 - p, 3)); // never rewinds
        el.dataset.p = String(e);
        el.textContent = Math.round(v * e).toLocaleString("en-US");
      }
    }
    const cancel = afterIdle(() => {
      const vh = window.innerHeight;
      io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            e.target.classList.add("fx-on");
            io?.unobserve(e.target);
          }
        },
        { rootMargin: "0px 0px -12% 0px" },
      );
      document.querySelectorAll<HTMLElement>("[data-fx]").forEach((el) => {
        if (el.getBoundingClientRect().top < vh * 0.9) return; // already seen: keep final state
        el.classList.add("fx-arm");
        io?.observe(el);
      });
      P = prog();
      S = scrub().filter((el) => el.getBoundingClientRect().top > vh);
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

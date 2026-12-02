"use client";

import { useEffect } from "react";

/** Lenis smooth scroll, synced to GSAP's ticker. Disabled under reduced motion. */
export function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let destroy = () => {};
    let off = false;
    void Promise.all([import("lenis"), import("gsap"), import("gsap/ScrollTrigger")]).then(
      ([{ default: Lenis }, { gsap }, { ScrollTrigger }]) => {
        if (off) return;
        gsap.registerPlugin(ScrollTrigger);
        const lenis = new Lenis({ duration: 1.1, anchors: true });
        lenis.on("scroll", ScrollTrigger.update);
        const raf = (t: number) => lenis.raf(t * 1000);
        gsap.ticker.add(raf);
        gsap.ticker.lagSmoothing(0);
        destroy = () => {
          gsap.ticker.remove(raf);
          lenis.destroy();
        };
      },
    );
    return () => {
      off = true;
      destroy();
    };
  }, []);
  return null;
}

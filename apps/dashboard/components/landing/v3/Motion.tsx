"use client";

import { useEffect, useRef } from "react";
import { afterIdle, prefersReducedMotion } from "@/lib/idle";
import { cursorLabel, magnet, progress } from "@/lib/motion";

const INTERACTIVE = "a, button, [data-cursor], summary, label[for]";

/**
 * Landing motion layer (progressive enhancement; server HTML is the final state):
 * - thin scroll progress bar (always, it's just a transform)
 * - custom cursor: dot + ring, ring grows with a label on interactive items
 *   (fine pointers with hover only; never on touch / coarse pointers)
 * - magnetic `[data-magnetic]` buttons
 * - GSAP ScrollTrigger: word slide-up masks on `[data-split]` headlines below the fold,
 *   parallax on `[data-parallax]` images
 * Reduced motion: only the progress bar runs.
 */
export function Motion() {
  const bar = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);

  // progress bar
  useEffect(() => {
    let raf = 0;
    const set = () => {
      const p = progress(window.scrollY, document.documentElement.scrollHeight, window.innerHeight);
      bar.current?.style.setProperty("transform", `scaleX(${p})`);
    };
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(set);
    };
    set();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
    };
  }, []);

  // cursor + magnetic
  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (!fine.matches || prefersReducedMotion()) return;
    const html = document.documentElement;
    const d = dot.current!;
    const r = ring.current!;
    let x = -100,
      y = -100,
      rx = -100,
      ry = -100,
      raf = 0,
      shown = false;
    let mag: HTMLElement | null = null;
    const loop = () => {
      rx += (x - rx) * 0.2;
      ry += (y - ry) * 0.2;
      d.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      r.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      raf = requestAnimationFrame(loop);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      x = e.clientX;
      y = e.clientY;
      if (!shown) {
        shown = true;
        rx = x;
        ry = y;
        html.classList.add("ag-cursor-on");
      }
      const t = (e.target as Element | null)?.closest?.(INTERACTIVE) as HTMLElement | null;
      const txt = t ? cursorLabel(t) : null;
      const isText = !!(e.target as Element | null)?.closest?.(
        "input, textarea, [contenteditable]",
      );
      html.classList.toggle("ag-cursor-hover", !!t && !isText);
      html.classList.toggle("ag-cursor-text", isText);
      if (label.current) label.current.textContent = t && !isText ? (txt ?? "") : "";
      // magnetic pull
      const m = (e.target as Element | null)?.closest?.("[data-magnetic]") as HTMLElement | null;
      if (mag && mag !== m) mag.style.transform = "";
      mag = m;
      if (m) {
        const { dx, dy } = magnet(x, y, m.getBoundingClientRect(), 8);
        m.style.transform = `translate(${dx}px, ${dy}px)`;
      }
    };
    const leave = () => {
      shown = false;
      html.classList.remove("ag-cursor-on", "ag-cursor-hover");
      if (mag) mag.style.transform = "";
    };
    const down = () => html.classList.add("ag-cursor-down");
    const up = () => html.classList.remove("ag-cursor-down");
    // keyboard users: drop the custom cursor so the native focus ring is the only pointer
    const key = (e: KeyboardEvent) => e.key === "Tab" && leave();
    raf = requestAnimationFrame(loop);
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", key);
    return () => {
      cancelAnimationFrame(raf);
      leave();
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", leave);
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("keydown", key);
    };
  }, []);

  // GSAP: split headlines + parallax (idle-loaded)
  useEffect(() => {
    if (prefersReducedMotion()) return;
    let kill = () => {};
    let off = false;
    const cancel = afterIdle(() => {
      void Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(
        ([{ gsap }, { ScrollTrigger }]) => {
          if (off) return;
          gsap.registerPlugin(ScrollTrigger);
          const vh = window.innerHeight;
          const ctx = gsap.context(() => {
            document.querySelectorAll<HTMLElement>("[data-split]").forEach((h) => {
              if (h.getBoundingClientRect().top < vh) return; // on screen: leave as is
              const words = splitWords(h);
              h.classList.add("ag-split");
              gsap.set(words, { yPercent: 110 });
              ScrollTrigger.create({
                trigger: h,
                start: "top 88%",
                once: true,
                onEnter: () =>
                  gsap.to(words, {
                    yPercent: 0,
                    duration: 0.8,
                    ease: "power4.out",
                    stagger: 0.04,
                  }),
              });
            });
            document.querySelectorAll<HTMLElement>("[data-parallax]").forEach((el) => {
              gsap.fromTo(
                el,
                { yPercent: -6 },
                {
                  yPercent: 6,
                  ease: "none",
                  scrollTrigger: { trigger: el.parentElement, scrub: true },
                },
              );
            });
          });
          ScrollTrigger.refresh();
          // late fonts / lazy chunks change page height: keep pin + trigger positions true
          let t: ReturnType<typeof setTimeout> | undefined;
          const ro = new ResizeObserver(() => {
            clearTimeout(t);
            t = setTimeout(() => ScrollTrigger.refresh(), 200);
          });
          ro.observe(document.body);
          kill = () => {
            ro.disconnect();
            clearTimeout(t);
            ctx.revert();
          };
        },
      );
    }, 1500);
    return () => {
      off = true;
      cancel();
      kill();
    };
  }, []);

  return (
    <>
      <div
        ref={bar}
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px] origin-left bg-block"
        style={{ transform: "scaleX(0)" }}
      />
      <div ref={ring} aria-hidden className="ag-cursor-ring">
        <span ref={label} />
      </div>
      <div ref={dot} aria-hidden className="ag-cursor-dot" />
    </>
  );
}

/** Wrap each word of `el`'s text nodes in a mask span. Keeps <br>, <code>, etc. */
function splitWords(el: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = [];
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent ?? "";
        if (!text.trim()) continue;
        const frag = document.createDocumentFragment();
        for (const part of text.split(/(\s+)/)) {
          if (!part) continue;
          if (/^\s+$/.test(part)) {
            frag.append(part);
            continue;
          }
          const mask = document.createElement("span");
          mask.className = "ag-w";
          const inner = document.createElement("span");
          inner.textContent = part;
          mask.append(inner);
          frag.append(mask);
          out.push(inner);
        }
        child.replaceWith(frag);
      } else if (child.nodeType === Node.ELEMENT_NODE && (child as Element).tagName !== "BR") {
        walk(child);
      }
    }
  };
  walk(el);
  return out;
}

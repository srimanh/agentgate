"use client";

import { useEffect, useRef } from "react";

function fmt(n: number, decimals: number) {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Counts up to `value` once when scrolled into view. Server/no-JS/reduced-motion render the
 * final value; animation writes `textContent` in rAF (no React re-render per frame).
 */
export function NumberTicker({
  value,
  decimals = 0,
  duration = 0.9,
  className,
}: {
  value: number;
  decimals?: number;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        io.disconnect();
        const start = performance.now();
        const ms = duration * 1000;
        const tick = (t: number) => {
          const p = Math.min(1, (t - start) / ms);
          const eased = 1 - Math.pow(1 - p, 4);
          el.textContent = fmt(p >= 1 ? value : value * eased, decimals);
          if (p < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      { rootMargin: "0px 0px -15% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      el.textContent = fmt(value, decimals);
    };
  }, [value, decimals, duration]);

  return (
    <span ref={ref} className={className}>
      {fmt(value, decimals)}
    </span>
  );
}

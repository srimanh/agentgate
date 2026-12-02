"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";

const KEY = "agentgate:booted";

/** One-time boot sequence per session (≈1.5s). Skippable; skipped under reduced motion. */
export function BootScreen({ lines, stepMs = 240 }: { lines: string[]; stepMs?: number }) {
  const [show, setShow] = useState(true);
  const [count, setCount] = useState(0);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let seen = false;
    try {
      seen = sessionStorage.getItem(KEY) === "1";
      sessionStorage.setItem(KEY, "1");
    } catch {
      /* storage unavailable */
    }
    if (reduce || seen) setShow(false);
  }, []);

  const done = useCallback(() => setShow(false), []);

  useEffect(() => {
    if (!show) return;
    if (count >= lines.length) {
      const t = setTimeout(done, 380);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setCount((c) => c + 1), stepMs);
    return () => clearTimeout(t);
  }, [show, count, lines.length, stepMs, done]);

  useEffect(() => {
    if (!show) return;
    const onKey = () => done();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [show, done]);

  const pct = Math.round((count / lines.length) * 100);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="boot"
          role="dialog"
          aria-label="Boot sequence"
          onClick={done}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, filter: "blur(6px)" }}
          transition={{ duration: 0.4 }}
          className="ag-boot fixed inset-0 z-[60] flex cursor-pointer flex-col justify-between bg-bg p-6 font-mono text-sm sm:p-12"
        >
          <div className="flex items-center justify-between">
            <span className="ag-label">boot · tty0</span>
            <button
              type="button"
              onClick={done}
              className="ag-label border border-line px-3 py-1.5 hover:text-text"
            >
              Click to skip
            </button>
          </div>

          <div className="flex flex-col items-start gap-6">
            <span aria-hidden className="grid h-14 w-14 grid-cols-3 gap-1 sm:h-20 sm:w-20">
              <span className="bg-allow" />
              <span className="bg-ask" />
              <span className="bg-block" />
            </span>
            <p className="font-display text-5xl font-bold tracking-tightest text-text sm:text-8xl">
              AGENTGATE
            </p>
            <div className="w-full max-w-xl">
              <div className="flex justify-between">
                <span className="ag-label">arming gate</span>
                <span className="ag-label tabular-nums text-text">
                  {String(pct).padStart(3, "0")}%
                </span>
              </div>
              <div className="mt-2 h-1 w-full bg-line">
                <div
                  className="h-full bg-allow transition-[width] duration-200 ease-out"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          </div>

          <ol className="min-h-[7.5rem] space-y-1.5">
            {lines.slice(0, count).map((l, i) => (
              <li key={l} className={i === 0 ? "text-text" : "text-muted"}>
                <span className="mr-3 text-text/40 tabular-nums">{String(i).padStart(2, "0")}</span>
                {l.replace(/✓$/, "")}
                {l.endsWith("✓") && <span className="text-allow">✓</span>}
              </li>
            ))}
            <li aria-hidden className="h-4 w-2 animate-blink bg-text" />
          </ol>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

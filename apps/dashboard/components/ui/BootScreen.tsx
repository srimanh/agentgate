"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";

const KEY = "agentgate:booted";

/** One-time boot sequence per session. Skippable; skipped entirely under reduced motion. */
export function BootScreen({ lines, stepMs = 380 }: { lines: string[]; stepMs?: number }) {
  const [show, setShow] = useState(false);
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
    if (!reduce && !seen) setShow(true);
  }, []);

  const done = useCallback(() => setShow(false), []);

  useEffect(() => {
    if (!show) return;
    if (count >= lines.length) {
      const t = setTimeout(done, 520);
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
          transition={{ duration: 0.45 }}
          className="fixed inset-0 z-50 flex cursor-pointer flex-col justify-end bg-bg p-6 font-mono text-sm sm:p-12"
        >
          <ol className="space-y-1.5">
            {lines.slice(0, count).map((l, i) => (
              <li key={l} className={i === 0 ? "text-text" : "text-muted"}>
                <span className="mr-3 text-text/40 tabular-nums">{String(i).padStart(2, "0")}</span>
                {l.replace(/✓$/, "")}
                {l.endsWith("✓") && <span className="text-allow">✓</span>}
              </li>
            ))}
            <li aria-hidden className="h-4 w-2 animate-blink bg-text" />
          </ol>
          <button
            type="button"
            onClick={done}
            className="ag-label mt-10 self-start border border-line px-3 py-1.5 hover:text-text"
          >
            Click to skip
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

"use client";

import { useEffect, useState } from "react";

const KEY = "agentgate:booted";

/**
 * One-time boot overlay per session (≈1.3s). Pure CSS timeline: the page renders and hydrates
 * underneath, so it never delays content. Pair with `bootScript` in <head> so repeat visits
 * and reduced-motion users never see it. Click or any key skips.
 */
export function BootScreen({ lines, stepMs = 200 }: { lines: string[]; stepMs?: number }) {
  const [gone, setGone] = useState(false);

  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {
      /* storage unavailable */
    }
    const skip = () => setGone(true);
    window.addEventListener("keydown", skip, { once: true });
    window.addEventListener("pointerdown", skip, { once: true });
    const t = setTimeout(skip, stepMs * lines.length + 900);
    return () => {
      window.removeEventListener("keydown", skip);
      window.removeEventListener("pointerdown", skip);
      clearTimeout(t);
    };
  }, [lines.length, stepMs]);

  if (gone) return null;
  const total = stepMs * lines.length;

  return (
    <div
      role="dialog"
      aria-label="Boot sequence"
      className="ag-boot pointer-events-none fixed inset-0 z-[60] flex flex-col justify-between bg-bg p-6 font-mono text-sm sm:p-12"
      style={{ animation: `ag-fade-out 0.4s ease ${total + 380}ms forwards` }}
    >
      <div className="flex items-center justify-between">
        <span className="ag-label">boot · tty0</span>
        <button
          type="button"
          onClick={() => setGone(true)}
          className="ag-label pointer-events-auto border border-line px-3 py-1.5 hover:text-text"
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
            <span className="ag-label text-text">ready</span>
          </div>
          <div className="mt-2 h-1 w-full bg-line">
            <div
              className="ag-boot-bar h-full origin-left bg-allow"
              style={{ animationDuration: `${total}ms` }}
            />
          </div>
        </div>
      </div>

      <ol className="min-h-[7.5rem] space-y-1.5">
        {lines.map((l, i) => (
          <li
            key={l}
            className={i === 0 ? "text-text" : "text-muted"}
            style={{ animation: `ag-fade-in 0.01s linear ${(i + 1) * stepMs}ms both` }}
          >
            <span className="mr-3 tabular-nums text-text/40">{String(i).padStart(2, "0")}</span>
            {l.replace(/✓$/, "")}
            {l.endsWith("✓") && <span className="text-allow">✓</span>}
          </li>
        ))}
        <li aria-hidden className="h-4 w-2 animate-blink bg-text" />
      </ol>
    </div>
  );
}

/** Inline in <head>: hide the boot overlay before first paint on repeat visits / reduced motion. */
export const bootScript = `try{if(sessionStorage.getItem("${KEY}")==="1"||matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.classList.add("ag-booted")}catch(e){}`;

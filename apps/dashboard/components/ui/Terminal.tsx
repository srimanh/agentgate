"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { cn } from "./cn";

export type TerminalLine =
  | { kind: "agent"; text: string }
  | { kind: "cmd"; text: string }
  | { kind: "out"; text: string }
  | { kind: "verdict"; verdict: "allow" | "ask" | "block"; text: string; detail?: string };

const VERDICT_WORD = { allow: "ALLOWED", ask: "ASK", block: "DENIED" } as const;
const VERDICT_CLS = {
  allow: "text-allow border-allow",
  ask: "text-ask border-ask",
  block: "text-block border-block",
} as const;

function typed(line: TerminalLine) {
  return line.kind === "cmd" || line.kind === "agent";
}

/**
 * Terminal replay. Types `agent`/`cmd` lines char by char, prints others instantly.
 * `animate={false}` or prefers-reduced-motion renders the final state.
 */
export function Terminal({
  lines,
  title = "zsh — agent session",
  animate = true,
  loop = true,
  speed = 9,
  className,
}: {
  lines: TerminalLine[];
  title?: string;
  animate?: boolean;
  loop?: boolean;
  speed?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const still = !animate || !!reduce;
  const [step, setStep] = useState(still ? lines.length : 0);
  const [chars, setChars] = useState(0);
  const [paused, setPaused] = useState(false);
  const [shake, setShake] = useState(false);
  const shakeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (still) setStep(lines.length);
  }, [still, lines.length]);

  useEffect(() => {
    if (still || paused) return;
    let t: ReturnType<typeof setTimeout>;
    if (step >= lines.length) {
      if (!loop) return;
      t = setTimeout(() => {
        setStep(0);
        setChars(0);
      }, 3400);
      return () => clearTimeout(t);
    }
    const line = lines[step]!;
    if (typed(line) && chars < line.text.length) {
      t = setTimeout(() => setChars((c) => c + 1), speed + Math.random() * speed);
    } else {
      const delay = line.kind === "verdict" ? 520 : typed(line) ? 180 : 120;
      if (line.kind === "verdict" && line.verdict === "block" && chars === 0) {
        setShake(true);
        clearTimeout(shakeTimer.current);
        shakeTimer.current = setTimeout(() => setShake(false), 340);
      }
      t = setTimeout(() => {
        setStep((s) => s + 1);
        setChars(0);
      }, delay);
      if (!typed(line) && chars === 0) setChars(1);
    }
    return () => clearTimeout(t);
  }, [still, paused, step, chars, lines, loop, speed]);

  return (
    <figure
      className={cn(
        "relative overflow-hidden border border-line bg-surface font-mono text-[13px] leading-relaxed shadow-[0_40px_120px_-40px_rgba(255,59,48,0.25)]",
        shake && "ag-shake",
        className,
      )}
    >
      <figcaption className="flex items-center justify-between border-b border-line px-4 py-2">
        <span className="flex items-center gap-2">
          <span aria-hidden className="h-2 w-2 bg-block" />
          <span aria-hidden className="h-2 w-2 bg-ask" />
          <span aria-hidden className="h-2 w-2 bg-allow" />
          <span className="ag-label ml-2">{title}</span>
        </span>
        {!still && (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-pressed={paused}
            className="ag-label border border-line px-2 py-0.5 transition-colors hover:border-text/50 hover:text-text"
          >
            {paused ? "▶ Play" : "❚❚ Pause"}
          </button>
        )}
      </figcaption>
      <ol className="space-y-1.5 p-4 sm:p-5" aria-live="off">
        {lines.map((line, i) => {
          // All lines are always laid out (hidden until reached) so the box never changes height.
          const hidden = !still && i > step;
          const current = !still && i === step;
          const shown = current && typed(line) ? line.text.slice(0, chars) : line.text;
          const animKey = hidden ? "h" : "v";
          const caret = current && typed(line) && step < lines.length;
          return (
            <li
              key={`${i}-${line.kind}`}
              className={cn("break-words", hidden && "invisible")}
              aria-hidden={hidden || undefined}
            >
              {line.kind === "agent" && (
                <span className="text-muted">
                  <span className="text-text/70">agent&gt;</span> {shown}
                </span>
              )}
              {line.kind === "cmd" && (
                <span className="text-text">
                  <span className="text-allow">$</span> {shown}
                </span>
              )}
              {line.kind === "out" && <span className="text-muted">{line.text}</span>}
              {line.kind === "verdict" && (
                <AnimatePresence>
                  <motion.span
                    key={animKey}
                    initial={
                      still
                        ? false
                        : line.verdict === "block"
                          ? { scale: 2.2, opacity: 0, rotate: -6 }
                          : { opacity: 0, x: -8 }
                    }
                    animate={{
                      scale: 1,
                      opacity: 1,
                      rotate: line.verdict === "block" ? -2 : 0,
                      x: 0,
                    }}
                    transition={{ type: "spring", stiffness: 520, damping: 22 }}
                    className={cn(
                      "my-1 inline-flex max-w-full origin-left items-center gap-2 border-2 px-2.5 py-1 font-bold uppercase tracking-label",
                      VERDICT_CLS[line.verdict],
                      line.verdict === "block" && "bg-block/10 text-sm",
                    )}
                  >
                    {VERDICT_WORD[line.verdict]} · {line.text}
                  </motion.span>
                  {line.detail && <span className="ml-3 text-muted">{line.detail}</span>}
                </AnimatePresence>
              )}
              {caret && (
                <span
                  aria-hidden
                  className="ml-0.5 inline-block h-4 w-2 translate-y-0.5 animate-blink bg-text"
                />
              )}
            </li>
          );
        })}
      </ol>
      <p className="sr-only">
        {lines
          .map((l) => (l.kind === "verdict" ? `${VERDICT_WORD[l.verdict]} ${l.text}` : l.text))
          .join(". ")}
      </p>
    </figure>
  );
}

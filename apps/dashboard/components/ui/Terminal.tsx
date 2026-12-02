"use client";

import { memo, useEffect, useRef, useState } from "react";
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

/** Static markup for all lines (final state). Memoised: the replay loop mutates the DOM directly. */
const Lines = memo(function Lines({ lines }: { lines: TerminalLine[] }) {
  return (
    <ol className="space-y-1.5 p-4 sm:p-5" aria-hidden>
      {lines.map((line, i) => (
        <li key={`${i}-${line.kind}`} data-line={i} className="break-words">
          {line.kind === "agent" && (
            <span className="text-muted">
              <span className="text-text/70">agent&gt;</span> <span data-t>{line.text}</span>
            </span>
          )}
          {line.kind === "cmd" && (
            <span className="text-text">
              <span className="text-allow">$</span> <span data-t>{line.text}</span>
            </span>
          )}
          {line.kind === "out" && <span className="text-muted">{line.text}</span>}
          {line.kind === "verdict" && (
            <>
              <span
                data-v={line.verdict}
                className={cn(
                  "ag-verdict my-1 inline-flex max-w-full origin-left items-center gap-2 border-2 px-2.5 py-1 font-bold uppercase tracking-label",
                  VERDICT_CLS[line.verdict],
                  line.verdict === "block" && "-rotate-2 bg-block/10 text-sm",
                )}
              >
                {VERDICT_WORD[line.verdict]} · {line.text}
              </span>
              {line.detail && <span className="ml-3 text-muted">{line.detail}</span>}
            </>
          )}
          {typed(line) && (
            <span
              aria-hidden
              data-caret
              className="ml-0.5 hidden h-4 w-2 translate-y-0.5 animate-blink bg-text"
            />
          )}
        </li>
      ))}
    </ol>
  );
});

/**
 * Terminal replay. SSR/no-JS/reduced-motion render the final state. On the client, after load
 * + idle, one timer loop types `agent`/`cmd` lines by writing DOM text directly (no React
 * re-render per character). Verdict stamps use CSS keyframes.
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
  const fig = useRef<HTMLElement>(null);
  const [live, setLive] = useState(false);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  useEffect(() => {
    if (!animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = fig.current;
    if (!root) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let step = 0;
    let chars = 0;
    const items = () => Array.from(root.querySelectorAll<HTMLLIElement>("li[data-line]"));

    const reset = () => {
      items().forEach((li) => {
        li.style.visibility = "hidden";
        const t = li.querySelector<HTMLElement>("[data-t]");
        if (t) t.textContent = "";
        li.querySelector<HTMLElement>("[data-v]")?.classList.remove("ag-stamp", "ag-slide");
        li.querySelector<HTMLElement>("[data-caret]")?.classList.add("hidden");
      });
      step = 0;
      chars = 0;
    };

    const tick = () => {
      if (stopped) return;
      if (pausedRef.current) {
        timer = setTimeout(tick, 150);
        return;
      }
      const els = items();
      if (step >= lines.length) {
        if (!loop) return;
        timer = setTimeout(() => {
          reset();
          tick();
        }, 3400);
        return;
      }
      const line = lines[step]!;
      const li = els[step]!;
      li.style.visibility = "visible";
      const caret = li.querySelector<HTMLElement>("[data-caret]");
      if (typed(line) && chars < line.text.length) {
        caret?.classList.remove("hidden");
        chars++;
        const t = li.querySelector<HTMLElement>("[data-t]");
        if (t) t.textContent = line.text.slice(0, chars);
        timer = setTimeout(tick, speed + Math.random() * speed);
        return;
      }
      caret?.classList.add("hidden");
      if (line.kind === "verdict") {
        const v = li.querySelector<HTMLElement>("[data-v]");
        v?.classList.add(line.verdict === "block" ? "ag-stamp" : "ag-slide");
        if (line.verdict === "block") {
          root.classList.remove("ag-shake");
          void root.offsetWidth;
          root.classList.add("ag-shake");
        }
      }
      const delay = line.kind === "verdict" ? 520 : typed(line) ? 180 : 120;
      step++;
      chars = 0;
      timer = setTimeout(tick, delay);
    };

    const w = window as Window & { requestIdleCallback?: (f: () => void, o?: object) => number };
    const begin = () => {
      if (stopped) return;
      setLive(true);
      reset();
      tick();
    };
    const kick = () =>
      w.requestIdleCallback
        ? w.requestIdleCallback(begin, { timeout: 2000 })
        : setTimeout(begin, 500);
    if (document.readyState === "complete") kick();
    else window.addEventListener("load", kick, { once: true });

    return () => {
      stopped = true;
      window.removeEventListener("load", kick);
      if (timer) clearTimeout(timer);
      items().forEach((li) => {
        li.style.visibility = "";
        const i = Number(li.dataset.line);
        const t = li.querySelector<HTMLElement>("[data-t]");
        const l = lines[i];
        if (t && l) t.textContent = l.text;
      });
    };
  }, [animate, lines, loop, speed]);

  return (
    <figure
      ref={fig}
      className={cn(
        "relative overflow-hidden border border-line bg-surface font-mono text-[13px] leading-relaxed shadow-[0_40px_120px_-40px_rgba(255,59,48,0.25)]",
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
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-pressed={paused}
          className={cn(
            "ag-label border border-line px-2 py-0.5 transition-colors hover:border-text/50 hover:text-text",
            !live && "invisible",
          )}
          tabIndex={live ? 0 : -1}
        >
          {paused ? "▶ Play" : "❚❚ Pause"}
        </button>
      </figcaption>
      <Lines lines={lines} />
      <p className="sr-only">
        {lines
          .map((l) => (l.kind === "verdict" ? `${VERDICT_WORD[l.verdict]} ${l.text}` : l.text))
          .join(". ")}
      </p>
    </figure>
  );
}

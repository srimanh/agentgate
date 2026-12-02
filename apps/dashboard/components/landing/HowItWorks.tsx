"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/components/ui/cn";
import { afterIdle } from "@/lib/idle";
import { FAMILIES, VERDICT_EXAMPLES as EX } from "@/lib/landing-rules";

type Step = {
  n: string;
  title: string;
  body: string;
  stage: "agent" | "hook" | "policy" | "verdict";
};

const STEPS: Step[] = [
  {
    n: "01",
    title: "Agent",
    stage: "agent",
    body: "Claude Code, Cursor or Codex decides to run a tool: a shell command, a file write, an MCP call.",
  },
  {
    n: "02",
    title: "Hook",
    stage: "hook",
    body: "AgentGate's pre-tool hook intercepts the call before it executes. Nothing runs yet.",
  },
  {
    n: "03",
    title: "Policy",
    stage: "policy",
    body: "The action is parsed and matched against built-in rules and policy packs, in-process. No network call.",
  },
  {
    n: "04",
    title: "Verdict",
    stage: "verdict",
    body: "One of three answers comes back. The agent only proceeds on ALLOW, or after a human approves.",
  },
];

const VERDICTS = [
  {
    v: "allow",
    word: "ALLOW",
    cmd: EX.allow.input,
    why: `[${EX.allow.rule}] · no rule matched`,
    cls: "text-allow border-allow",
  },
  {
    v: "ask",
    word: "ASK",
    cmd: EX.ask.input,
    why: `[${EX.ask.rule}] → Slack`,
    cls: "text-ask border-ask",
  },
  {
    v: "block",
    word: "BLOCK",
    cmd: EX.block.input,
    why: `[${EX.block.rule}] · denied`,
    cls: "text-block border-block",
  },
] as const;

function Stage({ active }: { active: number }) {
  const at = (i: number) => (active >= i ? "opacity-100" : "opacity-50");
  return (
    <div className="relative flex h-full flex-col justify-center gap-4 border border-line bg-surface/80 p-5 font-mono text-[13px] sm:p-8">
      <span className="ag-label absolute right-4 top-3 tabular-nums">
        stage {String(active + 1).padStart(2, "0")}/04
      </span>
      <div className={cn("transition-opacity duration-500", at(0))}>
        <p className="ag-label">agent · claude-code</p>
        <p className="mt-2 text-text">
          <span className="text-text/60">tool_use</span> Bash
          <span className="text-muted">
            {" "}
            {"{"} command: &quot;…&quot; {"}"}
          </span>
        </p>
      </div>
      <Arrow on={active >= 1} />
      <div
        className={cn(
          "border border-dashed px-3 py-2 transition-all duration-500",
          active >= 1 ? "border-text/60 text-text" : "border-line text-muted",
          at(1),
        )}
      >
        PreToolUse hook → agentgate check
      </div>
      <Arrow on={active >= 2} />
      <pre
        className={cn(
          "border border-line bg-bg px-3 py-2 text-[12px] leading-relaxed text-muted transition-opacity duration-500",
          at(2),
        )}
      >
        {"match "}
        {FAMILIES.map((f) => (
          <span key={f} className="text-text">
            {f}{" "}
          </span>
        ))}
      </pre>
      <Arrow on={active >= 3} />
      <ul className="grid gap-2">
        {VERDICTS.map((x, i) => (
          <li
            key={x.v}
            className={cn(
              "flex flex-col gap-1 border-l-2 bg-bg px-3 py-2 transition-all duration-500 sm:flex-row sm:items-center sm:gap-3",
              x.cls,
              active >= 3 ? "translate-x-0 opacity-100" : "translate-x-2 opacity-60",
            )}
            style={{ transitionDelay: active >= 3 ? `${i * 120}ms` : "0ms" }}
          >
            <span className="w-14 shrink-0 font-bold tracking-label">{x.word}</span>
            <code className="truncate text-text">$ {x.cmd}</code>
            <span className="text-[12px] text-muted sm:ml-auto sm:shrink-0">{x.why}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Arrow({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={cn("ml-3 h-5 w-px transition-colors duration-500", on ? "bg-text/60" : "bg-line")}
    />
  );
}

/**
 * Pinned scroll sequence (GSAP ScrollTrigger, lg+ only). Scroll progress drives the active
 * step. On small screens and under reduced motion it renders the final state, unpinned.
 */
export function HowItWorks() {
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(3);
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const mq = window.matchMedia("(min-width: 1024px) and (prefers-reduced-motion: no-preference)");
    if (!mq.matches) return;
    let kill = () => {};
    let off = false;
    const cancel = afterIdle(() => {
      void Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(
        ([{ gsap }, { ScrollTrigger }]) => {
          if (off) return;
          gsap.registerPlugin(ScrollTrigger);
          setActive(0);
          setPinned(true);
          const st = ScrollTrigger.create({
            trigger: el,
            start: "top top",
            end: "+=110%",
            pin: true,
            scrub: true,
            onUpdate: (s) => {
              setActive(Math.min(3, Math.floor(s.progress * 4.4)));
              el.style.setProperty("--hand", String(Math.max(0, (s.progress - 0.7) / 0.3)));
            },
          });
          kill = () => st.kill();
        },
      );
    });
    return () => {
      off = true;
      cancel();
      kill();
    };
  }, []);

  return (
    <div
      ref={root}
      className="ag-how relative isolate bg-bg lg:grid lg:min-h-screen lg:place-content-center"
    >
      <span aria-hidden className="ag-how-hand" />
      <div className="mx-auto grid w-full max-w-7xl items-center gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[1fr_1.15fr] lg:gap-16 lg:py-10">
        <div className="flex flex-col">
          <p className="ag-label flex items-center gap-3">
            <span className="bg-text px-1.5 py-0.5 text-bg">[MECHANISM]</span>
            <span>How it works</span>
            <span aria-hidden className="h-px flex-1 bg-line" />
          </p>
          <h2
            id="how"
            className="mt-6 font-cond text-[2.6rem] font-bold uppercase leading-[0.92] sm:text-6xl"
          >
            Every tool call passes the gate first.
          </h2>
          <ol className="mt-8 border-t border-line">
            {STEPS.map((s, i) => (
              <li
                key={s.n}
                className={cn(
                  "relative grid grid-cols-[3rem_1fr] gap-x-4 border-b border-line py-4 transition-colors duration-300",
                  i === active ? "text-text" : "text-muted",
                )}
                aria-current={i === active ? "step" : undefined}
              >
                <span
                  aria-hidden
                  className={cn(
                    "absolute left-0 top-0 h-px bg-text transition-all duration-500",
                    i <= active ? "w-full" : "w-0",
                  )}
                />
                <span className="font-mono text-xs tabular-nums">{s.n}</span>
                <span className="font-cond text-xl font-bold uppercase">{s.title}</span>
                <span
                  className={cn(
                    "col-start-2 overflow-hidden text-sm leading-relaxed text-muted transition-all duration-500",
                    !pinned || i === active ? "mt-2 max-h-24 opacity-100" : "max-h-0 opacity-0",
                  )}
                >
                  {s.body}
                </span>
              </li>
            ))}
          </ol>
        </div>
        <Stage active={active} />
      </div>
    </div>
  );
}

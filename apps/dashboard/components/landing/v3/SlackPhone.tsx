"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "@/lib/idle";
import { SLACK_RULE, VERDICT_EXAMPLES } from "@/lib/landing-rules";
import { mmss, tilt } from "@/lib/motion";

type Phase = "waiting" | "typing" | "message" | "approved" | "denied" | "timeout";
const TIMEOUT = 900;

/**
 * Live Slack approval mock. SSR = the full message with working buttons (no JS: static
 * card). In view: "typing…" dots, then the message, then a live 15-minute countdown.
 * Approve / Deny are real buttons; Replay restarts. Phone tilts on fine-pointer move.
 */
export function SlackPhone() {
  const fig = useRef<HTMLElement>(null);
  const phone = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("message");
  const [left, setLeft] = useState(TIMEOUT);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  const play = useCallback(() => {
    clear();
    setLeft(TIMEOUT);
    if (prefersReducedMotion()) return setPhase("message");
    setPhase("typing");
    timers.current.push(setTimeout(() => setPhase("message"), 1400));
  }, []);

  // start when the phone scrolls into view (below the fold only)
  useEffect(() => {
    const el = fig.current;
    if (!el || prefersReducedMotion() || !("IntersectionObserver" in window)) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    setPhase("waiting");
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          io.disconnect();
          play();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      clear();
    };
  }, [play]);

  // countdown only while the request is pending
  useEffect(() => {
    if (phase !== "message") return;
    const t0 = Date.now() - (TIMEOUT - left) * 1000;
    const id = setInterval(() => {
      const v = TIMEOUT - (Date.now() - t0) / 1000;
      if (v <= 0) {
        setLeft(0);
        setPhase("timeout");
      } else setLeft(v);
    }, 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const move = (e: React.PointerEvent) => {
    const p = phone.current;
    if (!p || e.pointerType !== "mouse" || prefersReducedMotion()) return;
    const t = tilt(e.clientX, e.clientY, fig.current!.getBoundingClientRect(), 5);
    p.style.transform = `perspective(1000px) rotateX(${t.rx}deg) rotateY(${t.ry}deg)`;
  };
  const leave = () => {
    if (phone.current) phone.current.style.transform = "";
  };

  const shown = phase !== "waiting" && phase !== "typing";
  const done = phase === "approved" || phase === "denied" || phase === "timeout";
  const pct = (left / TIMEOUT) * 100;

  return (
    <figure
      ref={fig}
      onPointerMove={move}
      onPointerLeave={leave}
      className="relative mx-auto w-full max-w-[400px] lg:w-[400px]"
    >
      <span className="font-hand absolute -left-4 -top-10 -rotate-6 text-2xl leading-none text-crimson max-sm:left-0 sm:text-3xl">
        the on-call engineer, 2:14am
      </span>
      <div
        ref={phone}
        className="rounded-[2.6rem] border-[12px] border-[#111] bg-[#111] shadow-[12px_12px_0_0_#97192c] transition-transform duration-300 ease-out"
      >
        <div className="ag-night overflow-hidden rounded-[1.8rem] font-mono text-[14px]">
          <div className="flex items-center justify-between px-5 pb-1 pt-3 text-[11px] text-muted">
            <span>2:14</span>
            <span aria-hidden className="h-4 w-16 rounded-full bg-black" />
            <span>5G ▮▮▮</span>
          </div>
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <span className="text-text"># eng-oncall</span>
            <span className="ag-label">slack</span>
          </div>
          <div className="min-h-[430px] space-y-4 p-5" aria-live="polite">
            <div className="flex gap-3">
              <span
                aria-hidden
                className="grid h-9 w-9 shrink-0 grid-cols-3 gap-px border border-line p-1.5"
              >
                <span className="bg-allow" />
                <span className="bg-ask" />
                <span className="bg-block" />
              </span>
              <div className="min-w-0">
                <p className="text-text">
                  AgentGate <span className="ag-label">app · 2:14 am</span>
                </p>
                {!shown ? (
                  <p className="ag-typing mt-2 flex items-center gap-1 text-muted">
                    <span />
                    <span />
                    <span />
                    <span className="sr-only">AgentGate is typing</span>
                  </p>
                ) : (
                  <div className={phase === "message" ? "ag-pop" : ""}>
                    <p className="mt-1 font-bold text-ask">⏸ Approval needed</p>
                    <p className="mt-1 text-muted">claude-code wants to run:</p>
                  </div>
                )}
              </div>
            </div>
            {shown && (
              <div className="space-y-4">
                <pre className="overflow-hidden whitespace-pre-wrap break-all border-l-2 border-ask bg-surface px-3 py-2.5 text-[13px] text-text">
                  {VERDICT_EXAMPLES.ask.input}
                </pre>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
                  <dt className="text-muted">rule</dt>
                  <dd className="text-text">{SLACK_RULE}</dd>
                  <dt className="text-muted">target</dt>
                  <dd className="text-text">{VERDICT_EXAMPLES.ask.target}</dd>
                  <dt className="text-muted">repo</dt>
                  <dd className="text-text">acme/api</dd>
                  <dt className="text-muted">timeout</dt>
                  <dd className="text-text tabular-nums">
                    {done ? "—" : `${mmss(left)} left → deny`}
                  </dd>
                </dl>
                {!done && (
                  <div aria-hidden className="h-1 bg-line">
                    <div
                      className="h-full bg-ask transition-[width] duration-200 ease-linear"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}
                {!done ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-cursor="APPROVE"
                      onClick={() => {
                        clear();
                        setPhase("approved");
                      }}
                      className="min-h-11 border border-allow bg-allow px-3 py-2.5 text-center font-bold text-bg transition hover:brightness-110 active:scale-95"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      data-cursor="DENY"
                      onClick={() => {
                        clear();
                        setPhase("denied");
                      }}
                      className="min-h-11 border border-line px-3 py-2.5 text-center text-text transition hover:border-block hover:text-block active:scale-95"
                    >
                      Deny
                    </button>
                  </div>
                ) : (
                  <div className="ag-pop space-y-3">
                    <p
                      className={`flex items-center gap-2 border px-3 py-2.5 ${
                        phase === "approved"
                          ? "border-allow/50 bg-allow/10 text-allow"
                          : "border-block/50 bg-block/10 text-block"
                      }`}
                    >
                      <span aria-hidden>{phase === "approved" ? "✓" : "✕"}</span>
                      {phase === "approved"
                        ? "Approved by you · agent resumed"
                        : phase === "denied"
                          ? "Denied · agent stopped"
                          : "No answer in 15 min · denied"}
                    </p>
                    <button
                      type="button"
                      data-cursor="REPLAY"
                      onClick={play}
                      className="ag-label inline-flex min-h-11 items-center gap-2 border border-line px-3 text-text transition hover:border-text active:scale-95"
                    >
                      ↻ Replay
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      <figcaption className="ag-tag mt-5 text-center text-label">
        fig. 03 · approval flow · try the buttons · illustrative mockup
      </figcaption>
    </figure>
  );
}

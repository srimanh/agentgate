"use client";

import { useEffect, useMemo, useState } from "react";
import { SHIPPED_RULES } from "@/lib/landing-rules";
import {
  DEFAULT_TOGGLES,
  type Line,
  PREVIEW,
  RULE_LINES,
  type Tok,
  type ToggleKey,
  type Toggles,
  buildLines,
  flip,
  lineText,
} from "@/lib/policy-model";
import type { PreviewRow } from "@/lib/policy-preview";

const TOK: Record<NonNullable<Tok["k"]>, string> = {
  key: "text-[#1d4ed8]",
  str: "text-[#006b45]",
  num: "text-[#7a4f00]",
  bool: "font-bold text-[#b3121b]",
  com: "italic text-[#6b675e]",
  punct: "text-[#45423b]",
};
/** Default-policy verdicts, known statically (test/landing-v3.test.ts proves them). */
const STATIC: PreviewRow[] = PREVIEW.map((p) => ({
  input: p.input,
  verdict: "block",
  rule: p.rule,
}));

/**
 * "Rules your team reviews like code": a small, honest code editor. Rule chips highlight
 * their YAML lines; "Try it" makes rule lines toggleable and re-runs the real engine
 * (lazy chunk) for a live verdict preview.
 */
export function PolicyEditor() {
  const [tg, setTg] = useState<Toggles>(DEFAULT_TOGGLES);
  const [tryMode, setTryMode] = useState(false);
  const [hot, setHot] = useState<string | null>(null);
  const [active, setActive] = useState("block_drop");
  const [tab, setTab] = useState<"yaml" | "diff">("yaml");
  const [rows, setRows] = useState<PreviewRow[]>(STATIC);

  const lines = useMemo(() => buildLines(tg), [tg]);
  const base = useMemo(() => buildLines(DEFAULT_TOGGLES), []);
  const hotLines = new Set(hot ? RULE_LINES[hot] : []);
  const ln = lines.findIndex((l) => l.id === active);
  const col = ln >= 0 ? lineText(lines[ln]).length + 1 : 1;
  const changed = lines.filter((l, i) => lineText(l) !== lineText(base[i]));

  useEffect(() => {
    if (tg === DEFAULT_TOGGLES) return setRows(STATIC);
    let live = true;
    void import("@/lib/policy-preview").then(({ preview }) => live && setRows(preview(tg)));
    return () => {
      live = false;
    };
  }, [tg]);

  const toggle = (k: ToggleKey) => {
    setActive(k);
    setTg((t) => flip(t, k));
  };

  return (
    <div className="grid gap-12 lg:grid-cols-[1fr_1.25fr] lg:gap-14">
      <div>
        <h2
          id="policy-h"
          data-split
          className="font-cond text-[2.6rem] font-bold uppercase leading-[0.92] tracking-[-0.01em] sm:text-6xl lg:text-7xl"
        >
          Rules your team reviews like code.
        </h2>
        <p data-fx="rise" className="mt-8 max-w-lg text-xl leading-relaxed">
          One YAML file in your repo. Changes go through pull requests, so “what is the agent
          allowed to do?” has an answer, an author and a history.
        </p>
        <h3 className="ag-tag mt-12 font-bold">Rules that ship today · hover to find them</h3>
        <ul data-fx="stagger" className="mt-4 flex flex-wrap gap-2">
          {SHIPPED_RULES.map((r) => (
            <li key={r}>
              <button
                type="button"
                data-cursor="FIND"
                aria-pressed={hot === r}
                onMouseEnter={() => setHot(r)}
                onMouseLeave={() => setHot(null)}
                onFocus={() => setHot(r)}
                onBlur={() => setHot(null)}
                onClick={() => {
                  setHot(r);
                  setActive(RULE_LINES[r][0]);
                }}
                className={`border-2 border-line px-2.5 py-1 font-mono text-[12px] transition-[transform,background,box-shadow] hover:-translate-y-0.5 hover:shadow-[3px_3px_0_0_#111] active:translate-y-0 active:shadow-none ${
                  hot === r ? "bg-amber" : "bg-bg"
                }`}
              >
                {r}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <figure className="relative min-w-0">
        <span className="font-hand absolute -top-8 right-2 rotate-3 text-2xl leading-none text-crimson sm:right-8 sm:text-3xl">
          this line saves SaaStr ↓
        </span>
        <div className="overflow-hidden border-2 border-line bg-[#fbf9f4] shadow-[8px_8px_0_0_#111]">
          {/* window chrome */}
          <div className="flex items-center gap-3 border-b-2 border-line bg-[#ebe6da] pl-3">
            <span aria-hidden className="flex gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#b3121b]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#ffb000]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#006b45]" />
            </span>
            <div role="tablist" aria-label="Editor files" className="flex">
              {(
                [
                  ["yaml", "agentgate.yaml"],
                  ["diff", `diff${changed.length ? ` (${changed.length})` : ""}`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={`ag-tag min-h-10 border-l-2 border-line px-3 transition-colors ${
                    tab === id ? "bg-[#fbf9f4] font-bold" : "text-label hover:bg-[#f4f1ea]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              data-cursor={tryMode ? "DONE" : "EDIT"}
              aria-pressed={tryMode}
              onClick={() => {
                setTryMode((v) => !v);
                setTab("yaml");
              }}
              className={`ag-tag ml-auto min-h-10 border-l-2 border-line px-3 font-bold transition-colors ${
                tryMode ? "bg-[#111] text-[#f4f1ea]" : "bg-amber hover:bg-[#ffc247]"
              }`}
            >
              {tryMode ? "✓ Done" : "▶ Try it"}
            </button>
          </div>

          {tab === "yaml" ? (
            <div
              role="tabpanel"
              aria-label="agentgate.yaml"
              className="overflow-x-auto py-3 font-mono text-[12.5px] leading-[1.75] sm:text-[13px]"
            >
              <ol className="min-w-max">
                {lines.map((l, i) => (
                  <EditorLine
                    key={l.id}
                    n={i + 1}
                    line={l}
                    active={l.id === active}
                    hot={hotLines.has(l.id)}
                    changed={lineText(l) !== lineText(base[i])}
                    tryMode={tryMode}
                    onPick={() => setActive(l.id)}
                    onToggle={() => l.toggle && toggle(l.toggle)}
                  />
                ))}
              </ol>
            </div>
          ) : (
            <div
              role="tabpanel"
              aria-label="diff"
              className="overflow-x-auto p-4 font-mono text-[13px]"
            >
              {changed.length === 0 ? (
                <p className="text-label">No changes yet. Press “Try it” and flip a rule.</p>
              ) : (
                <ul className="space-y-0.5">
                  {changed.map((l) => {
                    const i = lines.indexOf(l);
                    return (
                      <li key={l.id}>
                        <p className="whitespace-pre bg-[#b3121b]/10 text-[#b3121b]">
                          - {lineText(base[i])}
                        </p>
                        <p className="whitespace-pre bg-[#006b45]/10 text-[#006b45]">
                          + {lineText(l)}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* live verdict preview */}
          <div className="border-t-2 border-line bg-[#111] px-4 py-3 font-mono text-[12px] text-[#ededed]">
            <p className="ag-tag mb-2 flex justify-between text-[#a3a3ad]">
              <span>verdict preview · real engine</span>
              {tg !== DEFAULT_TOGGLES && (
                <button
                  type="button"
                  onClick={() => setTg(DEFAULT_TOGGLES)}
                  className="underline underline-offset-4 hover:text-white"
                >
                  reset
                </button>
              )}
            </p>
            <ul className="grid gap-1" aria-live="polite">
              {rows.map((r) => (
                <li key={r.input} className="flex items-center gap-3">
                  <span
                    className={`w-14 shrink-0 border px-1 text-center font-bold uppercase ${
                      {
                        allow: "border-[#00d084] text-[#00d084]",
                        ask: "border-[#ffc247] text-[#ffc247]",
                        block: "border-[#ff3b30] text-[#ff3b30]",
                      }[r.verdict]
                    }`}
                  >
                    {r.verdict}
                  </span>
                  <code className="truncate">$ {r.input}</code>
                  <span className="ml-auto hidden shrink-0 text-[#a3a3ad] sm:inline">
                    [{r.rule}]
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* status bar */}
          <p className="ag-tag flex flex-wrap items-center gap-x-4 gap-y-1 border-t-2 border-line bg-[#ebe6da] px-4 py-1.5 text-[#45423b]">
            <span>YAML</span>
            <span className="tabular-nums">
              Ln {ln + 1}, Col {col}
            </span>
            <span className="text-[#006b45]">✓ policy valid</span>
            <span className="ml-auto">
              {tryMode ? "editing · click a rule line" : "PR #42 · 2 approvals"}
            </span>
          </p>
        </div>
      </figure>
    </div>
  );
}

function EditorLine({
  n,
  line,
  active,
  hot,
  changed,
  tryMode,
  onPick,
  onToggle,
}: {
  n: number;
  line: Line;
  active: boolean;
  hot: boolean;
  changed: boolean;
  tryMode: boolean;
  onPick: () => void;
  onToggle: () => void;
}) {
  const body = (
    <>
      {"  ".repeat(line.indent)}
      {line.toks.map((t, i) => (
        <span key={i} className={t.k ? TOK[t.k] : ""}>
          {t.t}
        </span>
      ))}
      {active && <span aria-hidden className="ag-caret ml-px" />}
    </>
  );
  return (
    <li
      onClick={onPick}
      className={`grid grid-cols-[3rem_0.75rem_1fr] pr-6 transition-colors ${
        hot ? "bg-amber/50" : active ? "bg-[#111]/[0.06]" : ""
      }`}
    >
      <span
        aria-hidden
        className={`select-none pr-3 text-right tabular-nums ${active ? "text-[#111]" : "text-[#9a958a]"}`}
      >
        {n}
      </span>
      <span aria-hidden className="select-none text-center">
        {changed ? (
          <span className="text-[#ffb000]">▍</span>
        ) : hot ? (
          <span className="text-[#b3121b]">●</span>
        ) : (
          ""
        )}
      </span>
      {tryMode && line.toggle ? (
        <button
          type="button"
          data-cursor="FLIP"
          onClick={(e) => {
            e.stopPropagation();
            onToggle();
          }}
          className="-ml-1 whitespace-pre rounded-sm px-1 text-left outline-dashed outline-1 outline-[#b3121b]/40 transition hover:bg-amber/40 active:scale-[0.98]"
          aria-label={`Toggle ${lineText(line).trim()}`}
        >
          {body}
        </button>
      ) : (
        <span className="whitespace-pre">{body}</span>
      )}
    </li>
  );
}

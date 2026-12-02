"use client";

import { useId, useMemo, useState } from "react";
import { Badge } from "@/components/ui";
import { EXAMPLES, evaluate, type PlayTool } from "@/lib/playground";

const TOOLS: PlayTool[] = ["shell", "sql"];
const VCLS = { allow: "text-allow", ask: "text-ask", block: "text-block" } as const;

/** Live in-browser playground: every keystroke runs the real engine locally. */
export default function Playground() {
  const [tool, setTool] = useState<PlayTool>("shell");
  const [input, setInput] = useState<string>(EXAMPLES[0].input);
  const result = useMemo(() => evaluate(tool, input), [tool, input]);
  const inputId = useId();

  return (
    <div className="grid border border-line bg-surface/90 lg:grid-cols-[1.1fr_1fr]">
      <div className="flex flex-col gap-5 border-line p-5 sm:p-6 max-lg:border-b lg:border-r">
        <div role="radiogroup" aria-label="Tool" className="flex items-center gap-2">
          <span className="ag-label mr-1">tool</span>
          {TOOLS.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={tool === t}
              onClick={() => setTool(t)}
              className={`min-h-11 border px-4 font-mono text-xs uppercase tracking-label transition-colors ${
                tool === t
                  ? "border-text bg-text text-bg"
                  : "border-line text-muted hover:text-text"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <label htmlFor={inputId} className="sr-only">
          {tool === "sql" ? "SQL statement" : "Shell command"} to check
        </label>
        <div className="flex border border-line bg-bg">
          <span aria-hidden className="select-none px-3 pt-3 font-mono text-sm text-muted">
            {tool === "sql" ? "sql>" : "$"}
          </span>
          <textarea
            id={inputId}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={3}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder={tool === "sql" ? "DROP TABLE users" : "rm -rf /"}
            className="h-[102px] w-full resize-none bg-transparent py-3 pr-3 font-mono text-sm text-text placeholder:text-muted"
          />
        </div>
        <ul className="flex flex-wrap gap-2" aria-label="Examples">
          {EXAMPLES.map((x) => (
            <li key={x.input}>
              <button
                type="button"
                onClick={() => {
                  setTool(x.tool);
                  setInput(x.input);
                }}
                className="min-h-11 border border-line px-3 py-3 font-mono text-xs text-muted transition-colors hover:border-text hover:text-text"
              >
                {x.input}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex min-h-[320px] flex-col p-5 sm:p-6" aria-live="polite">
        {result ? (
          <>
            <div className="flex items-center justify-between gap-3">
              <Badge verdict={result.verdict} className="text-sm">
                {result.verdict}
              </Badge>
              <span className="ag-label">verdict</span>
            </div>
            <dl className="mt-6 grid grid-cols-[5.5rem_1fr] gap-x-4 gap-y-3 text-sm">
              <dt className="ag-label pt-0.5">rule</dt>
              <dd className={`break-all font-mono ${VCLS[result.verdict]}`}>{result.rule}</dd>
              <dt className="ag-label pt-0.5">pack</dt>
              <dd className="font-mono text-text">{result.pack}</dd>
              <dt className="ag-label pt-0.5">why</dt>
              <dd className="leading-relaxed text-text">{result.why}</dd>
              <dt className="ag-label pt-0.5">instead</dt>
              <dd className="leading-relaxed text-muted">
                {result.safer ?? (result.verdict === "allow" ? "Nothing to change." : "—")}
              </dd>
            </dl>
          </>
        ) : (
          <p className="ag-label my-auto">Type a command to see the verdict.</p>
        )}
        <p className="mt-auto flex items-center gap-2 border-t border-line pt-4 text-xs text-muted">
          <span aria-hidden className="h-1.5 w-1.5 bg-allow" />
          Runs entirely in your browser. No data leaves your browser.
        </p>
      </div>
    </div>
  );
}

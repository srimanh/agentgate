const BRANCHES = [
  { y: 50, c: "var(--ag-allow)", cls: "border-allow text-allow", t: "ALLOW", s: "run" },
  { y: 130, c: "var(--ag-ask)", cls: "border-ask text-ask", t: "ASK", s: "slack → human" },
  { y: 210, c: "var(--ag-block)", cls: "border-block text-block", t: "BLOCK", s: "deny + log" },
];

/** Schematic: hook → policy → three verdict branches. SVG on sm+, stacked HTML on phones. */
export function GateDiagram() {
  return (
    <figure className="flex h-full flex-col">
      <svg
        viewBox="0 0 520 260"
        role="img"
        aria-labelledby="gd-t"
        className="hidden h-auto w-full font-mono sm:block"
      >
        <title id="gd-t">
          Tool call enters the hook, is matched by policy, and exits as allow, ask or block.
        </title>
        <g fontSize="12" letterSpacing="1.5">
          <rect x="1" y="110" width="110" height="40" fill="none" stroke="#3a3a40" />
          <text x="56" y="134" fill="#ededed" textAnchor="middle">
            TOOL CALL
          </text>
          <line x1="111" y1="130" x2="160" y2="130" stroke="#3a3a40" />
          <rect x="160" y="100" width="130" height="60" fill="#0b0b0c" stroke="#ededed" />
          <text x="225" y="126" fill="#ededed" textAnchor="middle">
            HOOK
          </text>
          <text x="225" y="145" fill="#a3a3ad" textAnchor="middle" fontSize="11">
            policy.yaml
          </text>
          {BRANCHES.map((b) => (
            <g key={b.t}>
              <path
                d={`M290 130 C 330 130, 330 ${b.y}, 370 ${b.y}`}
                fill="none"
                stroke={b.c}
                strokeWidth="1.5"
                className="ag-flow"
              />
              <rect x="370" y={b.y - 24} width="148" height="48" fill="#050505" stroke={b.c} />
              <text x="382" y={b.y - 4} fill={b.c} fontWeight="700">
                {b.t}
              </text>
              <text x="382" y={b.y + 14} fill="#a3a3ad" fontSize="11" letterSpacing="0.5">
                {b.s}
              </text>
            </g>
          ))}
        </g>
      </svg>
      <ol
        aria-label="Decision path"
        className="flex flex-col items-stretch gap-0 font-mono text-[13px] sm:hidden"
      >
        <li className="border border-line px-3 py-2 text-text">TOOL CALL</li>
        <li aria-hidden className="ml-4 h-4 w-px bg-line" />
        <li className="border border-text bg-surface px-3 py-2 text-text">
          HOOK <span className="text-muted">· policy.yaml</span>
        </li>
        <li aria-hidden className="ml-4 h-4 w-px bg-line" />
        <li>
          <ul className="grid gap-2">
            {BRANCHES.map((b) => (
              <li
                key={b.t}
                className={`flex items-center justify-between border-l-2 bg-bg px-3 py-2 ${b.cls}`}
              >
                <span className="font-bold tracking-label">{b.t}</span>
                <span className="text-muted">{b.s}</span>
              </li>
            ))}
          </ul>
        </li>
      </ol>
    </figure>
  );
}

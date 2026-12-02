/** Simple schematic: hook → policy → three verdict branches. Decorative; text equivalent below. */
export function GateDiagram() {
  const branches = [
    { y: 50, c: "var(--ag-allow)", t: "ALLOW", s: "run" },
    { y: 130, c: "var(--ag-ask)", t: "ASK", s: "slack → human" },
    { y: 210, c: "var(--ag-block)", t: "BLOCK", s: "deny + log" },
  ];
  return (
    <figure className="flex h-full flex-col">
      <svg
        viewBox="0 0 520 260"
        role="img"
        aria-labelledby="gd-t"
        className="h-auto w-full font-mono"
      >
        <title id="gd-t">
          Tool call enters the hook, is matched by policy, and exits as allow, ask or block.
        </title>
        <g fontSize="11" letterSpacing="1.5">
          <rect x="1" y="110" width="110" height="40" fill="none" stroke="#3a3a40" />
          <text x="56" y="134" fill="#ededed" textAnchor="middle">
            TOOL CALL
          </text>
          <line x1="111" y1="130" x2="160" y2="130" stroke="#3a3a40" />
          <rect x="160" y="100" width="130" height="60" fill="#0b0b0c" stroke="#ededed" />
          <text x="225" y="126" fill="#ededed" textAnchor="middle">
            HOOK
          </text>
          <text x="225" y="144" fill="#a3a3ad" textAnchor="middle" fontSize="10">
            policy.yaml
          </text>
          {branches.map((b) => (
            <g key={b.t}>
              <path
                d={`M290 130 C 330 130, 330 ${b.y}, 370 ${b.y}`}
                fill="none"
                stroke={b.c}
                strokeWidth="1.5"
                className="ag-flow"
              />
              <rect x="370" y={b.y - 18} width="148" height="36" fill="#050505" stroke={b.c} />
              <text x="382" y={b.y + 4} fill={b.c} fontWeight="700">
                {b.t}
              </text>
              <text x="506" y={b.y + 4} fill="#a3a3ad" fontSize="10" textAnchor="end">
                {b.s}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </figure>
  );
}

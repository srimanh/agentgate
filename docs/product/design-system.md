# AgentGate Console — design system

Visual foundation for the AgentGate web surfaces (`apps/dashboard`). Near-black console, mono micro-labels, visible grid, and three verdict colours that carry all meaning.

## Tokens

Defined as CSS variables in `apps/dashboard/app/globals.css` and mapped in `apps/dashboard/tailwind.config.ts`.

| Token     | Value     | Tailwind        | Use                                 |
| --------- | --------- | --------------- | ----------------------------------- |
| `bg`      | `#050505` | `bg-bg`         | Page canvas                         |
| `surface` | `#0b0b0c` | `bg-surface`    | Cards, terminal, ticker             |
| `line`    | `#1c1c1f` | `border-line`   | Hairlines, grid                     |
| `text`    | `#ededed` | `text-text`     | Primary text                        |
| `muted`   | `#8a8a93` | `text-muted`    | Secondary text, labels (AA on `bg`) |
| `allow`   | `#00d084` | `text-allow`    | ALLOW verdict only                  |
| `ask`     | `#ffc247` | `text-ask`      | ASK verdict, focus ring             |
| `block`   | `#ff3b30` | `text-block`    | BLOCK verdict only                  |

Fonts (via `next/font/google`): **JetBrains Mono** (`font-mono`, default body) and **Space Grotesk** (`font-display`, headlines, `tracking-tightest`).

Utilities: `.ag-label` (11px mono uppercase, `tracking-label`), `.ag-grain`, `.ag-shake`, `animate-marquee`, `animate-blink`.

## Components (`apps/dashboard/components/ui`)

| Component        | Purpose                                                                                       |
| ---------------- | --------------------------------------------------------------------------------------------- |
| `Badge`          | Verdict pill: `verdict="allow" \| "ask" \| "block" \| "neutral"`. Square dot + uppercase mono. |
| `Card`           | Surface with optional `label` / `index` header and corner ticks.                              |
| `Terminal`       | Typing replay of `TerminalLine[]` (`agent`, `cmd`, `out`, `verdict`). Pause button, loop. BLOCK lines stamp in with a shake. `animate={false}` or reduced motion = final state. |
| `Stat`           | `label` / `value` pair, for use inside a `<dl>`.                                              |
| `Ticker`         | Marquee of strings; pauses on hover; duplicate copy hidden from screen readers.               |
| `SectionLabel`   | `01 / INDEX` style numbered heading with trailing rule.                                       |
| `GridBackground` | Fixed decorative grid + film grain. Place once per page.                                      |
| `BootScreen`     | One-time per session boot overlay. Click / any key skips. Never shown under reduced motion.   |

```tsx
import { Badge, Terminal } from "@/components/ui";

<Badge verdict="block">denied</Badge>
<Terminal lines={[{ kind: "cmd", text: "rm -rf /" }, { kind: "verdict", verdict: "block", text: "fs.no-rm-root" }]} />
```

Site constants (metrics, incidents, nav) live in `apps/dashboard/lib/site.ts`.

## Do

- Keep pages monochrome; use verdict colours only when they mean allow / ask / block.
- Use `SectionLabel` numbering to give pages an index structure.
- Use mono for metadata, numbers (`tabular-nums`) and labels; display font for headlines only.
- Respect `prefers-reduced-motion` — global CSS already neuters animations; new JS motion must check `useReducedMotion()`.

## Don't

- Don't use red/green/amber decoratively (no green "success" buttons unrelated to verdicts).
- Don't add rounded pill shapes, gradients CTAs or blurred floating navbars.
- Don't add external images, Three.js or sound.
- Don't put text below `muted` contrast; never darker grey than `#8a8a93` on `#050505`.

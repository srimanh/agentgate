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

## Landing motion toolkit (v2)

| Piece | Where | Notes |
| --- | --- | --- |
| `GridBackground` | global | 88px grid at 7.5% white, 4-column guides on content edges (2 on mobile), grain 0.07. |
| `HeroBackdrop` / `GateField` | hero | OGL fragment shader (gate bars + scanline, cursor-warped, verdict-tinted). Lazy chunk, mounted on idle, paused off-screen / hidden tab. Static CSS `.ag-gate-static` fallback for reduced motion, no WebGL, Save-Data or ≤2 cores. |
| `SmoothScroll` | page | Lenis driven by GSAP ticker. Off under reduced motion. |
| `HowItWorks` | 04 | GSAP ScrollTrigger pin (lg+, motion allowed): Agent → Hook → Policy → ALLOW/ASK/BLOCK. Otherwise static final state. |
| `NumberTicker` (ui) | 03 stats | Counts up once in view; SSR renders final value (no CLS, crawlable); static under reduced motion. |
| `MobileMenu` | header < md | `MENU` toggle → full-screen numbered index; Esc closes, body scroll locked. |

Small uppercase labels: min 11px (12px ≥ sm), colour `--ag-label` `#a3a3ad` (lighter than `--ag-muted`).

Terminal: every line is laid out from the start (hidden until reached) so height never changes; all three verdicts land in ~5s, hold 3.4s, loop.

## Performance rules (landing)

- Effects start only after `load` + `requestIdleCallback` (`lib/idle.ts → afterIdle`): OGL shader, Lenis, GSAP ScrollTrigger, terminal replay.
- OGL shader: 30fps cap, DPR ≤ 1.5, paused off-screen/hidden. Skipped (static `.ag-gate-static` fallback) on coarse pointer, width < 768, reduced motion, Save-Data, `hardwareConcurrency ≤ 4`, no WebGL.
- `NumberTicker` and `Terminal` render final values on the server; animation writes DOM `textContent` directly, never React state per frame.
- `BootScreen` is a pure-CSS overlay above already-rendered content; a `<head>` script hides it on repeat visits / reduced motion before first paint.
- No `framer-motion` on `/` (CSS keyframes `ag-stamp`, `ag-slide`, `ag-fade-*`). gsap/lenis/ogl load as separate async chunks.
- Budget: Lighthouse mobile perf ≥ 85, TBT < 300ms, CLS 0.

## Paper theme + "Incident Report" landing (v3, #97)

The landing alternates **night** (console) and **paper** (case-file) chapters. Wrap a section in `.ag-paper` and every token re-points, so all `ui/` components work on paper unchanged; `.ag-night` restores console tokens inside a paper parent.

| Token (paper) | Value     | Contrast on `#f4f1ea` |
| ------------- | --------- | --------------------- |
| `bg`          | `#f4f1ea` | —                     |
| `surface`     | `#ebe6da` | —                     |
| `line`/`text` | `#111111` | 17:1                  |
| `muted`/`label` | `#45423b` | 9:1                 |
| `allow`       | `#006b45` | 6:1                   |
| `ask`         | `#7a4f00` | 6.6:1                 |
| `block`       | `#b3121b` | 5.9:1                 |

Signature duotone: `crimson #97192c` → `amber #ffb000` (Tailwind `text-crimson`, `text-amber`). Halftone illustrations live in `public/img/case-*.webp` (600×400, < 120 KB, procedurally rendered dot screen; illustrations, not photos).

Fonts: `font-cond` Archivo Narrow (uppercase chapter headlines), `font-serif` Newsreader (paper body, quotes), `font-hand` Caveat (max ~5 handwritten annotations per page). Serif + hand are `preload: false`.

Building blocks (`components/landing/v2/Paper.tsx`): `PaperChapter`, `FileTag` (`[CASE_01]` row), `Headline`, `Note` (marker annotation), `Src` (source link: every factual claim needs one), `BoxIcon`. `.ag-rubber` = rubber stamp; `.ag-paper-tex` = ruled paper texture.

Chapters: Boot → Hero (night) → Case file 01 Replit (paper, timeline) → Evidence board (paper, 4 cases) → Root cause numbers + CISO quote (night) → How it works (night, pinned) → Verdicts (paper) → `LiveChapter` slot (night; renders `components/landing/Playground.tsx` / `Proof.tsx` if they exist, else nothing) → Slack approvals (paper, phone) → Policy YAML (paper) → Install (night) → Manifesto (paper) → footer. Incident data + sources: `lib/incidents.ts`.

### Scroll FX (`ScrollFx.tsx`, no extra JS libs)

Mark elements with `data-fx="rise|stamp|develop|stagger|seq"`. After idle, elements **below the fold** get `.fx-arm` (hidden) and `.fx-on` when they enter (trigger at the viewport edge, reveals ≤ 500ms). Server HTML is always the final state; reduced motion never arms. `data-progress` writes `--p` (0–1) for scroll-drawn lines (`.ag-spine`). `data-count="N"` counts up once (800ms) when visible and always ends on the exact source value; never scroll-scrub factual numbers. `data-chapter="paper|night"` sections fade in from the previous chapter's colour (`--from`, `--t`) and use `content-visibility: auto`. `develop` = a 10px dot screen whose dots grow until they merge (`@property --r`). Newsreader/Caveat classes are applied after `load` (`data-late-fonts`) to keep them off the LCP path.

### Accuracy rule

Every rule id or verdict on the landing page comes from `lib/landing-rules.ts`. `test/landing-rules.test.ts` checks each id against the engine's `KNOWN_RULE_IDS` (`agentgate/src/browser`) and re-runs each example through `decide()`. Add new ids there, never inline.

## Playground and proof (v3)

| Piece | Where | Notes |
| --- | --- | --- |
| `PlaygroundLazy` / `Playground` | 06 | Real engine + default policy (`agentgate/src/browser`) in a lazy chunk, fetched when the section is within 400px of view. `PlaygroundSkeleton` (server-rendered, same footprint) avoids CLS. `node:module` is shimmed in the client bundle to the PostgreSQL-only `node-sql-parser` build (`next.config.mjs`). No network calls. |
| `IncidentWall` | 07 | Data in `lib/proof.ts`; each card links its source and the rule that stops it. |
| `BypassLog`, `ComparisonTable` | 08, 09 | Neutral colours only; comparison notes keep "partial" cells honest. |

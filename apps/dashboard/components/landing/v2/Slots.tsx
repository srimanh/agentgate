import type { ComponentType } from "react";

/**
 * Optional slots for components built in a parallel PR (`components/landing/Playground.tsx`,
 * `components/landing/Proof.tsx`). Resolved at build time with webpack's require.context: if the
 * files don't exist yet the context is empty and the slot (and its chapter) renders nothing.
 */
type Ctx = { keys(): string[]; (id: string): Record<string, unknown> };
type Req = { context(dir: string, deep: boolean, re: RegExp): Ctx };

function load(get: () => Ctx, name: string): ComponentType | null {
  try {
    const ctx = get();
    const key = ctx.keys()[0];
    if (!key) return null;
    const mod = ctx(key);
    const C = mod[name] ?? mod.default;
    return typeof C === "function" ? (C as ComponentType) : null;
  } catch {
    return null;
  }
}

const Playground = load(
  () => (require as unknown as Req).context("..", false, /^\.\/Playground\.tsx$/),
  "Playground",
);
const Proof = load(
  () => (require as unknown as Req).context("..", false, /^\.\/Proof\.tsx$/),
  "Proof",
);

export function PlaygroundSlot() {
  return Playground ? <Playground /> : null;
}

export function ProofSlot() {
  return Proof ? <Proof /> : null;
}

/** Chapter 07 (night): renders only when at least one slot component exists. */
export function LiveChapter() {
  if (!Playground && !Proof) return null;
  return (
    <section id="playground" aria-label="Try it live" className="ag-night border-t-2 border-text">
      <PlaygroundSlot />
      <ProofSlot />
    </section>
  );
}

import { Tear } from "@/components/landing/v4/Tear";

/** Kept for API compatibility: stacking/zoom removed (it lagged and collapsed sections). */
export function Stack() {
  return null;
}

type Tone = "paper" | "night";

/** One chapter in normal flow. `from` = tone of the chapter above → zigzag edge when it differs. */
export function Chapter({
  children,
  tone,
  from,
}: {
  children: React.ReactNode;
  tone: Tone;
  from?: Tone;
  hold?: boolean;
}) {
  return (
    <div className={`stk stk-${tone}`}>
      {from && from !== tone ? <Tear from={from} to={tone} /> : null}
      {children}
    </div>
  );
}

/** Small pure helpers behind the landing motion (tested in test/motion.test.ts). */

/** Pointer → tilt angles (deg). x/y are pointer coords, rect the element box. */
export function tilt(
  x: number,
  y: number,
  rect: { left: number; top: number; width: number; height: number },
  max = 8,
): { rx: number; ry: number; mx: number; my: number } {
  const nx = clamp((x - rect.left) / (rect.width || 1), 0, 1);
  const ny = clamp((y - rect.top) / (rect.height || 1), 0, 1);
  return {
    rx: round((0.5 - ny) * 2 * max),
    ry: round((nx - 0.5) * 2 * max),
    mx: round(nx * 100),
    my: round(ny * 100),
  };
}

/** Magnetic pull: offset toward the pointer, capped at `strength` px. */
export function magnet(
  x: number,
  y: number,
  rect: { left: number; top: number; width: number; height: number },
  strength = 10,
): { dx: number; dy: number } {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const dx = (x - cx) / (rect.width / 2 || 1);
  const dy = (y - cy) / (rect.height / 2 || 1);
  return { dx: round(clamp(dx, -1, 1) * strength), dy: round(clamp(dy, -1, 1) * strength) };
}

/** Scroll progress 0..1 for the top progress bar. */
export function progress(scrollY: number, scrollHeight: number, viewport: number): number {
  const max = scrollHeight - viewport;
  return max <= 0 ? 0 : clamp(scrollY / max, 0, 1);
}

/** Cursor label for an interactive element: explicit data-cursor wins. */
export function cursorLabel(el: {
  tagName: string;
  dataset?: Record<string, string | undefined>;
  getAttribute?: (n: string) => string | null;
}): string | null {
  const d = el.dataset?.cursor;
  if (d) return d;
  const tag = el.tagName.toLowerCase();
  if (tag === "a") return "OPEN";
  if (tag === "button") return "TRY";
  return null;
}

/** Countdown text for the Slack approval timeout, e.g. 900 → "15:00". */
export function mmss(s: number): string {
  const v = Math.max(0, Math.ceil(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`;
}

function clamp(v: number, a: number, b: number) {
  return Math.min(b, Math.max(a, v));
}
function round(v: number) {
  return Math.round(v * 100) / 100;
}

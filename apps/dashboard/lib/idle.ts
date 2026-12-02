/** Run `cb` after window load + browser idle (timeout fallback). Returns a cancel fn. */
export function afterIdle(cb: () => void, timeout = 2500): () => void {
  let cancelled = false;
  let idleId: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    if (cancelled) return;
    const w = window as Window & {
      requestIdleCallback?: (fn: () => void, o?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback)
      idleId = w.requestIdleCallback(() => !cancelled && cb(), { timeout });
    else timer = setTimeout(() => !cancelled && cb(), 600);
  };
  const onLoad = () => run();
  if (document.readyState === "complete") run();
  else window.addEventListener("load", onLoad, { once: true });
  return () => {
    cancelled = true;
    window.removeEventListener("load", onLoad);
    if (timer) clearTimeout(timer);
    const w = window as Window & { cancelIdleCallback?: (id: number) => void };
    if (idleId !== undefined) w.cancelIdleCallback?.(idleId);
  };
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** True when heavy decorative effects (WebGL shader) should be skipped. */
export function lowPowerDevice(): boolean {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  return (
    prefersReducedMotion() ||
    !!nav.connection?.saveData ||
    (navigator.hardwareConcurrency ?? 8) <= 4 ||
    window.matchMedia("(pointer: coarse)").matches ||
    window.innerWidth < 768
  );
}

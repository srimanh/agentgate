"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const GateField = dynamic(() => import("./GateField"), { ssr: false });

/**
 * Hero backdrop. Static CSS fallback always renders (no layout shift); the OGL shader
 * mounts on top only when motion is allowed, WebGL exists and the device isn't low-power.
 */
export function HeroBackdrop() {
  const [live, setLive] = useState(false);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    const lowPower = nav.connection?.saveData || (navigator.hardwareConcurrency ?? 8) <= 2;
    const gl = !!document.createElement("canvas").getContext("webgl");
    if (reduce || lowPower || !gl) return;
    const idle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 400));
    idle(() => setLive(true));
  }, []);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="ag-gate-static absolute inset-0" />
      {live && <GateField />}
    </div>
  );
}

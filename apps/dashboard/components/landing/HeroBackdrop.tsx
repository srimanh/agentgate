"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { afterIdle, lowPowerDevice } from "@/lib/idle";

const GateField = dynamic(() => import("./GateField"), { ssr: false });

/**
 * Hero backdrop. Static CSS fallback always renders (no layout shift). The OGL shader
 * mounts on top only after load + idle, on capable desktop devices with motion allowed.
 */
export function HeroBackdrop() {
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (lowPowerDevice()) return;
    return afterIdle(() => {
      const gl = !!document.createElement("canvas").getContext("webgl");
      if (gl) setLive(true);
    });
  }, []);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="ag-gate-static absolute inset-0" />
      {live && <GateField />}
    </div>
  );
}

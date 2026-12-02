"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { PlaygroundSkeleton } from "./PlaygroundSkeleton";

// Engine + SQL parser live in this chunk; fetched only when the section nears view.
const Playground = dynamic(() => import("./Playground"), {
  ssr: false,
  loading: () => <PlaygroundSkeleton status="loading engine…" />,
});

/** Mounts the playground once it is within 400px of the viewport. */
export function PlaygroundLazy() {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!("IntersectionObserver" in window)) return setNear(true);
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "400px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref}>{near ? <Playground /> : <PlaygroundSkeleton status="idle" />}</div>;
}

"use client";

import { useEffect, useRef, useState } from "react";

type Item = { label: string; href: string };

/** Mono MENU toggle (below md) that opens a full-screen numbered index. */
export function MobileMenu({ items, meta }: { items: readonly Item[]; meta: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        ref={btn}
        type="button"
        aria-expanded={open}
        aria-controls="mobile-index"
        onClick={() => setOpen((o) => !o)}
        className="ag-label relative z-50 border border-line bg-bg px-3 py-1.5 text-text"
      >
        {open ? "Close ✕" : "Menu ≡"}
      </button>
      {open && (
        <nav
          id="mobile-index"
          aria-label="Index"
          style={{ animation: "ag-fade-in 0.2s ease-out both" }}
          className="fixed inset-0 z-40 flex flex-col justify-between bg-bg px-5 pb-8 pt-24"
        >
          <ol className="border-t border-line">
            {items.map((it, i) => (
              <li
                key={it.label}
                style={{ animation: `ag-slide-up 0.3s ease-out ${0.04 * i + 0.05}s both` }}
                className="border-b border-line"
              >
                <a
                  href={it.href}
                  onClick={() => setOpen(false)}
                  className="flex items-baseline gap-5 py-5 font-display text-4xl font-semibold tracking-tightest"
                >
                  <span className="font-mono text-xs text-label tabular-nums">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {it.label}
                </a>
              </li>
            ))}
          </ol>
          <p className="ag-label">{meta}</p>
        </nav>
      )}
    </div>
  );
}

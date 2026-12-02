"use client";

import { useState } from "react";

export function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked */
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy command: ${command}`}
      className="group inline-flex items-center gap-4 border border-text bg-text px-4 py-3 font-mono text-sm text-bg transition-colors hover:bg-transparent hover:text-text active:translate-y-px"
    >
      <span>
        <span className="opacity-50">$</span> {command}
      </span>
      <span
        className="text-[11px] uppercase tracking-label opacity-60 group-hover:opacity-100"
        aria-live="polite"
      >
        {copied ? "Copied ✓" : "Copy"}
      </span>
    </button>
  );
}

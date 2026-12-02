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
      data-cursor={copied ? "COPIED" : "COPY"}
      data-magnetic
      className={`group inline-flex items-center gap-4 border px-4 py-3 font-mono text-sm transition-colors focus-visible:outline-offset-4 ${
        copied
          ? "border-allow bg-transparent text-allow"
          : "border-text bg-text text-bg hover:bg-transparent hover:text-text"
      }`}
    >
      <span className="sr-only">Copy </span>
      <span>
        <span aria-hidden className="opacity-50">
          $
        </span>{" "}
        {command}
      </span>
      <span
        aria-hidden
        className={`text-xs uppercase tracking-label ${copied ? "" : "opacity-70 group-hover:opacity-100"}`}
      >
        {copied ? "Copied ✓" : "Copy"}
      </span>
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </button>
  );
}

import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "var(--ag-bg)",
        surface: "var(--ag-surface)",
        line: "var(--ag-line)",
        text: "var(--ag-text)",
        muted: "var(--ag-muted)",
        label: "var(--ag-label)",
        allow: "var(--ag-allow)",
        ask: "var(--ag-ask)",
        block: "var(--ag-block)",
        crimson: "#97192c",
        amber: "#ffb000",
      },
      fontFamily: {
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
        display: ["var(--font-display)", "ui-sans-serif", "sans-serif"],
        cond: ["var(--font-cond)", "ui-sans-serif", "sans-serif"],
        serif: ["var(--font-serif)", "ui-serif", "Georgia", "serif"],
        hand: ["var(--font-hand)", "cursive"],
      },
      letterSpacing: { label: "0.12em", tightest: "-0.045em" },
      keyframes: {
        marquee: { from: { transform: "translateX(0)" }, to: { transform: "translateX(-50%)" } },
        blink: { "50%": { opacity: "0" } },
      },
      animation: {
        marquee: "marquee 40s linear infinite",
        blink: "blink 1s steps(1) infinite",
      },
    },
  },
  plugins: [],
};

export default config;

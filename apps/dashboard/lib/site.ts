import { BYPASSES } from "./proof";

// Marketing constants for the landing page. Update numbers here only.
export const site = {
  name: "AGENTGATE",
  repo: "https://github.com/srimanh/agentgate",
  install: "npm install && npm run build -w packages/agentgate",
  installNotice:
    "npm distribution is coming soon. See the development setup guide for local installation.",
  license: "MIT",
  metrics: [
    { label: "verdicts", value: "allow · ask · block" },
    { label: "bypasses closed", value: String(BYPASSES.length) },
    { label: "license", value: "MIT" },
  ],
  incidents: [
    "Jul 2025 · Replit agent deleted SaaStr prod DB",
    "Apr 2026 · Cursor agent deleted PocketOS DB",
    "2025 · Supabase MCP leaked tokens via prompt injection",
    "2025 · GitHub MCP leaked private repos",
    "2026 · $82,314 bill from a leaked Gemini key",
  ],
  nav: [
    { label: "Product", href: "#product" },
    { label: "Playground", href: "#playground" },
    { label: "Dashboard", href: "/dashboard" },
    { label: "GitHub", href: "https://github.com/srimanh/agentgate" },
  ],
} as const;

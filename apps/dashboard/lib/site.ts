// Marketing constants for the landing page. Update numbers here only.
export const site = {
  name: "AGENTGATE",
  version: "v0.1.0",
  repo: "https://github.com/srimanh/agentgate",
  install: "npx agentgate init",
  coords: "11.0168° N 76.9558° E · Coimbatore",
  metrics: [
    { label: "p95", value: "142ms" },
    { label: "tests", value: "375" },
    { label: "bypasses closed", value: "6" },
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
    { label: "Playground", href: "#replay" },
    { label: "Dashboard", href: "/dashboard" },
    { label: "GitHub", href: "https://github.com/srimanh/agentgate" },
  ],
} as const;

// Marketing constants for the landing page. Update numbers here only.
export const site = {
  name: "AGENTGATE",
  version: "v0.1.0",
  repo: "https://github.com/srimanh/agentgate",
  install: "npx agentgate init",
  team: "Team Kill Switch",
  event: "Kalvium SolveX Hackathon 2026",
  members: [
    { name: "Sriman", gh: "srimanh" },
    { name: "Abhinivesh", gh: "ABHISA888" },
    { name: "Deva Harsheni", gh: "Harsheni10160" },
  ],
  coords: "11.0168° N 76.9558° E · Coimbatore",
  metrics: [
    { label: "verdicts", value: "allow · ask · block" },
    { label: "tests", value: "588" },
    { label: "bypasses closed", value: "10" },
    { label: "license", value: "MIT" },
  ],
  // Large-type stats band. `value` animates; prefix/suffix are static.
  stats: [
    { value: 588, label: "tests passing", note: "unit + bypass regression" },
    { value: 10, label: "bypasses closed", note: "found by adversarial review, all fixed" },
    { value: 3, label: "verdicts", note: "allow · ask · block" },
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

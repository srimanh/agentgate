import type { Metadata } from "next";
import {
  Archivo_Narrow,
  Caveat,
  JetBrains_Mono,
  Newsreader,
  Space_Grotesk,
} from "next/font/google";
import { bootScript } from "@/components/ui/BootScreen";
import "./globals.css";

const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });
const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-display", display: "swap" });
const cond = Archivo_Narrow({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-cond",
  display: "swap",
});
const serif = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
  preload: false,
});
const hand = Caveat({
  subsets: ["latin"],
  weight: ["600"],
  variable: "--font-hand",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "AgentGate — runtime firewall for AI coding agents",
  description:
    "AgentGate checks every agent action before it runs: allow, ask a human in Slack, or block.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${mono.variable} ${display.variable} ${cond.variable}`}
      // Paper fonts (serif + marker) are applied after load by ScrollFx so they stay off
      // the critical path; they are only used below the fold.
      data-late-fonts={`${serif.variable} ${hand.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body className="min-h-screen bg-bg text-text">{children}</body>
    </html>
  );
}

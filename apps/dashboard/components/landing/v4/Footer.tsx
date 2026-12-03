import { CopyCommand } from "@/components/landing/CopyCommand";
import { site } from "@/lib/site";
import { Wordmark } from "./Wordmark";

const LINKS = [
  { label: "GitHub", href: site.repo },
  { label: "Docs", href: `${site.repo}#readme` },
  { label: "Dashboard", href: "/dashboard" },
  { label: "Security policy", href: `${site.repo}/blob/main/SECURITY.md` },
  { label: "Changelog", href: `${site.repo}/blob/main/CHANGELOG.md` },
  { label: "License (MIT)", href: `${site.repo}/blob/main/LICENSE` },
];

/** Night footer: install line, links, star CTA and a giant cursor-reactive wordmark. */
export function Footer() {
  return (
    <footer className="ag-night relative overflow-hidden border-t-2 border-text">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 pb-10 pt-16 sm:px-8 lg:grid-cols-[1.2fr_1fr] lg:pt-24">
        <div>
          <p className="ag-label">Get started</p>
          <p className="mt-4 max-w-lg font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
            One command. Your agent keeps its speed. You keep the final say.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <CopyCommand command={site.install} />
            <a
              href={site.repo}
              target="_blank"
              rel="noreferrer"
              data-magnetic
              data-cursor="STAR"
              className="ag-label inline-flex min-h-11 items-center gap-2 border border-text bg-text px-5 py-3 font-bold text-bg transition hover:bg-transparent hover:text-text"
            >
              ★ Star on GitHub
            </a>
          </div>
          <p className="mt-3 text-xs text-muted">
            {site.installNotice}{" "}
            <a
              href={`${site.repo}#development`}
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-text"
            >
              Development setup ↗
            </a>
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="grid grid-cols-2 gap-x-8">
            {LINKS.map((l) => (
              <li key={l.label} className="border-b border-line">
                <a
                  href={l.href}
                  {...(l.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}
                  className="group flex min-h-12 items-center justify-between font-display text-lg tracking-tight text-muted hover:text-text"
                >
                  <span className="transition-transform group-hover:translate-x-1">{l.label}</span>
                  <span aria-hidden className="text-label group-hover:text-block">
                    ↗
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <Wordmark />
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-5 sm:px-8">
        <p className="ag-label">Open source · MIT licensed</p>
        <p className="ag-label">Photos: illustrative, credits in the repo</p>
      </div>
    </footer>
  );
}

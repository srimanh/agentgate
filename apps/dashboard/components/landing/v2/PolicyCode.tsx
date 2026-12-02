import { FileTag, Headline, Note, PaperChapter } from "./Paper";

const RULES = [
  "sql.block_drop",
  "sql.block_truncate",
  "sql.delete_without_where",
  "sql.update_without_where",
  "shell: rm -rf",
  "shell: git push --force",
  "shell: git reset --hard",
  "shell: terraform destroy",
  "core: find -delete",
  "core: find -exec rm",
  "core: git push --mirror",
  "core: git push --delete",
  "secrets.sensitive_files",
  "secrets.allowed_domains",
  "production_targets → ask",
  "budget.max_repeats",
] as const;

/** Chapter 09 (paper): policy.yaml with editor marks + the shipped rules as tags. */
export function PolicyCode() {
  return (
    <PaperChapter id="policy" labelledBy="policy-h">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
        <FileTag code="POLICY">agentgate.yaml</FileTag>
        <div className="mt-8 grid gap-12 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
          <div>
            <Headline id="policy-h">Rules your team reviews like code.</Headline>
            <p data-fx="rise" className="mt-8 max-w-lg text-xl leading-relaxed">
              One YAML file in your repo. Changes go through pull requests, so “what is the agent
              allowed to do?” has an answer, an author and a history.
            </p>
            <h3 className="ag-tag mt-12 font-bold">Shipped in the core pack</h3>
            <ul data-fx="stagger" className="mt-4 flex flex-wrap gap-2">
              {RULES.map((r) => (
                <li
                  key={r}
                  className="border-2 border-line bg-bg px-2.5 py-1 font-mono text-[12px]"
                >
                  {r}
                </li>
              ))}
            </ul>
          </div>

          <figure data-fx="rise" className="relative">
            <div className="border-2 border-line bg-[#fbf9f4] shadow-[8px_8px_0_0_#111]">
              <p className="ag-tag flex justify-between border-b-2 border-line px-4 py-2.5">
                <span className="font-bold">agentgate.yaml</span>
                <span className="text-label">PR #42 · 2 approvals</span>
              </p>
              <pre className="overflow-x-auto p-5 font-mono text-[13px] leading-[1.95] sm:p-7">
                <code>
                  <span className="text-label">
                    # Edit and commit; changes go through PR review.
                  </span>
                  {"\n"}version: 1{"\n"}project: acme-api{"\n\n"}
                  production_targets:{"\n"}
                  {"  - "}
                  <mark className="bg-amber/40 px-0.5 text-text">prod-db</mark>
                  {"\n\n"}approval:{"\n"}
                  {"  timeout_seconds: "}
                  <span className="text-ask">120</span>
                  {"\n\n"}rules:{"\n"}
                  {"  sql:\n"}
                  {"    block_drop: "}
                  <span className="text-block">true</span>
                  {"\n    block_delete_without_where: "}
                  <span className="text-block">true</span>
                  {"\n  shell:\n    block:\n"}
                  {'      - "rm -rf"\n'}
                  {'      - "terraform destroy"\n'}
                  {"  secrets:\n"}
                  {'    sensitive_files: [".env", "id_rsa"]'}
                </code>
              </pre>
            </div>
            <Note className="absolute -top-8 right-2 rotate-3 sm:right-8">
              this line saves SaaStr ↓
            </Note>
          </figure>
        </div>
      </div>
    </PaperChapter>
  );
}

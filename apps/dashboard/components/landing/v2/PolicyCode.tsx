import { PolicyEditor } from "@/components/landing/v3/PolicyEditor";
import { FileTag, PaperChapter } from "./Paper";

/** Chapter 09 (paper): live policy editor + the shipped rules as chips. */
export function PolicyCode() {
  return (
    <PaperChapter id="policy" labelledBy="policy-h">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
        <FileTag code="POLICY">agentgate.yaml</FileTag>
        <div className="mt-8">
          <PolicyEditor />
        </div>
      </div>
    </PaperChapter>
  );
}

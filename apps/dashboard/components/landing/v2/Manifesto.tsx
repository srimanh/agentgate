import { FileTag, Note, PaperChapter } from "./Paper";

/** Chapter 11 (paper): the human close, signed by the team. */
export function Manifesto() {
  return (
    <PaperChapter labelledBy="manifesto">
      <div className="mx-auto max-w-3xl px-5 py-24 sm:px-8 lg:py-32">
        <FileTag code="CLOSING_NOTE">From the team</FileTag>
        <h2
          id="manifesto"
          data-fx="rise"
          className="mt-10 font-cond text-5xl font-bold uppercase leading-[0.92] sm:text-7xl"
        >
          Our promise.
        </h2>
        <div data-fx="rise" className="mt-10 space-y-6 text-xl leading-[1.7] sm:text-2xl">
          <p>
            We love coding agents. We use them every day. That’s exactly why the stories in this
            report scare us: they happened to careful people with good tools.
          </p>
          <p>
            We don’t think the answer is to trust the model more, or to stop using it. The answer is
            a gate: small, boring, open source, reviewed like code, and always on. Your agent keeps
            its speed. You keep the final say.
          </p>
          <p>If an action can’t be undone, a human should see it first. That’s the whole idea.</p>
        </div>
        <footer className="mt-14 flex flex-col gap-6 border-t-2 border-line pt-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Note className="block text-4xl sm:text-5xl">Sriman, Abhinivesh & Deva</Note>
            <p className="ag-tag mt-3 text-label">
              Sriman · Abhinivesh · Deva Harsheni — Team Kill Switch
            </p>
            <p className="ag-tag text-label">Kalvium · Coimbatore</p>
          </div>
          <span className="ag-rubber text-xl text-crimson">Signed · v0.1.0</span>
        </footer>
      </div>
    </PaperChapter>
  );
}

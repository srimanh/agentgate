"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Card, SectionLabel } from "@/components/ui";
import { approvalTimeline, type FeedApproval, type FeedEvent } from "@/lib/feed";
import { browserDb, hasBrowserDb } from "@/lib/supabase-browser";
import { demoApprovals, demoEvents } from "@/lib/demo";
import { CopyButton } from "./CopyButton";
import { fullTime } from "./format";

type State =
  | { kind: "loading" }
  | { kind: "offline" }
  | { kind: "missing" }
  | { kind: "error"; message: string }
  | { kind: "ok"; event: FeedEvent; approvals: FeedApproval[] };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** DSH-2: one event + its approval history, fetched with the anon key (RLS read). */
export function EventDetail({ id }: { id: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    if (!hasBrowserDb()) {
      const ev = demoEvents(Date.now()).find((e) => e.id === id);
      setState(
        ev ? { kind: "ok", event: ev, approvals: demoApprovals([ev]) } : { kind: "offline" },
      );
      return;
    }
    if (!UUID_RE.test(id)) {
      setState({ kind: "missing" });
      return;
    }
    let alive = true;
    void browserDb().then((db) => {
      if (!db || !alive) return;
      return Promise.all([
        db.from("events").select("*").eq("id", id).maybeSingle(),
        db.from("approvals").select("*").eq("event_id", id).order("created_at"),
      ]).then(([ev, ap]) => {
        if (!alive) return;
        if (ev.error) setState({ kind: "error", message: ev.error.message });
        else if (!ev.data) setState({ kind: "missing" });
        else
          setState({
            kind: "ok",
            event: ev.data as FeedEvent,
            approvals: (ap.data ?? []) as FeedApproval[],
          });
      });
    });
    return () => {
      alive = false;
    };
  }, [id]);

  if (state.kind === "loading")
    return (
      <p aria-busy="true" className="ag-label ag-skeleton">
        Loading event…
      </p>
    );
  if (state.kind === "offline")
    return (
      <Notice
        title="Not connected"
        body="Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to load events."
      />
    );
  if (state.kind === "error") return <Notice title="Could not load event" body={state.message} />;
  if (state.kind === "missing")
    return (
      <Notice
        title="404 · Event not found"
        body="It may belong to another project or the id is wrong."
      />
    );

  const e = state.event;
  return (
    <article className="flex flex-col gap-10">
      <header className="flex flex-col gap-4">
        <p className="ag-label tabular-nums">Event · {e.id}</p>
        <div className="flex flex-wrap items-center gap-4">
          <Badge verdict={e.decision} className="px-3 py-1 text-sm">
            {e.decision}
          </Badge>
          <h1 className="font-display text-3xl font-semibold tracking-tightest sm:text-4xl">
            {e.rule}
          </h1>
        </div>
        <p className="max-w-2xl text-muted">{e.reason}</p>
      </header>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <SectionLabel index="01" className="flex-1">
            Command
          </SectionLabel>
          <CopyButton text={e.input} />
        </div>
        <pre className="overflow-x-auto whitespace-pre-wrap break-all border border-line bg-surface p-4 text-sm">
          <span aria-hidden className="text-muted">
            ${" "}
          </span>
          {e.input}
        </pre>
      </section>

      <section className="flex flex-col gap-3">
        <SectionLabel index="02">Context</SectionLabel>
        <dl className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
          {(
            [
              ["Tool", e.tool],
              ["Risk", e.risk],
              ["Target", e.target ?? "—"],
              ["User", e.user],
              ["Session", e.session_id],
              ["Project", e.project],
              ["Time", fullTime(e.created_at)],
              ["Rule", e.rule],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="flex flex-col gap-1 bg-surface p-3">
              <dt className="ag-label">{k}</dt>
              <dd
                className={`break-all text-sm ${k === "Risk" && v === "high" ? "text-block" : ""}`}
              >
                {v}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {e.ai_explanation && (
        <section className="flex flex-col gap-3">
          <SectionLabel index="03">AI explanation</SectionLabel>
          <Card>
            <p className="max-w-3xl leading-relaxed">{e.ai_explanation}</p>
          </Card>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <SectionLabel index={e.ai_explanation ? "04" : "03"}>Approval</SectionLabel>
        {state.approvals.length === 0 ? (
          <p className="text-sm text-muted">
            {e.decision === "ask" ? "No approval request recorded." : "No approval needed."}
          </p>
        ) : (
          state.approvals.map((a) => <Timeline key={a.id} approval={a} />)
        )}
      </section>
    </article>
  );
}

const STEP_TONE = {
  requested: "ask",
  approved: "allow",
  denied: "block",
  expired: "neutral",
} as const;

function Timeline({ approval }: { approval: FeedApproval }) {
  const steps = approvalTimeline(approval);
  return (
    <ol className="flex flex-col border-l border-line pl-6">
      {steps.map((s) => (
        <li key={s.kind} className="relative pb-5 last:pb-0">
          <span aria-hidden className="absolute -left-[27px] top-1.5 h-2 w-2 bg-text" />
          <div className="flex flex-wrap items-center gap-3">
            <Badge verdict={STEP_TONE[s.kind]}>{s.kind}</Badge>
            <span className="text-sm tabular-nums text-muted">{fullTime(s.at)}</span>
            {s.by && <span className="text-sm">by {s.by}</span>}
          </div>
        </li>
      ))}
      {approval.status === "pending" && (
        <li className="ag-label pt-1">Waiting for a decision in Slack…</li>
      )}
    </ol>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col gap-3 border border-dashed border-line px-6 py-16 text-center">
      <p className="font-display text-2xl">{title}</p>
      <p className="mx-auto max-w-md text-sm text-muted">{body}</p>
      <Link href="/dashboard" className="ag-label mx-auto hover:text-text">
        ← Back to feed
      </Link>
    </div>
  );
}

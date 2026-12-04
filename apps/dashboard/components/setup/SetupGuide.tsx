"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import {
  installCommand,
  nextStep,
  policyInstructions,
  repositoryUrl,
  safeTestCommand,
  steps,
} from "./model";

const button =
  "border border-line px-4 py-3 text-sm hover:border-allow focus-visible:outline-ask disabled:cursor-not-allowed disabled:opacity-50";

function CopyCommand({ command }: { command: string }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function copy() {
    setBusy(true);
    setStatus("Copying…");
    try {
      await navigator.clipboard.writeText(command);
      setStatus("Copied. Run locally when ready.");
    } catch {
      setStatus("Copy failed. Select the command and copy manually.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="my-5 border border-line bg-black p-4">
      <pre className="whitespace-pre-wrap break-words text-sm leading-7 text-allow">
        <code>{command}</code>
      </pre>
      <button type="button" className={`${button} mt-4`} onClick={copy} disabled={busy}>
        Copy command
      </button>
      <p role="status" className="mt-2 text-xs text-muted">
        {status}
      </p>
    </div>
  );
}

export function DeveloperSetupStep() {
  return (
    <>
      <p className="text-muted">
        Run inside your local pilot repository. Review generated files before committing. Nothing
        runs from this page.
      </p>
      <CopyCommand command={installCommand} />
      <p>
        The install is pinned to <code>agentgate-guard@0.1.0</code>. Init writes{" "}
        <code>agentgate.yaml</code> and the Claude Code hook in <code>.claude/settings.json</code>.
      </p>
      <CopyCommand command={policyInstructions} />
      <p className="text-muted">
        Published <code>agentgate-guard@0.1.0</code> still defaults to 120 seconds. The 900-second
        defaults in this source tree are not a published package release. Edit the existing policy;
        do not replace other approval settings. Set <code>approval.timeout_seconds: 900</code> (15
        minutes), then re-run init to refresh the hook timeout (910 seconds).
      </p>
      <p className="mt-4 text-muted">
        Separately, ask the deployment owner to set{" "}
        <code>AGENTGATE_APPROVAL_TIMEOUT_SECONDS=900</code> in the server’s private environment
        settings, then restart/redeploy the server. Local policy and server approval expiry both
        apply; the earlier deadline wins. Host timeout limits can still interrupt waiting.
        Configuration alone does not verify a 900-second wait.
      </p>
      <p className="mt-4 text-ask">
        For remote approval, obtain the API URL and project key from the deployment owner. Configure{" "}
        <code>AGENTGATE_API_URL</code> and <code>AGENTGATE_PROJECT_KEY</code> in your private local
        CLI environment, not in this guide or browser storage. Never use a service-role key in the
        CLI. Without remote configuration, approval remains local. Remote approval verification is
        still pending. Review policy and hook changes with your team before enabling production use.
      </p>
    </>
  );
}

export function SetupGuide() {
  const [step, setStep] = useState(0);
  const [label, setLabel] = useState("");
  const [repo, setRepo] = useState("");
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  function move(to: number) {
    setError("");
    setStep(to);
    requestAnimationFrame(() => heading.current?.focus());
  }
  function advance() {
    const next = nextStep(step, label, repo);
    if (next === step) {
      setError(
        step === 0
          ? "Enter a workspace label to continue."
          : "Enter an HTTPS GitHub repository URL: https://github.com/owner/repository (no query or fragment).",
      );
      return;
    }
    move(next);
  }
  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-10 sm:py-16">
      <Link href="/" className="ag-label hover:text-allow">
        AGENTGATE / SETUP
      </Link>
      <header className="mb-10 mt-10 max-w-3xl">
        <p className="ag-label text-allow">Single-project pilot · guided setup</p>
        <h1 className="my-4 text-3xl font-semibold tracking-tight sm:text-5xl">
          One project. A safer first run.
        </h1>
        <p className="leading-7 text-muted">
          Prepare your pilot without changing your deployment. This guide does not create an
          organization, install an app, or connect a service.
        </p>
      </header>
      <aside
        aria-label="Deployment scope"
        className="mb-10 border-l-2 border-ask bg-surface p-5 text-sm leading-7"
      >
        <strong className="text-ask">Guided pilot, not company tenancy.</strong> Organization
        membership, invites, and self-service GitHub/Slack OAuth are not implemented. Deployment
        scope is selected only on the server via <code>AGENTGATE_PROJECT</code>; this page cannot
        change it. Labels and repository URLs stay in this page’s memory and reset on reload. No
        secrets, configuration, or live status are read here.
      </aside>
      <div className="grid gap-8 md:grid-cols-[230px_minmax(0,1fr)]">
        <nav aria-label="Setup progress">
          <p className="ag-label mb-4" aria-live="polite">
            Step {step + 1} of {steps.length} · guide progress only
          </p>
          <ol className="border-l border-line">
            {steps.map((name, index) => (
              <li
                key={name}
                className={`border-l-2 px-4 py-3 ${index === step ? "border-allow bg-surface" : "border-transparent"}`}
                aria-current={index === step ? "step" : undefined}
              >
                <span className="mr-3 text-xs text-muted">0{index + 1}</span>
                <span className="text-sm">{name}</span>
                <span className="mt-1 block pl-7 text-xs text-muted">
                  {index === step
                    ? "Current"
                    : index < step
                      ? "Reviewed · not verified"
                      : "Not reviewed"}
                </span>
              </li>
            ))}
          </ol>
        </nav>
        <section
          aria-labelledby="setup-step"
          className="min-w-0 border border-line bg-surface p-5 sm:p-8"
        >
          <p className="ag-label mb-3 text-allow">
            0{step + 1} / {steps.length}
          </p>
          <h2 id="setup-step" ref={heading} tabIndex={-1} className="mb-6 text-2xl font-semibold">
            {steps[step]}
          </h2>
          <div className="text-sm leading-7">
            {step === 0 && (
              <>
                <p className="mb-5 text-muted">
                  Choose a reference label for this walkthrough. This is a draft, not a saved
                  workspace or organization.
                </p>
                <label htmlFor="workspace" className="block">
                  Workspace label
                </label>
                <input
                  id="workspace"
                  value={label}
                  maxLength={80}
                  onChange={(event) => setLabel(event.target.value)}
                  aria-invalid={!!error}
                  aria-describedby="draft-help setup-error"
                  className="mt-2 w-full border border-line bg-black p-3"
                  placeholder="e.g. Platform pilot"
                />
                <p id="draft-help" className="mt-2 text-xs text-muted">
                  Session-local draft only. Do not enter sensitive information.
                </p>
              </>
            )}
            {step === 1 && (
              <>
                <p className="mb-5 text-muted">
                  Record the repository you plan to protect. URL validation checks format only, not
                  access, existence, installation, or protection.
                </p>
                <label htmlFor="repository" className="block">
                  GitHub repository URL
                </label>
                <input
                  id="repository"
                  type="url"
                  value={repo}
                  maxLength={300}
                  onChange={(event) => setRepo(event.target.value)}
                  aria-invalid={!!error}
                  aria-describedby="repo-help setup-error"
                  className="mt-2 w-full border border-line bg-black p-3"
                  placeholder="https://github.com/owner/repository"
                />
                <p id="repo-help" className="mt-2 text-xs text-muted">
                  HTTPS github.com only. No credentials, query parameters, or fragments.
                </p>
                {repositoryUrl(repo) && (
                  <p className="mt-4 break-all">
                    <a
                      href={repositoryUrl(repo)!}
                      target="_blank"
                      rel="noreferrer"
                      className="text-allow underline"
                    >
                      Open repository ↗
                    </a>
                    <span className="block text-muted">
                      URL format valid · connection not verified
                    </span>
                  </p>
                )}
                <button type="button" disabled className={`${button} mt-5`}>
                  Connect GitHub — unavailable
                </button>
                <p className="mt-2 text-muted">
                  Self-service GitHub App installation is not implemented. Install the CLI in your
                  local repository in the developer step.
                </p>
              </>
            )}
            {step === 2 && (
              <>
                <p className="text-ask">
                  Manual configuration required · not connected or verified here
                </p>
                <ol className="my-5 list-decimal space-y-3 pl-5 text-muted">
                  <li>
                    Create a Slack app in your workspace with bot scopes <code>chat:write</code> and{" "}
                    <code>chat:write.public</code>. Invite the bot to your private review channel.
                  </li>
                  <li>
                    Enable interactivity with your own deployment’s HTTPS URL ending in{" "}
                    <code>/api/slack/actions</code>. Leave Socket Mode off.
                  </li>
                  <li>
                    In your server’s private environment settings, configure{" "}
                    <code>SLACK_BOT_TOKEN</code>, <code>SLACK_SIGNING_SECRET</code>, and{" "}
                    <code>SLACK_CHANNEL_ID</code>. Never paste values into this page or commit them.
                  </li>
                  <li>
                    Have the deployment owner verify delivery and signed Approve/Deny interactions
                    in a non-production pilot before relying on approvals.
                  </li>
                </ol>
                <button type="button" disabled className={button}>
                  Connect Slack — unavailable
                </button>
                <p className="mt-2 text-muted">
                  Slack OAuth is not implemented. Continuing only reviews these instructions.
                </p>
              </>
            )}
            {step === 3 && <DeveloperSetupStep />}
            {step === 4 && (
              <>
                <p className="text-muted">
                  Evaluate a SQL string with the local rules engine. This test does not execute SQL
                  or write to a database.
                </p>
                <CopyCommand command={safeTestCommand} />
                <p>
                  Expected with the default policy:{" "}
                  <code className="text-ask">BLOCK [sql.no-drop]</code>. If you see a different
                  verdict, stop and inspect your policy before using the hook.
                </p>
                <p className="mt-4 text-muted">
                  This local test does not prove Slack delivery, GitHub connection, approval
                  readiness, or dashboard ingestion. This guide cannot observe its result. Verify
                  those separately in a non-production pilot.
                </p>
              </>
            )}
            {step === 5 && (
              <>
                <p className="mb-6 text-ask">
                  Guide reviewed. Deployment readiness is not verified.
                </p>
                <dl className="divide-y divide-line">
                  {[
                    ["Workspace", `${label} · unsaved draft`],
                    ["Repository", `${repositoryUrl(repo)} · URL only, not connected`],
                    ["Slack", "Manual setup pending verification"],
                    ["CLI & 900-second policy", "Local installation pending verification"],
                    ["Safe test", "Result not observed"],
                    ["Company tenancy / OAuth", "Not implemented"],
                  ].map(([name, value]) => (
                    <div key={name} className="py-3">
                      <dt className="text-muted">{name}</dt>
                      <dd className="break-words">{value}</dd>
                    </div>
                  ))}
                </dl>
                <Link href="/dashboard" className={`${button} mt-6 inline-block text-allow`}>
                  Open dashboard →
                </Link>
                <p className="mt-3 text-muted">
                  Live deployment data requires a signed dashboard session. Opening the dashboard
                  does not save this draft or switch projects.
                </p>
              </>
            )}
          </div>
          <p id="setup-error" role="alert" className="mt-5 text-sm text-ask">
            {error}
          </p>
          <footer className="mt-8 flex flex-wrap justify-between gap-3 border-t border-line pt-5">
            <button
              type="button"
              disabled={step === 0}
              onClick={() => move(step - 1)}
              className={button}
            >
              ← Back
            </button>
            {step < steps.length - 1 && (
              <button type="button" onClick={advance} className={`${button} text-allow`}>
                {step < 2 ? "Continue →" : "Reviewed instructions →"}
              </button>
            )}
          </footer>
        </section>
      </div>
    </main>
  );
}

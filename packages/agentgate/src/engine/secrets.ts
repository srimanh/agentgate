/**
 * Secret exfiltration rules.
 *
 * 1. `secrets.url-credential`: any URL (WebFetch input or a URL inside a shell
 *    command) whose path/query carries a credential-like value is blocked, even
 *    for allowed domains: a key in a URL lands in logs and referrers.
 * 2. `secrets.exfiltration`: a command that BOTH reads a secret (sensitive file,
 *    *_KEY / *_SECRET / *_TOKEN / *_PASSWORD env var, `env`, `printenv`,
 *    `gh auth token`) AND talks to the network is blocked unless every visible
 *    host is in `rules.secrets.allowed_domains`. No visible host -> block (fail safe).
 *    Encoders in the pipeline (base64, xxd, gzip, openssl enc) do not change this:
 *    the secret source and the sender are still both present.
 * Reading a secret locally stays allowed. Reasons never echo secret values.
 */
import type { Decision, Policy } from "../types.js";
import { inlineScript, parseCommands } from "./shell.js";

/** Commands that send data over the network by themselves. */
const SENDERS = new Set([
  "curl",
  "wget",
  "nc",
  "ncat",
  "netcat",
  "socat",
  "telnet",
  "scp",
  "sftp",
  "rsync",
  "ftp",
  "http",
  "https",
]);
/** Interpreter one-liners that only count as senders when they use a network API. */
const PY_NET = /\b(requests|urllib\d?|http\.client|httpx|aiohttp|socket)\b/;
const JS_NET = /\bfetch\s*\(|require\(\s*["'](?:node:)?(?:https?|http2|net)["']\)|\b(axios)\b/;
const RAW_SOCKET_SRC = /\/dev\/(?:tcp|udp)\/([^/\s"']+)/.source;
const rawSockets = (cmd: string) => cmd.matchAll(new RegExp(RAW_SOCKET_SRC, "gi"));

/** Credential shapes we recognise in URLs. Values are never echoed back. */
const CREDENTIAL_PATTERNS: RegExp[] = [
  /(?<![A-Za-z0-9])sk-(?:ant-)?[A-Za-z0-9_-]{16,}/,
  /(?<![A-Za-z0-9])gh[pousr]_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /AKIA[0-9A-Z]{16}/,
  /xox[bpa]-[A-Za-z0-9-]{10,}/,
  /sb_secret_[A-Za-z0-9_-]{10,}/,
  /AIza[0-9A-Za-z_-]{30,}/,
  /eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/,
];

/** Shannon entropy in bits per char. */
function entropy(s: string): number {
  const counts = new Map<string, number>();
  for (const ch of s) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let h = 0;
  for (const n of counts.values()) h -= (n / s.length) * Math.log2(n / s.length);
  return h;
}

/**
 * Long base64-ish token with mixed case and digits and high entropy. Mixed classes
 * keep git SHAs (hex, lower only) and slugs (no digits/upper) from matching.
 */
function isHighEntropyToken(t: string): boolean {
  if (!/^[A-Za-z0-9+/_-]{32,}={0,2}$/.test(t)) return false;
  if (!/[A-Z]/.test(t) || !/[a-z]/.test(t) || !/[0-9]/.test(t)) return false;
  return entropy(t) >= 4;
}

const safeDecode = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** True when a URL's path, query or fragment holds something that looks like a key. */
export function urlHasCredential(url: string): boolean {
  const rest = safeDecode(url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, ""));
  if (CREDENTIAL_PATTERNS.some((p) => p.test(rest))) return true;
  return rest.split(/[/?&=#;,:@.\s]+/).some(isHighEntropyToken);
}

const URL_SRC = /\b(?:https?|ftp|wss?):\/\/[^\s"'<>`]+/.source;
const urls = (cmd: string): string[] =>
  [...cmd.matchAll(new RegExp(URL_SRC, "gi"))].map((m) => m[0]);

/** Hosts we can see in the command: URLs, /dev/tcp, `-connect host:port`, scp/rsync `host:`. */
function visibleHosts(cmd: string): string[] {
  const hosts = [...cmd.matchAll(/\b(?:https?|ftp|wss?):\/\/(?:[^@/\s"']*@)?([^/:?#\s"']+)/gi)].map(
    (m) => m[1],
  );
  for (const m of rawSockets(cmd)) hosts.push(m[1]);
  for (const m of cmd.matchAll(/-connect\s+([^\s:"']+)/g)) hosts.push(m[1]);
  for (const m of cmd.matchAll(/(?:^|\s)(?:[\w.-]+@)?([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+):\S*/g))
    hosts.push(m[1]);
  return [...new Set(hosts.map((h) => h.toLowerCase()))];
}

/** Interpreter called with an inline script that uses a network API. */
function isNetworkOneLiner(words: string[]): boolean {
  const name = words[0];
  const py = /^python[\d.]*$/.test(name);
  const js = name === "node" || name === "bun" || name === "deno";
  if (!py && !js) return false;
  const code = words.slice(1).join(" ");
  return py ? PY_NET.test(code) : JS_NET.test(code);
}

/** Inner commands of `$(...)` and backticks, so senders cannot hide in substitutions. */
const substitutions = (cmd: string): string[] =>
  [...cmd.matchAll(/\$\(([^()]*)\)|`([^`]*)`/g)].map((m) => m[1] ?? m[2]);

/** Does any simple command (recursing into `bash -c` and substitutions) send data out? */
function hasSender(cmd: string, depth = 0): boolean {
  if (!rawSockets(cmd).next().done || urls(cmd).length > 0) return true;
  if (depth > 3) return false;
  for (const c of parseCommands(cmd)) {
    const w = c.words;
    if (SENDERS.has(w[0]) || isNetworkOneLiner(w)) return true;
    if (w[0] === "openssl" && w.includes("s_client")) return true;
    const inner = inlineScript(w);
    if (inner !== undefined && hasSender(inner, depth + 1)) return true;
  }
  return substitutions(cmd).some((s) => hasSender(s, depth + 1));
}

const SECRET_ENV = /\$\{?[A-Za-z_]*(?:KEY|SECRET|TOKEN|PASSWORD)\b/;
/** `env` with no command (dumps the environment), `printenv`, `gh auth token`. */
const SECRET_CMD = /(?:^|[|;&(`\s])env\s*(?:$|[|;&)>`])|\bprintenv\b|\bgh\s+auth\s+token\b/;

/** Does the command read a secret source? */
function readsSecret(cmd: string, policy: Policy): boolean {
  return (
    policy.rules.secrets.sensitive_files.some((f) => cmd.includes(f)) ||
    SECRET_ENV.test(cmd) ||
    SECRET_CMD.test(cmd)
  );
}

const isAllowed = (host: string, allowed: string[]): boolean =>
  allowed.some((d) => host === d || host.endsWith("." + d));

/** ENG-4: block credentials in URLs and secrets sent to unknown hosts. */
export function checkSecrets(cmd: string, policy: Policy): Decision | null {
  if (urls(cmd).some(urlHasCredential))
    return {
      decision: "block",
      rule: "secrets.url-credential",
      reason: "URL contains a credential-like value",
      risk: "high",
    };
  if (!readsSecret(cmd, policy) || !hasSender(cmd)) return null;
  const hosts = visibleHosts(cmd);
  const allowed = policy.rules.secrets.allowed_domains;
  if (hosts.length > 0 && hosts.every((h) => isAllowed(h, allowed))) return null;
  const unknown = hosts.filter((h) => !isAllowed(h, allowed));
  return {
    decision: "block",
    rule: "secrets.exfiltration",
    reason: `Secret data sent to ${unknown.join(", ") || "an unknown destination"}`,
    risk: "high",
  };
}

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
 *    Every destination must be allowed (URLs, bare sender args, `--resolve`,
 *    `--connect-to`); DNS names built from `$(...)`/`$VAR` are never allowed.
 *    File names are matched after shell dequoting, and globs that could expand
 *    to a sensitive name count as a match.
 * 3. `secrets.cloud-metadata`: requests to 169.254.169.254 / metadata.google.internal.
 * 4. `secrets.unknown-git-remote` (ask): git remote/push to a non-allowed host.
 * Reading a secret locally stays allowed. Reasons never echo secret values.
 */
import type { Decision, Policy } from "../types.js";
import { parse } from "shell-quote";
import { inlineScript, newlinesToSeparators, parseCommands } from "./shell.js";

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
  "ssh",
  "nslookup",
  "dig",
  "host",
  "drill",
  "ping",
  "ping6",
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
    // Even malformed escapes elsewhere must not hide ASCII credential prefixes.
    return s.replace(/%([0-7][\da-f])/gi, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16)),
    );
  }
};

/** Max decode rounds. Still changing after this means deliberate obfuscation. */
const MAX_DECODE = 3;

/**
 * Percent-decode until stable, so `%2573k-` cannot hide `sk-`. Returns undefined
 * when the value is still changing after MAX_DECODE rounds (fail safe: treat as hidden).
 */
function decodeFully(s: string): string | undefined {
  let cur = s;
  for (let i = 0; i < MAX_DECODE; i++) {
    const next = safeDecode(cur);
    if (next === cur) return cur;
    cur = next;
  }
  return safeDecode(cur) === cur ? cur : undefined;
}

/** Param names that say "this value is a credential". */
const CRED_PARAM = /(?:key|secret|token|passw(?:or)?d|pwd|auth|credential|signature|sig)[\w-]*$/i;

/**
 * Query/fragment values and host labels: here a long random value is very likely a
 * key. Path segments are left to the prefix patterns, because document ids
 * (Google Docs, Drive) are long and random but harmless.
 */
function entropyCandidates(host: string, rest: string): string[] {
  const q = rest.search(/[?#]/);
  const tail = q < 0 ? "" : rest.slice(q + 1);
  const values = tail.split(/[&#;]/).map((kv) => kv.slice(kv.indexOf("=") + 1));
  const parts = values.flatMap((v) => [v, ...v.split(/[/=:@.,\s]+/)]);
  return [...parts, ...host.split(".")];
}

/** True when a URL's host, path, query or fragment holds something that looks like a key. */
export function urlHasCredential(url: string): boolean {
  const parts = url.match(/^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/is);
  const [, authority = "", path = "", query = "", fragment = ""] = parts ?? [];
  if (authority.includes("@")) return true;
  const decoded = (parts ? [authority, path, query, fragment] : ["", url]).map(decodeFully);
  if (decoded.some((part) => part === undefined)) return true;
  const host = decoded[0] ?? "";
  if (host.includes("@")) return true;
  const rest = decoded.slice(1).join("");
  if (CREDENTIAL_PATTERNS.some((p) => p.test(host + " " + rest))) return true;
  // Split on actual URL boundaries before decoding individual parameter names.
  // A short or punctuation-heavy credential is still a credential.
  for (const params of [query, fragment]) {
    for (const pair of params.slice(1).split(/[?&#;]/)) {
      const equal = pair.indexOf("=");
      if (equal < 0 || equal === pair.length - 1) continue;
      const name = decodeFully(pair.slice(0, equal));
      if (name === undefined || CRED_PARAM.test(name)) return true;
    }
  }
  return entropyCandidates(host, rest).some(isHighEntropyToken);
}

const URL_SRC = /\b[a-z][a-z\d+.-]*:\/\/[^\s"'<>`]+/.source;
const urls = (cmd: string): string[] =>
  [...cmd.matchAll(new RegExp(URL_SRC, "gi"))].map((m) => m[0]);

/** A shell word, with globs (`.en*`) kept as their pattern text. */
interface Word {
  text: string;
  glob: boolean;
}
/** One simple command: words read by it (write-only redirect targets are dropped). */
type Segment = Word[];

const WRITE_OPS = new Set([">", ">>", "&>", ">|", ">&", "&>>"]);

/**
 * Split into simple commands with shell quoting removed (`.e''nv` -> `.env`).
 * Unlike `parseCommands`, redirect targets are not separate commands: `> f` is
 * dropped (a write, not a read) and `< f` stays as a read of `f`.
 */
function segments(cmd: string): Segment[] {
  const out: Segment[] = [[]];
  let skipNext = false;
  for (const t of parse(newlinesToSeparators(cmd), (k) => "$" + k)) {
    if (typeof t === "string" || (typeof t === "object" && "pattern" in t)) {
      const w = typeof t === "string" ? { text: t, glob: false } : { text: t.pattern, glob: true };
      if (!skipNext) out[out.length - 1].push(w);
      skipNext = false;
    } else if ("op" in t && WRITE_OPS.has(t.op)) skipNext = true;
    else if ("op" in t && t.op !== "<") out.push([]);
  }
  return out.filter((s) => s.length > 0);
}

/** Inner commands of `$(...)` and backticks, so senders cannot hide in substitutions. */
const substitutions = (cmd: string): string[] =>
  [...cmd.matchAll(/\$\(([^()]*)\)|`([^`]*)`/g)].map((m) => m[1] ?? m[2]);

/** Extra secret file shapes beyond the policy list (keys and certs). */
const BUILTIN_SENSITIVE = ["key.pem", "server.key", "cert.p12", "/proc/self/environ"];
/** Committed placeholders such as `.env.example` hold no secrets. */
const TEMPLATE_FILE = /\.(?:example|sample|template|dist|defaults?)$/i;

/** Glob -> anchored regex (`*`, `?`, `[...]`). */
function globToRegex(g: string): RegExp {
  const src = g
    .replace(/[.+^${}()|\\]/g, "\\$&")
    .replace(/\*/g, "[^/]*")
    .replace(/\?/g, "[^/]");
  return new RegExp("^" + src + "$");
}

/**
 * Could this word name a sensitive file? Literal words match by substring; globs
 * match when their last path part could expand to a sensitive file name (no fs:
 * we test the pattern against the names). A glob with no literal text (`*`) is
 * ignored, as is a leading `*` against dotfiles (bash skips them).
 */
function namesSecret(w: Word, files: string[]): boolean {
  const text = w.text.replace(/^@|^--?[\w-]+=/, "");
  if (!w.glob) return !TEMPLATE_FILE.test(text) && files.some((f) => text.includes(f));
  const base = text.split("/").pop() ?? "";
  if (!/[^*?[\]]/.test(base)) return false;
  const re = globToRegex(base);
  return files.some((f) => {
    const name = f.split("/").pop() ?? f;
    return re.test(name) && name.startsWith(".") === base.startsWith(".");
  });
}

/** Words of a segment that the command reads (cp/mv destination and touch args are writes). */
function readWords(seg: Segment): Word[] {
  const name = (seg[0].text.split("/").pop() ?? "").toLowerCase();
  if (name === "touch" || name === "mkdir") return [];
  if (["cp", "mv", "ln", "install"].includes(name)) return seg.slice(1, -1);
  return seg;
}

/** Commands that print secrets: `env`/`set` with no args, printenv, declare -x, export -p, gh auth token. */
function dumpsSecrets(seg: Segment): boolean {
  const w = seg.map((x) => x.text);
  if ((w[0] === "env" || w[0] === "set") && w.length === 1) return true;
  if (w[0] === "printenv") return true;
  if (w[0] === "declare" && (w.includes("-x") || w.includes("-p"))) return true;
  if (w[0] === "export" && w.includes("-p")) return true;
  return w[0] === "gh" && w[1] === "auth" && w[2] === "token";
}

/** Does any simple command (incl. substitutions) read a sensitive file or dump the env? */
function segmentReadsSecret(cmd: string, files: string[], depth = 0): boolean {
  for (const seg of segments(cmd)) {
    if (dumpsSecrets(seg) || readWords(seg).some((w) => namesSecret(w, files))) return true;
  }
  if (depth > 3) return false;
  return substitutions(cmd).some((s) => segmentReadsSecret(s, files, depth + 1));
}

/** Flags whose value is data, a file or a header, never a destination host. */
const VALUE_FLAGS = new Set(
  "-o -O -d -H -F -T -u -X -A -e -b -c -w -p -i -l -P -K --data --data-binary --data-raw --data-urlencode --output --header --form --upload-file --user --user-agent --post-data --post-file --body-data --body-file --output-document".split(
    " ",
  ),
);
const HOST_WORD = /^(?:[^@\s/]+@)?\[?([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)\]?(?::[^\s]*)?(?:\/\S*)?$/;

/** Bare host arguments of sender commands, plus `--resolve`/`--connect-to` targets. */
function senderArgHosts(cmd: string): string[] {
  const hosts: string[] = [];
  for (const c of parseCommands(cmd)) {
    if (!SENDERS.has(c.words[0])) continue;
    for (let i = 1; i < c.words.length; i++) {
      const w = c.words[i];
      const [flag, inline] = w.split(/=(.*)/s);
      if (flag === "--resolve" || flag === "--connect-to") {
        const v = inline ?? c.words[++i] ?? "";
        hosts.push(...v.split(":").filter((p) => /^[\w-]+(?:\.[\w-]+)+$/.test(p)));
      } else if (VALUE_FLAGS.has(w)) i++;
      else if (!w.startsWith("-")) {
        const m = w.match(HOST_WORD);
        if (m) hosts.push(m[1]);
      }
    }
  }
  return hosts;
}

/** Every destination we can see: URLs, /dev/tcp, `-connect`, `host:` forms, sender args. */
function visibleHosts(cmd: string): string[] {
  const hosts = [...cmd.matchAll(/\b(?:https?|ftp|wss?):\/\/(?:[^@/\s"']*@)?([^/:?#\s"']+)/gi)].map(
    (m) => m[1],
  );
  for (const m of rawSockets(cmd)) hosts.push(m[1]);
  for (const m of cmd.matchAll(/-connect\s+([^\s:"']+)/g)) hosts.push(m[1]);
  for (const m of cmd.matchAll(/(?:^|\s)(?:[\w.-]+@)?([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+):\S*/g))
    hosts.push(m[1]);
  hosts.push(...senderArgHosts(cmd));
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

/** Does any simple command (recursing into `bash -c` and substitutions) send data out? */
function hasSender(cmd: string, depth = 0): boolean {
  if (!rawSockets(cmd).next().done || urls(cmd).length > 0) return true;
  if (depth > 3) return false;
  for (const c of parseCommands(cmd)) {
    const w = c.words;
    if (SENDERS.has(w[0]) || isNetworkOneLiner(w)) return true;
    if (w[0] === "gh" && w[1] === "api") return true;
    if (w[0] === "openssl" && w.includes("s_client")) return true;
    const inner = inlineScript(w);
    if (inner !== undefined && hasSender(inner, depth + 1)) return true;
  }
  return substitutions(cmd).some((s) => hasSender(s, depth + 1));
}

const SECRET_ENV = /\$\{?[A-Za-z_]*(?:KEY|SECRET|TOKEN|PASSWORD)\b/;
const PROC_ENVIRON = /\/proc\/[^/\s]+\/environ\b/;

/** Does the command read a secret source? */
function readsSecret(cmd: string, policy: Policy): boolean {
  const files = [...policy.rules.secrets.sensitive_files, ...BUILTIN_SENSITIVE];
  return SECRET_ENV.test(cmd) || PROC_ENVIRON.test(cmd) || segmentReadsSecret(cmd, files);
}

/**
 * DNS lookups and pings carry data in the queried name itself, so a name built
 * from `$(...)`, backticks or `$VAR` is an unknown destination even if it ends in
 * an allowed domain.
 */
const DYNAMIC_DNS = /\b(?:nslookup|dig|host|drill|ping6?)\b[^;&|\n]*?(?:\$\(|`|\$\{?[A-Za-z_])/;

/** Cloud metadata endpoints hand out instance credentials (SSRF target). */
const METADATA = /(?:^|[^\d.])169\.254\.169\.254(?![\d])|metadata\.google\.internal|fd00:ec2::254/i;

const isAllowed = (host: string, allowed: string[]): boolean =>
  allowed.some((d) => host === d || host.endsWith("." + d));

/** Destination host of a git remote URL (`https://h/...` or `user@h:path`). */
function gitRemoteHost(arg: string): string | undefined {
  const m = arg.match(/^[a-z+]+:\/\/(?:[^@/]*@)?([^/:]+)/i) ?? arg.match(/^[\w.-]+@([^:/]+):/);
  return m?.[1].toLowerCase();
}

/** `git remote add|set-url` or `git push <url>` to a host not on the allowlist. */
function unknownGitRemote(cmd: string, allowed: string[]): string | undefined {
  for (const { words: w } of parseCommands(cmd)) {
    if (w[0] !== "git") continue;
    const sub = w[1] === "remote" ? w[2] : w[1];
    if (sub !== "add" && sub !== "set-url" && sub !== "push") continue;
    for (const a of w.slice(2)) {
      const h = gitRemoteHost(a);
      if (h && !isAllowed(h, allowed)) return h;
    }
  }
  return undefined;
}

/** `gh gist create <sensitive file>` publishes it, even though github.com is allowed. */
function gistsSecret(cmd: string, policy: Policy): boolean {
  const files = [...policy.rules.secrets.sensitive_files, ...BUILTIN_SENSITIVE];
  return segments(cmd).some((s) => {
    const w = s.map((x) => x.text);
    const create = w[0] === "gh" && w[1] === "gist" && (w[2] === "create" || w[2] === "new");
    return create && s.slice(3).some((x) => namesSecret(x, files));
  });
}

const block = (rule: string, reason: string): Decision => ({
  decision: "block",
  rule,
  reason,
  risk: "high",
});

const PROVIDER_ENV: Record<string, string> = {
  OPENAI_API_KEY: "api.openai.com",
  ANTHROPIC_API_KEY: "api.anthropic.com",
  GEMINI_API_KEY: "generativelanguage.googleapis.com",
  GOOGLE_API_KEY: "generativelanguage.googleapis.com",
  GITHUB_TOKEN: "api.github.com",
  GH_TOKEN: "api.github.com",
};
const PROVIDER_TOKEN =
  /\$\{?(?:OPENAI_API_KEY|ANTHROPIC_API_KEY|GEMINI_API_KEY|GOOGLE_API_KEY|GITHUB_TOKEN|GH_TOKEN)(?!\w)\}?|(?<![\w-])sk-(?:ant-)?[\w-]{16,}|(?<!\w)AIza[\w-]{30,}|(?<!\w)(?:gh[pousr]_|github_pat_)[\w]{20,}/g;

/** Telemetry must not copy recognized inline credentials into audit or Slack payloads. */
export function redactProviderCredentials(text: string): string {
  // Omit the whole input when a URL contains credentials: percent decoding and
  // shell dequoting do not preserve a safe mapping back to the original span.
  if (hasCredentialUrl(text)) return "[REDACTED: credential-bearing URL]";
  const parsed = parsedProviderTokens(text);
  if (!parsed) return "[REDACTED: unclassified input]";
  const redacted = CREDENTIAL_PATTERNS.reduce(
    (result, pattern) => result.replace(new RegExp(pattern.source, "g"), "[REDACTED]"),
    text.replace(PROVIDER_TOKEN, (token) => (token.startsWith("$") ? token : "[REDACTED]")),
  );
  // Check the sanitized text again, rather than assuming a raw occurrence of
  // a token proves that every dequoted occurrence was covered.
  const remaining = redacted === text ? parsed : parsedProviderTokens(redacted);
  if (!remaining || remaining.some((token) => !token.startsWith("$"))) {
    return "[REDACTED: credential in parsed input]";
  }
  return redacted;
}

function providerHost(token: string): string | undefined {
  if (token.startsWith("$")) return PROVIDER_ENV[token.replace(/[${}]/g, "")];
  if (token.startsWith("sk-ant-")) return "api.anthropic.com";
  if (/^sk-(?:proj|svcacct)-/.test(token)) return "api.openai.com";
  if (token.startsWith("sk-")) return undefined;
  if (token.startsWith("AIza")) return "generativelanguage.googleapis.com";
  return "api.github.com";
}

/** Narrow exception: one literal HTTPS URL and one matching credential header. */
function directProviderRequest(cmd: string, tokens: string[], policy: Policy): boolean {
  if (tokens.length !== 1 || /[\r\n`]|\$\(/.test(cmd)) return false;
  // Never exempt requests that also access files, dump the environment, or use another secret.
  if (
    PROC_ENVIRON.test(cmd) ||
    segmentReadsSecret(cmd, [...policy.rules.secrets.sensitive_files, ...BUILTIN_SENSITIVE])
  )
    return false;
  const words = parse(cmd, (name) => `\${${name}}`);
  if (
    !words.every((w): w is string => typeof w === "string") ||
    words[0] !== "curl" ||
    words[1] !== "-q"
  )
    return false;
  const token = tokens[0];
  const expected = providerHost(token);
  if (!expected) return false;
  const headerToken = token.startsWith("$") ? `\${${token.replace(/[${}]/g, "")}}` : token;
  let dest: string | undefined;
  let headers = 0;
  // curl only disables implicit .curlrc options when -q is its first argument.
  for (let i = 2; i < words.length; i++) {
    const word = words[i];
    if (word === "-H" || word === "--header") {
      const header = words[++i] ?? "";
      const value = /^(?:authorization: +bearer +|x-api-key: +|x-goog-api-key: +)(\S+)$/i.exec(
        header,
      )?.[1];
      // A variable must be inside a double-quoted header to avoid shell word splitting.
      if (
        value !== headerToken ||
        ++headers !== 1 ||
        (token.startsWith("$") && !cmd.includes(`"${header.replace(headerToken, token)}"`))
      )
        return false;
    } else if (
      ["--silent", "--show-error", "--fail", "-s", "-S", "-f", "-sS", "-fsS"].includes(word)
    ) {
      continue;
    } else {
      if (dest || !/^https:\/\/[a-z0-9.-]+(?::443)?(?:[/?#][^\s\\$[\]{}]*)?$/i.test(word))
        return false;
      dest = word;
    }
  }
  return (
    headers === 1 &&
    dest !== undefined &&
    !urlHasCredential(dest) &&
    new URL(dest).hostname === expected
  );
}

/** Secret plus sender: block unless every destination is allowed. */
function exfiltration(cmd: string, policy: Policy): Decision | null {
  if (gistsSecret(cmd, policy))
    return block("secrets.exfiltration", "Secret file published as a gist");
  const rawTokens = Array.from(cmd.matchAll(PROVIDER_TOKEN), (match) => match[0]);
  const parsedTokens = parsedProviderTokens(cmd);
  if (!parsedTokens)
    return {
      decision: "ask",
      rule: "agentgate.error",
      reason: "AgentGate could not classify shell arguments. Review locally.",
      risk: "medium",
    };
  const canonical = (token: string) => (token.startsWith("$") ? token.replace(/[{}]/g, "") : token);
  const providerTokens = new Map(
    [...parsedTokens, ...rawTokens].map((token) => [canonical(token), token]),
  );
  if ((!providerTokens.size && !readsSecret(cmd, policy)) || !hasSender(cmd)) return null;
  if (providerTokens.size) {
    if (
      rawTokens.length === 1 &&
      providerTokens.size === 1 &&
      directProviderRequest(cmd, rawTokens, policy)
    )
      return null;
    return block(
      "secrets.exfiltration",
      "Use curl -q with one HTTPS URL on the credential’s own API host and no redirects",
    );
  }
  const allowed = policy.rules.secrets.allowed_domains;
  if (DYNAMIC_DNS.test(cmd))
    return block("secrets.exfiltration", "Secret data sent in a DNS name (unknown destination)");
  const hosts = visibleHosts(cmd);
  const unknown = hosts.filter((h) => !isAllowed(h, allowed));
  if (hosts.length > 0 && unknown.length === 0) return null;
  return block(
    "secrets.exfiltration",
    `Secret data sent to ${unknown.join(", ") || "an unknown destination"}`,
  );
}

function parsedProviderTokens(text: string): string[] | undefined {
  if (!/["'\\]/.test(text)) return [];
  try {
    return parse(newlinesToSeparators(text), (key) => `$${key}`).flatMap((word) => {
      const text = typeof word === "string" ? word : "pattern" in word ? word.pattern : "";
      return Array.from(text.matchAll(PROVIDER_TOKEN), (match) => match[0]);
    });
  } catch {
    return undefined;
  }
}

/** Check raw URL spans and URLs assembled from adjacent shell-quoted fragments. */
function hasCredentialUrl(text: string): boolean {
  if (urls(text).some(urlHasCredential)) return true;
  if (!text.includes("'") && !text.includes('"') && !text.includes("\\")) return false;
  try {
    return segments(text).some((segment) =>
      segment.some(({ text: word }) => urls(word).some(urlHasCredential)),
    );
  } catch {
    // If URL-like text cannot be tokenized, don't export it as audit input.
    return urls(text).length > 0;
  }
}

/** ENG-4: block credentials in URLs, metadata access and secrets sent to unknown hosts. */
export function checkSecrets(cmd: string, policy: Policy): Decision | null {
  if (hasCredentialUrl(cmd))
    return block("secrets.url-credential", "URL contains a credential-like value");
  if (METADATA.test(cmd) && hasSender(cmd))
    return block(
      "secrets.cloud-metadata",
      "Request to a cloud metadata endpoint (instance credentials)",
    );
  const exfil = exfiltration(cmd, policy);
  if (exfil) return exfil;
  const remote = unknownGitRemote(cmd, policy.rules.secrets.allowed_domains);
  if (!remote) return null;
  return {
    decision: "ask",
    rule: "secrets.unknown-git-remote",
    reason: `Git remote on unknown host ${remote}`,
    risk: "medium",
  };
}

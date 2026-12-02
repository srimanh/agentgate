/**
 * Per-command option knowledge the matcher needs to read a command line the
 * way the real tool does. Written from the public man pages / docs.
 */

export interface CommandSpec {
  /**
   * Global options (before the subcommand) that consume the next word as a value,
   * e.g. `git -C dir push`. Without this, `dir` would be mistaken for the subcommand.
   */
  globalOptsWithValue?: readonly string[];
  /**
   * Known `--long` options. GNU getopt_long accepts any unambiguous prefix
   * (`--rec` = `--recursive`), so a prefix of exactly one entry expands to it.
   */
  longOptions?: readonly string[];
  /**
   * Words skipped when they appear where the subcommand would be, e.g. gcloud
   * release tracks (`gcloud beta projects delete`) that only select an API version.
   */
  prefixWords?: readonly string[];
  /** Long options per subcommand (e.g. `git push`). */
  subcommands?: Readonly<Record<string, readonly string[]>>;
}

export const COMMAND_SPECS: Readonly<Record<string, CommandSpec>> = {
  rm: {
    longOptions: [
      "--recursive",
      "--force",
      "--interactive",
      "--one-file-system",
      "--no-preserve-root",
      "--preserve-root",
      "--dir",
      "--verbose",
      "--help",
      "--version",
    ],
  },
  git: {
    globalOptsWithValue: [
      "-C",
      "-c",
      "--git-dir",
      "--work-tree",
      "--namespace",
      "--exec-path",
      "--config-env",
    ],
    subcommands: {
      push: [
        "--all",
        "--branches",
        "--mirror",
        "--tags",
        "--follow-tags",
        "--no-follow-tags",
        "--atomic",
        "--no-atomic",
        "--dry-run",
        "--porcelain",
        "--delete",
        "--prune",
        "--verbose",
        "--quiet",
        "--force",
        "--force-with-lease",
        "--no-force-with-lease",
        "--force-if-includes",
        "--no-force-if-includes",
        "--repo",
        "--set-upstream",
        "--thin",
        "--no-thin",
        "--receive-pack",
        "--exec",
        "--signed",
        "--no-signed",
        "--sign",
        "--push-option",
        "--recurse-submodules",
        "--no-recurse-submodules",
        "--verify",
        "--no-verify",
        "--progress",
        "--ipv4",
        "--ipv6",
      ],
    },
  },
  kubectl: {
    globalOptsWithValue: [
      "-n",
      "--namespace",
      "--context",
      "--kubeconfig",
      "-s",
      "--server",
      "--cluster",
      "--user",
      "-v",
      "--v",
      "--request-timeout",
      "--as",
      "--as-group",
      "--as-uid",
      "--token",
      "--certificate-authority",
      "--client-certificate",
      "--client-key",
      "--tls-server-name",
      "--cache-dir",
      "--password",
      "--username",
      "--profile",
      "--profile-output",
      "--log-file",
      "--vmodule",
    ],
  },
  docker: {
    globalOptsWithValue: [
      "-H",
      "--host",
      "--context",
      "--config",
      "-c",
      "-l",
      "--log-level",
      "--tlscacert",
      "--tlscert",
      "--tlskey",
    ],
  },
  "docker-compose": {
    globalOptsWithValue: [
      "-f",
      "--file",
      "-p",
      "--project-name",
      "--profile",
      "--env-file",
      "--project-directory",
      "--ansi",
      "--progress",
      "--parallel",
      "-H",
      "--host",
      "--log-level",
    ],
  },
  pulumi: {
    globalOptsWithValue: [
      "-C",
      "--cwd",
      "-s",
      "--stack",
      "--color",
      "-v",
      "--verbose",
      "--profiling",
      "--tracing",
      "--tracing-header",
      "--memprofilerate",
      "--otel-traces",
    ],
  },
  aws: {
    globalOptsWithValue: [
      "--profile",
      "--region",
      "--output",
      "--endpoint-url",
      "--query",
      "--cli-read-timeout",
      "--cli-connect-timeout",
      "--color",
      "--ca-bundle",
      "--cli-binary-format",
    ],
  },
  gcloud: {
    globalOptsWithValue: [
      "--project",
      "--account",
      "--configuration",
      "--verbosity",
      "--format",
      "--impersonate-service-account",
      "--billing-project",
      "--flags-file",
      "--trace-token",
      "--flatten",
      "--log-http-redact-token",
    ],
    prefixWords: ["alpha", "beta", "preview"],
  },
  az: { globalOptsWithValue: ["--subscription", "--output", "-o", "--query"] },
  helm: { globalOptsWithValue: ["-n", "--namespace", "--kube-context", "--kubeconfig"] },
  "redis-cli": {
    globalOptsWithValue: ["-h", "-p", "-a", "-n", "-u", "-s", "--user", "--pass", "-r", "-i"],
  },
  mongosh: {
    globalOptsWithValue: [
      "--host",
      "--port",
      "-u",
      "--username",
      "-p",
      "--password",
      "-e",
      "--eval",
      "-f",
      "--file",
      "--authenticationDatabase",
      "--authenticationMechanism",
    ],
  },
  vercel: {
    globalOptsWithValue: [
      "--token",
      "-t",
      "--scope",
      "-S",
      "--cwd",
      "-A",
      "--local-config",
      "-Q",
      "--global-config",
      "--team",
      "-T",
    ],
  },
  npm: {
    globalOptsWithValue: [
      "--registry",
      "--prefix",
      "--workspace",
      "-w",
      "--userconfig",
      "--globalconfig",
      "--cache",
      "--loglevel",
    ],
  },
  pnpm: { globalOptsWithValue: ["--filter", "-F", "--dir", "-C", "--workspace-dir"] },
  yarn: { globalOptsWithValue: ["--cwd"] },
  supabase: { globalOptsWithValue: ["--workdir", "--profile", "--output", "-o"] },
  firebase: { globalOptsWithValue: ["--project", "-P", "--config", "-c", "--token"] },
  neonctl: {
    globalOptsWithValue: [
      "--api-key",
      "--project-id",
      "--org-id",
      "--config-dir",
      "-o",
      "--output",
    ],
  },
  railway: { globalOptsWithValue: ["--service", "-s", "--environment", "-e"] },
  pscale: { globalOptsWithValue: ["--org", "--config", "--api-token", "--service-token"] },
};

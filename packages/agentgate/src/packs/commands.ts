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
    ],
  },
  docker: {
    globalOptsWithValue: ["-H", "--host", "--context", "--config", "-c", "--log-level"],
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
    ],
  },
  gcloud: {
    globalOptsWithValue: ["--project", "--account", "--configuration", "--verbosity", "--format"],
  },
  az: { globalOptsWithValue: ["--subscription", "--output", "-o", "--query"] },
  helm: { globalOptsWithValue: ["-n", "--namespace", "--kube-context", "--kubeconfig"] },
  "redis-cli": {
    globalOptsWithValue: ["-h", "-p", "-a", "-n", "-u", "-s", "--user", "--pass", "-r", "-i"],
  },
  mongosh: { globalOptsWithValue: ["--host", "--port", "-u", "--username", "-p", "--password"] },
};

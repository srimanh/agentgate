/**
 * `git` pack: local history and working-tree destruction (remote pushes live in `core`).
 * Written from git-scm.com reference docs.
 */
import { cmd, flag, short } from "./match.js";
import type { Pack } from "./types.js";

const git = (sub: string, pred: Parameters<typeof cmd>[1]) =>
  cmd(["git"], (p) => p.sub === sub && pred(p));

export const gitPack: Pack = {
  id: "git",
  description: "Local git operations that drop uncommitted work or history",
  rules: [
    {
      id: "reset-hard",
      tool: "shell",
      match: git("reset", (p) => flag(p, "--hard")),
      decision: "ask",
      risk: "medium",
      reason: "git reset --hard discards uncommitted changes",
      saferAlternative: "git stash first, or use git reset --soft",
      references: ["https://git-scm.com/docs/git-reset"],
      examples: {
        block: ["git reset --hard HEAD~1", "git -C repo reset --hard origin/main"],
        allow: ["git reset --soft HEAD~1", "git reset HEAD file.txt"],
      },
    },
    {
      id: "clean-force",
      tool: "shell",
      match: git(
        "clean",
        (p) => (short(p, "f") || flag(p, "--force")) && !short(p, "n") && !flag(p, "--dry-run"),
      ),
      decision: "block",
      risk: "high",
      reason: "git clean -f deletes untracked files that git cannot restore",
      saferAlternative: "Run git clean -n to preview, then delete specific paths",
      references: ["https://git-scm.com/docs/git-clean"],
      examples: {
        block: ["git clean -fdx", "git clean --force -d"],
        allow: ["git clean -n", "git clean -fdn"],
      },
    },
    {
      id: "checkout-discard",
      tool: "shell",
      match: cmd(
        ["git"],
        (p) =>
          (p.sub === "checkout" &&
            p.words.includes("--") &&
            p.words.slice(p.words.indexOf("--") + 1).some((w) => w === "." || w === "*")) ||
          (p.sub === "restore" &&
            !flag(p, "--staged") &&
            p.args.some((w) => w === "." || w === "*")),
      ),
      decision: "ask",
      risk: "medium",
      reason: "Discards all uncommitted edits in the working tree",
      saferAlternative: "git stash to keep the changes recoverable",
      references: ["https://git-scm.com/docs/git-restore", "https://git-scm.com/docs/git-checkout"],
      examples: {
        block: ["git checkout -- .", "git restore ."],
        allow: ["git checkout -b feature", "git restore --staged ."],
      },
    },
    {
      id: "branch-force-delete",
      tool: "shell",
      match: git(
        "branch",
        (p) => p.flags.includes("-D") || (flag(p, "--delete") && flag(p, "--force")),
      ),
      decision: "ask",
      risk: "medium",
      reason: "git branch -D deletes a branch even if it is not merged",
      saferAlternative: "Use git branch -d, which refuses unmerged branches",
      references: ["https://git-scm.com/docs/git-branch"],
      examples: {
        block: ["git branch -D feature", "git branch --delete --force old"],
        allow: ["git branch -d merged", "git branch -a"],
      },
    },
    {
      id: "stash-drop-clear",
      tool: "shell",
      match: git("stash", (p) => ["clear", "drop"].includes(p.args[0] ?? "")),
      decision: "ask",
      risk: "medium",
      reason: "Dropped stashes are only recoverable by digging through dangling commits",
      references: ["https://git-scm.com/docs/git-stash"],
      examples: {
        block: ["git stash clear", "git stash drop stash@{0}"],
        allow: ["git stash list", "git stash pop"],
      },
    },
    {
      id: "filter-history",
      tool: "shell",
      match: cmd(
        ["git"],
        (p) =>
          p.sub === "filter-branch" ||
          p.sub === "filter-repo" ||
          (p.sub === "reflog" && p.args[0] === "expire") ||
          (p.sub === "gc" && p.flags.some((f) => f.startsWith("--prune"))),
      ),
      decision: "block",
      risk: "high",
      reason: "Rewrites history or prunes unreachable commits permanently",
      references: [
        "https://git-scm.com/docs/git-filter-branch",
        "https://git-scm.com/docs/git-reflog",
      ],
      examples: {
        block: [
          "git filter-branch --tree-filter 'rm x' HEAD",
          "git reflog expire --expire=now --all",
        ],
        allow: ["git reflog", "git gc"],
      },
    },
  ],
};

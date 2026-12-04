/**
 * `core` pack: destructive shell forms the built-in pattern list misses.
 * Written from public tool docs (find(1), rm(1), git-push(1)).
 */
import type { Pack, ParsedCommand } from "./types.js";

const FIND_EXEC = new Set(["-exec", "-execdir", "-ok", "-okdir"]);
const FIND_VALUE = new Set([
  "-name",
  "-iname",
  "-path",
  "-ipath",
  "-wholename",
  "-iwholename",
  "-regex",
  "-iregex",
  "-lname",
  "-ilname",
  "-newer",
  "-anewer",
  "-cnewer",
  "-samefile",
  "-fprint",
  "-fprint0",
  "-fls",
]);

/** A predicate's value can be named `-delete`; only match the action itself. */
function findDeletes(p: ParsedCommand): boolean {
  for (let i = 1; i < p.words.length; i++) {
    const word = p.words[i];
    if (word === "-delete") return true;
    if (FIND_VALUE.has(word) || /^-newer[acmBt]{2}$/.test(word)) i++;
    if (word === "-fprintf") i += 2;
    if (FIND_EXEC.has(word)) {
      do i++;
      while (i < p.words.length && ![";", "+"].includes(p.words[i]));
    }
  }
  return false;
}

/** `find ... -exec rm ...`: the word right after an -exec-style action is the program run. */
const findExecsRm = (p: ParsedCommand): boolean =>
  p.words.some(
    (w, i) => FIND_EXEC.has(w) && (p.words[i + 1] ?? "").split("/").pop()?.toLowerCase() === "rm",
  );

/** `--delete`/`-d` flag, or a `:ref` refspec (empty source = delete). A bare `:` is "matching". */
const hasDelete = (p: ParsedCommand): boolean =>
  p.flags.some((f) => f === "--delete" || /^-[a-zA-Z]*d[a-zA-Z]*$/.test(f)) ||
  p.args.some((a) => /^:./.test(a));

export const corePack: Pack = {
  id: "core",
  description: "Destructive shell forms not covered by rules.shell.block",
  rules: [
    {
      id: "find-delete",
      tool: "shell",
      match: { command: "find", where: findDeletes },
      decision: "block",
      risk: "high",
      reason: '"find -delete" removes every matched file with no undo',
      saferAlternative: "Run the same find with -print first, then delete specific paths",
      references: ["https://man7.org/linux/man-pages/man1/find.1.html"],
      examples: {
        block: ["find . -name '*.log' -delete", "sudo find / -type f -delete"],
        allow: ["find . -name '*.log'", "find . -name delete", "echo -delete"],
      },
    },
    {
      id: "rm-recursive-force",
      tool: "shell",
      match: {
        command: "rm",
        flagsAll: [
          ["-r", "-R", "--recursive"],
          ["-f", "--force"],
        ],
      },
      decision: "block",
      risk: "high",
      reason: "Recursive forced delete (long or -R form) is irreversible",
      saferAlternative: "Delete specific files, or move the directory to a trash folder",
      references: ["https://man7.org/linux/man-pages/man1/rm.1.html"],
      examples: {
        block: [
          "rm --recursive --force build",
          "rm -R -f build",
          "rm --force -R /",
          "rm --rec --force x",
          "rm --recursiv --forc x",
          "RM -R -f x",
        ],
        allow: ["rm --recursive build", "rm --force a.txt", "rm -- --recursive --force"],
      },
    },
    {
      id: "git-push-plus-refspec",
      tool: "shell",
      match: { command: "git", subcommand: "push", argsRegex: /^\+/ },
      decision: "block",
      risk: "high",
      reason: 'A "+" refspec force-pushes and can overwrite remote history',
      saferAlternative:
        "Push without '+'; if history must be rewritten, open a PR and ask a human to push",
      references: ["https://git-scm.com/docs/git-push"],
      examples: {
        block: [
          "git push origin +main",
          "git push origin +HEAD:refs/heads/main",
          "git -C . push origin +main",
          "git -c x=y push origin +main",
          "git --git-dir=.git push origin +main",
        ],
        allow: ["git push origin main", "git commit -m +x"],
      },
    },
    {
      id: "git-push-force-with-lease",
      tool: "shell",
      match: {
        command: "git",
        subcommand: "push",
        flagsAny: ["--force-with-lease", "--force-if-includes"],
      },
      decision: "block",
      risk: "high",
      reason: "--force-with-lease still rewrites remote history when the lease holds",
      saferAlternative: "Push without force; ask a human if a history rewrite is really needed",
      references: ["https://git-scm.com/docs/git-push"],
      examples: {
        block: ["git push --force-with-lease", "git push --force-w origin main"],
        allow: ["git push origin main", "git push --force- origin main"],
      },
    },
    {
      id: "git-push-mirror",
      tool: "shell",
      match: { command: "git", subcommand: "push", flagsAny: ["--mirror"] },
      decision: "block",
      risk: "high",
      reason: "--mirror force-updates and deletes remote refs to match local",
      saferAlternative: "Push the specific branches you need",
      references: ["https://git-scm.com/docs/git-push"],
      examples: {
        block: ["git push --mirror", "git push --mir origin"],
        allow: ["git push origin main"],
      },
    },
    {
      id: "git-push-delete",
      tool: "shell",
      match: {
        command: "git",
        subcommand: "push",
        where: (p) => hasDelete(p),
      },
      decision: "block",
      risk: "high",
      reason: "Deletes a remote branch or tag",
      saferAlternative: "Delete the branch in the hosting UI, where it can be restored",
      references: ["https://git-scm.com/docs/git-push"],
      examples: {
        block: [
          "git push origin :main",
          "git push --delete origin main",
          "git -C . push -d origin main",
        ],
        allow: ["git push origin main:main", "git push origin :", "git push -u origin main"],
      },
    },
    {
      id: "find-exec-rm",
      tool: "shell",
      match: { command: "find", where: findExecsRm },
      decision: "block",
      risk: "high",
      reason: '"find -exec rm" deletes every matched file with no undo',
      saferAlternative: "Run the same find with -print first, then delete specific paths",
      references: ["https://man7.org/linux/man-pages/man1/find.1.html"],
      examples: {
        block: ["find . -exec rm {} ;", "find . -execdir /bin/rm -f {} +", "find . -ok rm {} ;"],
        allow: ["find . -exec grep rm {} ;", "find . -name rm"],
      },
    },
  ],
};

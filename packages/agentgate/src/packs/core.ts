/**
 * `core` pack: destructive shell forms the built-in pattern list misses.
 * Written from public tool docs (find(1), rm(1), git-push(1)).
 */
import type { Pack } from "./types.js";

export const corePack: Pack = {
  id: "core",
  description: "Destructive shell forms not covered by rules.shell.block",
  rules: [
    {
      id: "find-delete",
      tool: "shell",
      match: { command: "find", flagsAny: ["-delete"] },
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
        block: ["rm --recursive --force build", "rm -R -f build", "rm --force -R /"],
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
      saferAlternative: "Push without '+'; if a rewrite is required use --force-with-lease",
      references: ["https://git-scm.com/docs/git-push"],
      examples: {
        block: ["git push origin +main", "git push origin +HEAD:refs/heads/main"],
        allow: ["git push origin main", "git commit -m +x"],
      },
    },
  ],
};

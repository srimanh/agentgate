/**
 * `package-publish`: an agent publishing or unpublishing packages ships code to
 * every downstream user (supply-chain blast radius). Written from registry CLI docs.
 */
import type { Pack } from "../types.js";
import { cmd, hasPath, sh, sub } from "./helpers.js";

export const packagePublishPack: Pack = {
  id: "package-publish",
  description: "Publishing, unpublishing or deprecating packages on public registries",
  rules: [
    {
      id: "npm-publish",
      tool: "shell",
      match: sh(
        ["npm", "pnpm", "yarn", "bun"],
        (p) => sub(p) === "publish" || hasPath(p, ["npm", "publish"]),
      ),
      decision: "ask",
      risk: "high",
      reason: "Publishing a package ships this code to every user who installs it",
      saferAlternative: "Run npm publish --dry-run and publish from CI with provenance",
      references: ["https://docs.npmjs.com/cli/commands/npm-publish"],
      examples: {
        block: ["npm publish --access public", "pnpm publish -r", "yarn npm publish"],
        allow: ["npm pack", "npm view react version"],
      },
    },
    {
      id: "npm-unpublish",
      tool: "shell",
      match: sh(["npm"], (p) => ["unpublish", "deprecate"].includes(sub(p) ?? "")),
      decision: "block",
      risk: "high",
      reason: "Unpublishing or deprecating breaks every project that depends on the package",
      references: [
        "https://docs.npmjs.com/cli/commands/npm-unpublish",
        "https://docs.npmjs.com/policies/unpublish",
      ],
      examples: {
        block: ["npm unpublish mylib --force", "npm deprecate mylib@1 'gone'"],
        allow: ["npm view mylib", "npm outdated"],
      },
    },
    {
      id: "pypi-upload",
      tool: "shell",
      match: sh(["twine", "uv", "poetry", "flit", "hatch"], (p) =>
        ["upload", "publish"].includes(sub(p) ?? ""),
      ),
      decision: "ask",
      risk: "high",
      reason: "Uploading to PyPI publishes this code to every installer",
      references: [
        "https://twine.readthedocs.io/en/stable/",
        "https://docs.astral.sh/uv/guides/package/",
      ],
      examples: {
        block: ["twine upload dist/*", "uv publish", "poetry publish --build"],
        allow: ["twine check dist/*", "uv build"],
      },
    },
    {
      id: "cargo-gem-publish",
      tool: "shell",
      match: {
        command: "cargo",
        where: (p) =>
          ["publish", "yank", "owner"].includes(sub(p) ?? "") && !p.flags.includes("--dry-run"),
      },
      decision: "ask",
      risk: "high",
      reason: "Publishing, yanking or changing owners on crates.io affects every dependant",
      references: ["https://doc.rust-lang.org/cargo/commands/cargo-publish.html"],
      examples: {
        block: ["cargo publish", "cargo yank --version 1.0.0"],
        allow: ["cargo build --release", "cargo publish --dry-run"],
      },
    },
    {
      id: "gem-push",
      tool: "shell",
      match: cmd("gem", ["push"]),
      decision: "ask",
      risk: "high",
      reason: "gem push publishes this code to rubygems.org",
      references: ["https://guides.rubygems.org/command-reference/#gem-push"],
      examples: {
        block: ["gem push mygem-1.0.0.gem", "gem push --host https://rubygems.org x.gem"],
        allow: ["gem build mygem.gemspec", "gem list"],
      },
    },
  ],
};

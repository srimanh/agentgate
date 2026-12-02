/**
 * `package-publish`: an agent publishing or unpublishing packages ships code to
 * every downstream user (supply-chain blast radius). Written from registry CLI docs.
 */
import type { Pack } from "../types.js";
import { cmd, hasPath, sh, sub, sub2 } from "./helpers.js";

export const packagePublishPack: Pack = {
  id: "package-publish",
  description: "Publishing, unpublishing or deprecating packages on public registries",
  rules: [
    {
      id: "npm-publish",
      tool: "shell",
      match: sh(
        ["npm", "pnpm", "yarn", "bun"],
        (p) =>
          (sub(p) === "publish" || hasPath(p, ["npm", "publish"])) &&
          !p.flags.includes("--dry-run"),
      ),
      decision: "ask",
      risk: "high",
      reason: "Publishing a package ships this code to every user who installs it",
      saferAlternative: "Run npm publish --dry-run and publish from CI with provenance",
      references: ["https://docs.npmjs.com/cli/commands/npm-publish"],
      examples: {
        block: ["npm publish --access public", "pnpm publish -r", "yarn npm publish"],
        allow: ["npm pack", "npm view react version", "npm publish --dry-run"],
      },
    },
    {
      id: "npm-dist-tag",
      tool: "shell",
      match: sh(
        ["npm", "pnpm", "yarn"],
        (p) => sub(p) === "dist-tag" && ["add", "rm"].includes(sub2(p) ?? ""),
      ),
      decision: "ask",
      risk: "high",
      reason:
        "Moving a dist-tag (e.g. latest) changes what every user installs, with no new publish",
      references: ["https://docs.npmjs.com/cli/commands/npm-dist-tag"],
      examples: {
        block: ["npm dist-tag add mylib@1.0.1 latest", "npm --registry x dist-tag rm mylib beta"],
        allow: ["npm dist-tag ls mylib", "npm view mylib dist-tags"],
      },
    },
    {
      id: "nuget-push",
      tool: "shell",
      match: sh(["dotnet", "nuget"], (p) =>
        hasPath(p, p.words[0] === "dotnet" ? ["nuget", "push"] : ["push"]),
      ),
      decision: "ask",
      risk: "high",
      reason: "nuget push publishes this package to every NuGet consumer",
      references: ["https://learn.microsoft.com/dotnet/core/tools/dotnet-nuget-push"],
      examples: {
        block: [
          "dotnet nuget push pkg.1.0.0.nupkg -s https://api.nuget.org/v3/index.json",
          "nuget push x.nupkg",
        ],
        allow: ["dotnet pack", "dotnet nuget list source"],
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
        block: ["twine upload dist/*", "python -m twine upload dist/*", "uv publish"],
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

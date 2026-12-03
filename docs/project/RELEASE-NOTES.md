# AgentGate Release Notes (Internal Pre-Release Status)

- **Issue**: #115 (`REL-1`)
- **Product / CLI**: AgentGate (`agentgate` executable)
- **Provisional npm package name**: `@srimanh/agentgate@0.1.0` (`publishConfig.access: "public"`, `bin.agentgate: "dist/cli/index.js"`)
- **Scope ownership & publishing status**: Pending confirmation by `@srimanh`. No package has been registered or published to npm, and public docs intentionally defer npm installation instructions until publication and registry verification are complete.
- **Documented fallback name**: `agentgate-guard` is retained **only** as an internal fallback candidate if `@srimanh` scope ownership cannot be confirmed prior to release. (Unscoped `agentgate` on npm is controlled by a third party.)
- **Hook execution model**: `agentgate init` configures `.claude/settings.json` to invoke the locally installed CLI entrypoint directly (`node node_modules/@srimanh/agentgate/dist/cli/index.js hook` in external repositories; `node packages/agentgate/dist/cli/index.js hook` in this monorepo), avoiding runtime `npx` cache dependency or registry downloads while safely migrating standalone legacy `npx agentgate hook` entries.

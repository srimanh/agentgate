/** Public API of the agentgate package. */
export * from "./types.js";
export { decide } from "./engine/index.js";
export { loadPolicy } from "./policy.js";
export { explainAction, type Explanation } from "./engine/explain.js";
export { PACKS, getPack, formatPacksList } from "./packs/index.js";
export type { Pack, PackRule, CommandMatcher } from "./packs/types.js";

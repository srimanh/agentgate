/**
 * Production target matching (ENG-5).
 *
 * Teams list production targets once in agentgate.yaml; for MCP tools these are
 * the server names from .mcp.json. Matching is exact but case-insensitive, so a
 * server called "Main-DB" still counts when the policy says "main-db".
 */
import type { Policy } from "../types.js";

export function isProductionTarget(target: string | undefined, policy: Policy): boolean {
  if (!target) return false;
  const t = target.toLowerCase();
  return policy.production_targets.some((p) => p.toLowerCase() === t);
}

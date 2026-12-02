/**
 * Browser shim for `node:module` used by the engine's lazy SQL parser load.
 * Only the client playground bundle is aliased to this; the server keeps Node's.
 * Loads the PostgreSQL-only build of node-sql-parser to keep the chunk small.
 */
import { Parser } from "node-sql-parser/build/postgresql";

export function createRequire(): (id: string) => unknown {
  return (id: string) => {
    if (id === "node-sql-parser") return { Parser };
    throw new Error(`module not available in browser: ${id}`);
  };
}

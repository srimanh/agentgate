/**
 * PACK-1 infrastructure packs, off by default; enable by id or the `recommended` preset.
 */
import { awsPack } from "./aws.js";
import { dockerPack } from "./docker.js";
import { filesystemPack } from "./filesystem.js";
import { gcpAzurePack } from "./gcp-azure.js";
import { gitPack } from "./git.js";
import { kubernetesPack } from "./kubernetes.js";
import { mongodbRedisPack } from "./mongodb-redis.js";
import { postgresMysqlPack } from "./postgres-mysql.js";
import { systemPack } from "./system.js";
import { terraformPulumiPack } from "./terraform-pulumi.js";
import type { Pack } from "./types.js";

export const INFRA_PACKS: readonly Pack[] = [
  filesystemPack,
  gitPack,
  postgresMysqlPack,
  mongodbRedisPack,
  kubernetesPack,
  dockerPack,
  terraformPulumiPack,
  awsPack,
  gcpAzurePack,
  systemPack,
];

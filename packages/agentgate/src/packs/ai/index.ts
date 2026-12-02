/**
 * AI-era packs (PACK-2): risks that exist because agents now drive real
 * platforms, keys and registries. Order = shipping priority.
 */
import type { Pack } from "../types.js";
import { vibePlatformsPack } from "./vibe-platforms.js";
import { llmKeysPack } from "./llm-keys.js";
import { hallucinatedPackagesPack } from "./hallucinated-packages.js";
import { mcpPoisoningPack } from "./mcp-poisoning.js";
import { costRunawayPack } from "./cost-runaway.js";
import { packagePublishPack } from "./package-publish.js";
import { ciSecretsPack } from "./ci-secrets.js";
import { paymentsPack } from "./payments.js";
import { emailMessagingPack } from "./email-messaging.js";
import { dnsCdnPack } from "./dns-cdn.js";
import { authIdentityPack } from "./auth-identity.js";
import { backupsPack } from "./backups.js";
import { dataExportPack } from "./data-export.js";
import { promptInjectionPack } from "./prompt-injection.js";
import { vectorDbPack } from "./vector-db.js";

export const AI_PACKS: readonly Pack[] = [
  vibePlatformsPack,
  llmKeysPack,
  hallucinatedPackagesPack,
  mcpPoisoningPack,
  costRunawayPack,
  packagePublishPack,
  ciSecretsPack,
  paymentsPack,
  emailMessagingPack,
  dnsCdnPack,
  authIdentityPack,
  backupsPack,
  dataExportPack,
  promptInjectionPack,
  vectorDbPack,
];

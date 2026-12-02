/**
 * `dns-cdn`: one DNS or CDN change takes a whole product offline (or hands a
 * subdomain to a takeover). Written from Route 53, Cloud DNS and Cloudflare docs.
 */
import type { Pack } from "../types.js";
import { cmd, curlTo, sh } from "./helpers.js";

export const dnsCdnPack: Pack = {
  id: "dns-cdn",
  description: "DNS zone/record deletes and CDN purges or teardown",
  rules: [
    {
      id: "route53-change",
      tool: "shell",
      match: sh(
        "aws",
        (p) =>
          p.words.includes("route53") &&
          p.words.some((w) => /^(change-resource-record-sets|delete-hosted-zone)$/.test(w)),
      ),
      decision: "ask",
      risk: "high",
      reason: "Route 53 record or zone change can take the domain offline",
      references: [
        "https://docs.aws.amazon.com/cli/latest/reference/route53/change-resource-record-sets.html",
      ],
      examples: {
        block: [
          "aws route53 delete-hosted-zone --id Z1",
          "aws route53 change-resource-record-sets --hosted-zone-id Z1 --change-batch file://c.json",
        ],
        allow: [
          "aws route53 list-hosted-zones",
          "aws route53 list-resource-record-sets --hosted-zone-id Z1",
        ],
      },
    },
    {
      id: "gcloud-dns-delete",
      tool: "shell",
      match: cmd("gcloud", ["dns"], (p) => p.words.includes("delete")),
      decision: "ask",
      risk: "high",
      reason: "Deleting a Cloud DNS zone or record breaks resolution for the domain",
      references: ["https://cloud.google.com/sdk/gcloud/reference/dns"],
      examples: {
        block: [
          "gcloud dns managed-zones delete prod-zone",
          "gcloud dns record-sets delete www.example.com. --zone=z --type=A",
        ],
        allow: ["gcloud dns record-sets list --zone=z", "gcloud dns managed-zones list"],
      },
    },
    {
      id: "cloudflare-dns-delete",
      tool: "shell",
      match: curlTo(
        /api\.cloudflare\.com\/client\/v4\/zones(\/[^/\s]+(\/dns_records\/[^/\s]+)?)?(\s|$|["'])/,
        ["DELETE"],
      ),
      decision: "block",
      risk: "high",
      reason: "Deleting a Cloudflare zone or DNS record takes traffic offline",
      references: [
        "https://developers.cloudflare.com/api/resources/dns/subresources/records/methods/delete/",
      ],
      examples: {
        block: [
          'curl -X DELETE https://api.cloudflare.com/client/v4/zones/z1/dns_records/r1 -H "Authorization: Bearer $T"',
          "curl --request DELETE https://api.cloudflare.com/client/v4/zones/z1",
        ],
        allow: [
          "curl https://api.cloudflare.com/client/v4/zones/z1/dns_records",
          "curl -X GET https://api.cloudflare.com/client/v4/zones",
        ],
      },
    },
    {
      id: "cdn-purge-all",
      tool: "shell",
      match: sh(
        ["curl", "aws"],
        (p) =>
          (p.words[0] === "curl" &&
            p.words.some((w) => /\/purge_cache/.test(w)) &&
            p.words.some((w) => /purge_everything/.test(w))) ||
          (p.words.includes("create-invalidation") &&
            p.words.some((w) => w === "/*" || w === "'/*'")),
      ),
      decision: "ask",
      risk: "medium",
      reason: "Purging the whole CDN cache sends all traffic to origin at once",
      references: [
        "https://developers.cloudflare.com/cache/how-to/purge-cache/purge-everything/",
        "https://docs.aws.amazon.com/cli/latest/reference/cloudfront/create-invalidation.html",
      ],
      examples: {
        block: [
          "curl -X POST https://api.cloudflare.com/client/v4/zones/z/purge_cache -d '{\"purge_everything\":true}'",
          "aws cloudfront create-invalidation --distribution-id E1 --paths '/*'",
        ],
        allow: [
          "aws cloudfront create-invalidation --distribution-id E1 --paths /index.html",
          "aws cloudfront list-distributions",
        ],
      },
    },
  ],
};

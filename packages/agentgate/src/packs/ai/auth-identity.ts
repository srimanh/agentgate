/**
 * `auth-identity`: IAM and identity changes that hand out admin access, create
 * long-lived keys or delete users. Written from AWS IAM, GCP IAM and Auth0/Clerk docs.
 */
import type { Pack } from "../types.js";
import { cmd, curlTo, raw, sh } from "./helpers.js";

export const authIdentityPack: Pack = {
  id: "auth-identity",
  description: "Admin grants, access-key creation, user deletion and auth bypass",
  rules: [
    {
      id: "aws-admin-grant",
      tool: "shell",
      match: sh(
        "aws",
        (p) =>
          p.words.includes("iam") &&
          p.words.some((w) => /^attach-(user|role|group)-policy$/.test(w)) &&
          p.words.some((w) => /(AdministratorAccess|IAMFullAccess|PowerUserAccess)/.test(w)),
      ),
      decision: "block",
      risk: "high",
      reason: "Attaching an admin-level IAM policy gives full account control",
      saferAlternative: "Grant a least-privilege policy scoped to the resources needed",
      references: ["https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html"],
      examples: {
        block: [
          "aws iam attach-user-policy --user-name bot --policy-arn arn:aws:iam::aws:policy/AdministratorAccess",
          "aws iam attach-role-policy --role-name r --policy-arn arn:aws:iam::aws:policy/IAMFullAccess",
        ],
        allow: [
          "aws iam attach-role-policy --role-name r --policy-arn arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess",
          "aws iam list-attached-user-policies --user-name bot",
        ],
      },
    },
    {
      id: "aws-access-key",
      tool: "shell",
      match: sh(
        "aws",
        (p) =>
          p.words.includes("iam") &&
          p.words.some((w) =>
            /^(create-access-key|create-login-profile|update-assume-role-policy)$/.test(w),
          ),
      ),
      decision: "ask",
      risk: "high",
      reason: "Creating long-lived IAM credentials or changing who can assume a role",
      references: ["https://docs.aws.amazon.com/cli/latest/reference/iam/create-access-key.html"],
      examples: {
        block: [
          "aws iam create-access-key --user-name bot",
          "aws iam update-assume-role-policy --role-name r --policy-document file://t.json",
        ],
        allow: ["aws iam list-access-keys --user-name bot", "aws sts get-caller-identity"],
      },
    },
    {
      id: "gcp-owner-grant",
      tool: "shell",
      match: sh(
        "gcloud",
        (p) =>
          p.words.includes("add-iam-policy-binding") &&
          p.words.some((w) =>
            /roles\/(owner|editor|iam\.securityAdmin|resourcemanager\.organizationAdmin)\b/.test(w),
          ),
      ),
      decision: "block",
      risk: "high",
      reason: "Granting owner/editor/security-admin on a GCP resource gives near-full control",
      references: ["https://cloud.google.com/iam/docs/understanding-roles#basic"],
      examples: {
        block: [
          "gcloud projects add-iam-policy-binding p --member=user:a@x.com --role=roles/owner",
          "gcloud projects add-iam-policy-binding p --member user:a@x.com --role roles/editor",
        ],
        allow: [
          "gcloud projects add-iam-policy-binding p --member=user:a@x.com --role=roles/viewer",
          "gcloud projects get-iam-policy p",
        ],
      },
    },
    {
      id: "gcp-sa-key",
      tool: "shell",
      match: cmd("gcloud", ["iam", "service-accounts", "keys", "create"]),
      decision: "ask",
      risk: "high",
      reason: "Service-account key files are long-lived credentials that leak easily",
      references: [
        "https://cloud.google.com/iam/docs/best-practices-for-managing-service-account-keys",
      ],
      examples: {
        block: [
          "gcloud iam service-accounts keys create key.json --iam-account sa@p.iam.gserviceaccount.com",
          "gcloud iam service-accounts keys create k.json --iam-account=x",
        ],
        allow: [
          "gcloud iam service-accounts keys list --iam-account x",
          "gcloud iam service-accounts list",
        ],
      },
    },
    {
      id: "idp-user-delete",
      tool: "shell",
      match: curlTo(
        /(\.auth0\.com\/api\/v2\/users\/|api\.clerk\.(com|dev)\/v1\/users\/|\/auth\/v1\/admin\/users\/)/,
        ["DELETE"],
      ),
      decision: "block",
      risk: "high",
      reason: "Deleting identity-provider users locks real people out and drops their data",
      references: [
        "https://auth0.com/docs/api/management/v2/users/delete-users-by-id",
        "https://clerk.com/docs/reference/backend-api/tag/Users#operation/DeleteUser",
      ],
      examples: {
        block: [
          "curl -X DELETE https://acme.auth0.com/api/v2/users/auth0%7C1",
          'curl -X DELETE https://api.clerk.com/v1/users/user_1 -H "Authorization: Bearer $K"',
        ],
        allow: [
          "curl https://acme.auth0.com/api/v2/users/auth0%7C1",
          "curl https://api.clerk.com/v1/users",
        ],
      },
    },
    {
      id: "sql-superuser",
      tool: "sql",
      match: raw(
        /\b(alter|create)\s+(role|user)\b[^;]*\b(superuser|bypassrls)\b|\bgrant\s+all\s+privileges\s+on\s+\*\.\*/i,
      ),
      decision: "block",
      risk: "high",
      reason:
        "Creating a superuser/BYPASSRLS role or granting ALL on *.* removes all access control",
      references: [
        "https://www.postgresql.org/docs/current/sql-createrole.html",
        "https://dev.mysql.com/doc/refman/8.0/en/grant.html",
      ],
      examples: {
        block: ["ALTER ROLE app SUPERUSER", "GRANT ALL PRIVILEGES ON *.* TO 'bot'@'%'"],
        allow: ["CREATE ROLE reader NOLOGIN", "GRANT SELECT ON orders TO reader"],
      },
    },
  ],
};

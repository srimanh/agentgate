/**
 * `email-messaging`: an agent sending email/SMS/chat at scale, or a prompt-injected
 * agent spamming customers. Written from provider API references.
 */
import type { Pack } from "../types.js";
import { curlTo, sh } from "./helpers.js";

const SEND =
  /(api\.sendgrid\.com\/v3\/mail\/send|api\.resend\.com\/(emails|broadcasts)|api\.postmarkapp\.com\/email|api\.mailgun\.net\/v3\/[^/\s]+\/messages|api\.twilio\.com\/[^\s]*\/Messages(\.json)?|api\.brevo\.com\/v3\/smtp\/email)/;

export const emailMessagingPack: Pack = {
  id: "email-messaging",
  description: "Email, SMS and chat sends to real recipients",
  rules: [
    {
      id: "provider-send",
      tool: "shell",
      match: curlTo(SEND, ["POST"]),
      decision: "ask",
      risk: "medium",
      reason: "This call sends real email/SMS to real people; it cannot be unsent",
      saferAlternative: "Use the provider's sandbox/test mode or a test recipient",
      references: [
        "https://www.twilio.com/docs/messaging/api/message-resource",
        "https://www.twilio.com/docs/sendgrid/api-reference/mail-send/mail-send",
        "https://resend.com/docs/api-reference/emails/send-email",
      ],
      examples: {
        block: [
          'curl https://api.sendgrid.com/v3/mail/send -H "Authorization: Bearer $K" -d @m.json',
          "curl -X POST https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json --data-urlencode To=+1555",
        ],
        allow: [
          "curl https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json -u $SID:$TOK",
          'curl https://api.resend.com/domains -H "Authorization: Bearer $K"',
        ],
      },
    },
    {
      id: "aws-ses-sns-send",
      tool: "shell",
      match: sh(
        "aws",
        (p) =>
          (p.words.includes("ses") || p.words.includes("sesv2") || p.words.includes("sns")) &&
          p.words.some((w) =>
            /^(send-email|send-raw-email|send-bulk-email|send-bulk-templated-email|publish)$/.test(
              w,
            ),
          ),
      ),
      decision: "ask",
      risk: "medium",
      reason: "SES/SNS send reaches real recipients and counts against sender reputation",
      references: [
        "https://docs.aws.amazon.com/cli/latest/reference/sesv2/send-email.html",
        "https://docs.aws.amazon.com/cli/latest/reference/sns/publish.html",
      ],
      examples: {
        block: [
          "aws sesv2 send-email --from-email-address a@x.com --destination file://d.json",
          "aws sns publish --topic-arn arn:x --message hi",
        ],
        allow: ["aws sesv2 get-account", "aws sns list-topics"],
      },
    },
    {
      id: "slack-broadcast",
      tool: "shell",
      match: curlTo(
        /(slack\.com\/api\/chat\.postMessage|hooks\.slack\.com\/services\/|discord(app)?\.com\/api\/webhooks\/)/,
        ["POST"],
      ),
      decision: "ask",
      risk: "low",
      reason:
        "Posting to Slack/Discord on the team's behalf; injected content can phish colleagues",
      references: [
        "https://api.slack.com/methods/chat.postMessage",
        "https://api.slack.com/messaging/webhooks",
      ],
      examples: {
        block: [
          'curl -X POST https://hooks.slack.com/services/T/B/X -d \'{"text":"hi"}\'',
          "curl https://slack.com/api/chat.postMessage -d channel=C1 -d text=hi",
        ],
        allow: [
          "curl https://slack.com/api/conversations.list",
          "curl https://status.slack.com/api/v2.0.0/current",
        ],
      },
    },
  ],
};

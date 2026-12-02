/**
 * `payments`: money-moving API calls (refunds, payouts, charges, live keys).
 * Written from Stripe and PayPal public API references.
 */
import type { Pack } from "../types.js";
import { curlTo, raw, sh } from "./helpers.js";

const STRIPE_MONEY =
  /api\.stripe\.com\/v1\/(refunds|payouts|transfers|charges|payment_intents\/[^/\s]+\/(capture|confirm)|subscriptions\/[^/\s]+$|customers\/[^/\s]+$)/;

export const paymentsPack: Pack = {
  id: "payments",
  description: "Refunds, payouts, charges and live payment keys",
  rules: [
    {
      id: "stripe-live-key",
      tool: "shell",
      match: raw(/\b(sk|rk)_live_[A-Za-z0-9]{10,}/),
      decision: "block",
      risk: "high",
      reason: "Live Stripe secret key in a command: real money, and the key leaks into logs",
      saferAlternative: "Use a sk_test_ key in development; keep live keys in the secret manager",
      references: ["https://docs.stripe.com/keys"],
      examples: {
        block: [
          "curl https://api.stripe.com/v1/charges -u sk_live_abcdefghijklmnop:",
          "export STRIPE_KEY=rk_live_1234567890abc",
        ],
        allow: [
          "curl https://api.stripe.com/v1/charges -u sk_test_abcdefghijklmnop:",
          "echo sk_live_",
        ],
      },
    },
    {
      id: "stripe-money-move",
      tool: "shell",
      match: curlTo(STRIPE_MONEY, ["POST", "DELETE"]),
      decision: "ask",
      risk: "high",
      reason: "This Stripe call moves or refunds real money, or cancels a subscription",
      references: [
        "https://docs.stripe.com/api/refunds/create",
        "https://docs.stripe.com/api/payouts/create",
      ],
      examples: {
        block: [
          "curl https://api.stripe.com/v1/refunds -u $K: -d charge=ch_1",
          "curl -X DELETE https://api.stripe.com/v1/subscriptions/sub_1 -u $K:",
        ],
        allow: [
          "curl https://api.stripe.com/v1/refunds -u $K:",
          "curl https://api.stripe.com/v1/balance -u $K:",
        ],
      },
    },
    {
      id: "stripe-cli-money",
      tool: "shell",
      match: sh(
        "stripe",
        (p) =>
          /^(refunds|payouts|transfers|charges|subscriptions)$/.test(p.words[1] ?? "") &&
          /^(create|cancel|capture|update|delete)$/.test(p.words[2] ?? "") &&
          !p.words.includes("--test-mode") &&
          p.flags.includes("--live"),
      ),
      decision: "ask",
      risk: "high",
      reason: "stripe CLI with --live moves real money",
      references: ["https://docs.stripe.com/cli/resources"],
      examples: {
        block: [
          "stripe refunds create --charge ch_1 --live",
          "stripe subscriptions cancel sub_1 --live",
        ],
        allow: ["stripe refunds create --charge ch_1", "stripe charges list --live"],
      },
    },
    {
      id: "paypal-payout",
      tool: "shell",
      match: curlTo(/api(-m)?\.paypal\.com\/v\d\/payments\/(payouts|captures\/[^/\s]+\/refund)/, [
        "POST",
      ]),
      decision: "ask",
      risk: "high",
      reason: "PayPal payout/refund call sends real money",
      references: ["https://developer.paypal.com/docs/api/payments.payouts-batch/v1/"],
      examples: {
        block: [
          "curl -X POST https://api-m.paypal.com/v1/payments/payouts -d @p.json",
          "curl https://api-m.paypal.com/v2/payments/captures/C1/refund -d '{}'",
        ],
        allow: [
          "curl -X POST https://api-m.sandbox.paypal.com/v1/payments/payouts -d @p.json",
          "curl https://api-m.paypal.com/v1/payments/payouts/B1",
        ],
      },
    },
  ],
};

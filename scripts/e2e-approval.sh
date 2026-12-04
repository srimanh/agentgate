#!/usr/bin/env bash
# E2E-1 (#88): scripted end-to-end human approval check using piped PreToolUse JSON.
# Supports --scenario approve (default), --scenario deny, and --scenario timeout.
# Never executes SQL and never runs multiple live scenarios automatically.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CLI_JS="$ROOT_DIR/packages/agentgate/dist/cli/index.js"
HOOK_JS="$ROOT_DIR/packages/agentgate/dist/cli/hook.js"
TEMPLATE_YAML="$ROOT_DIR/packages/agentgate/templates/agentgate.yaml"

SCENARIO="approve"
API_URL="${AGENTGATE_API_URL:-https://agentgate-killswitch.vercel.app}"
PROJECT_KEY="${AGENTGATE_PROJECT_KEY:-}"
TARGET="${AGENTGATE_E2E_TARGET:-prod-db}"
ACTOR="${AGENTGATE_E2E_USER:-${USER:-e2e-runner}}"
SQL_INPUT="${AGENTGATE_E2E_SQL:-DELETE FROM users WHERE id = 999999999}"
TIMEOUT_OVERRIDE="${AGENTGATE_E2E_TIMEOUT_SECONDS:-}"

usage() {
  cat >&2 <<'EOF'
Usage:
  AGENTGATE_PROJECT_KEY=<key> [AGENTGATE_API_URL=https://agentgate-killswitch.vercel.app] \
    bash scripts/e2e-approval.sh [--scenario approve|deny|timeout]

Options:
  --scenario <name>      Expected outcome: approve (default), deny, or timeout
  -h, --help             Show this help message

Optional env overrides:
  AGENTGATE_E2E_TARGET   Production target in agentgate.yaml (default: prod-db)
  AGENTGATE_E2E_SESSION  Session ID recorded in Supabase (default: unique e2e-<scenario>-<UTC>-<hex>)
  AGENTGATE_E2E_USER     User name shown in Slack & dashboard (default: $USER)
  AGENTGATE_E2E_SQL      SQL payload evaluated by hook only, never executed (default: DELETE ... id = 999999999)
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -h|--help)
      usage
      exit 0
      ;;
    --scenario)
      if [[ $# -lt 2 ]]; then
        echo "error: --scenario requires a value (approve, deny, or timeout)" >&2
        usage
        exit 1
      fi
      SCENARIO="$2"
      shift 2
      ;;
    --scenario=*)
      SCENARIO="${1#--scenario=}"
      shift
      ;;
    *)
      echo "error: unknown argument: $1" >&2
      usage
      exit 1
      ;;
  esac
done

case "$SCENARIO" in
  approve|deny|timeout) ;;
  *)
    echo "error: invalid scenario '$SCENARIO' (expected approve, deny, or timeout)" >&2
    usage
    exit 1
    ;;
esac

if [[ -z "$PROJECT_KEY" ]]; then
  echo "error: AGENTGATE_PROJECT_KEY is required (ask the project owner by DM)." >&2
  usage
  exit 1
fi

if [[ ! -f "$TEMPLATE_YAML" ]]; then
  echo "error: template policy not found at $TEMPLATE_YAML" >&2
  exit 1
fi

if [[ ! -f "$CLI_JS" || ! -f "$HOOK_JS" ]]; then
  echo "Building agentgate CLI..." >&2
  (cd "$ROOT_DIR" && npm run build -w agentgate >/dev/null)
fi

SESSION_ID="${AGENTGATE_E2E_SESSION:-e2e-${SCENARIO}-$(date -u +%Y%m%dT%H%M%SZ)-$(node -e 'process.stdout.write(require("node:crypto").randomBytes(3).toString("hex"))')}"

TMP_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

cp "$TEMPLATE_YAML" "$TMP_DIR/agentgate.yaml"
if [[ "$TARGET" != "prod-db" || -n "$TIMEOUT_OVERRIDE" ]]; then
  TARGET="$TARGET" TIMEOUT_OVERRIDE="$TIMEOUT_OVERRIDE" node -e '
    const fs = require("node:fs");
    const p = process.argv[1];
    let raw = fs.readFileSync(p, "utf8");
    const target = process.env.TARGET;
    const timeout = process.env.TIMEOUT_OVERRIDE;
    if (target && target !== "prod-db") {
      raw = raw.replace("  - prod-db", "  - " + JSON.stringify(target));
    }
    if (timeout) {
      const n = Number(timeout);
      if (!Number.isFinite(n) || n <= 0) {
        console.error("error: invalid AGENTGATE_E2E_TIMEOUT_SECONDS");
        process.exit(1);
      }
      raw = raw.replace("timeout_seconds: 120", "timeout_seconds: " + n);
    }
    fs.writeFileSync(p, raw);
  ' "$TMP_DIR/agentgate.yaml"
fi

PAYLOAD="$(
  SESSION_ID="$SESSION_ID" TARGET="$TARGET" SQL_INPUT="$SQL_INPUT" node -e '
    process.stdout.write(JSON.stringify({
      session_id: process.env.SESSION_ID,
      tool_name: "mcp__" + process.env.TARGET + "__query",
      tool_input: { sql: process.env.SQL_INPUT },
    }));
  '
)"

# Pre-verify locally (without executing SQL or contacting the API) that payload evaluates to ASK.
PRECHECK_RULE="$(
  cd "$TMP_DIR" && PAYLOAD="$PAYLOAD" HOOK_JS="$HOOK_JS" node --input-type=module -e '
    const { evaluateHook } = await import(process.env.HOOK_JS);
    const res = evaluateHook(process.env.PAYLOAD);
    if (!res.decision || res.decision.decision !== "ask") {
      console.error("error: expected initial local decision=ask, got " + (res.decision ? res.decision.decision : "null"));
      process.exit(1);
    }
    process.stdout.write(res.decision.rule);
  '
)"

START_ISO="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
START_MS="$(node -e 'process.stdout.write(String(Date.now()))')"
EFFECTIVE_TIMEOUT="${TIMEOUT_OVERRIDE:-120}"

echo "[e2e-1] scenario=$SCENARIO started_at=$START_ISO initial_decision=ask initial_rule=$PRECHECK_RULE" >&2
echo "[e2e-1] api_url=$API_URL timeout_seconds=$EFFECTIVE_TIMEOUT" >&2
echo "[e2e-1] session_id=$SESSION_ID target=$TARGET user=$ACTOR" >&2
case "$SCENARIO" in
  approve)
    echo "[e2e-1] sending piped PreToolUse payload (no SQL executed) -> click Approve in Slack (#agentgate1) within ${EFFECTIVE_TIMEOUT}s..." >&2
    ;;
  deny)
    echo "[e2e-1] sending piped PreToolUse payload (no SQL executed) -> click Deny in Slack (#agentgate1) within ${EFFECTIVE_TIMEOUT}s..." >&2
    ;;
  timeout)
    echo "[e2e-1] sending piped PreToolUse payload (no SQL executed) -> DO NOT click Approve or Deny; waiting ${EFFECTIVE_TIMEOUT}s..." >&2
    ;;
esac

STDERR_FILE="$TMP_DIR/hook.stderr"
set +e
HOOK_STDOUT="$(
  cd "$TMP_DIR" && \
    printf '%s' "$PAYLOAD" | \
    USER="$ACTOR" AGENTGATE_API_URL="$API_URL" AGENTGATE_PROJECT_KEY="$PROJECT_KEY" \
    node "$CLI_JS" hook 2>"$STDERR_FILE"
)"
HOOK_EXIT=$?
set -e

END_MS="$(node -e 'process.stdout.write(String(Date.now()))')"
ELAPSED_MS=$((END_MS - START_MS))
ELAPSED_SEC="$(ELAPSED_MS="$ELAPSED_MS" node -e 'process.stdout.write((Number(process.env.ELAPSED_MS) / 1000).toFixed(2))')"
END_ISO="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
HOOK_STDERR="$(cat "$STDERR_FILE")"

if [[ -n "$HOOK_STDERR" ]]; then
  echo "[e2e-1] hook stderr:" >&2
  printf '%s\n' "$HOOK_STDERR" >&2
fi

echo "[e2e-1] completed_at=$END_ISO hook_exit_code=$HOOK_EXIT elapsed_ms=$ELAPSED_MS elapsed_s=$ELAPSED_SEC" >&2
printf '%s\n' "$HOOK_STDOUT"

if [[ "$HOOK_EXIT" -ne 0 ]]; then
  echo "error: agentgate hook exited with status $HOOK_EXIT" >&2
  exit "$HOOK_EXIT"
fi

SCENARIO="$SCENARIO" HOOK_STDOUT="$HOOK_STDOUT" node -e '
  const scenario = process.env.SCENARIO;
  const out = JSON.parse(process.env.HOOK_STDOUT);
  const h = out && out.hookSpecificOutput;
  if (!h || h.hookEventName !== "PreToolUse" || typeof h.permissionDecision !== "string" || typeof h.permissionDecisionReason !== "string") {
    throw new Error("Unexpected hook JSON shape");
  }
  const expected = {
    approve: { decision: "allow", prefix: "AgentGate [approval.approved]: " },
    deny: { decision: "deny", prefix: "AgentGate [approval.denied]: " },
    timeout: { decision: "deny", prefix: "AgentGate [approval.expired]: " },
  }[scenario];
  if (!expected) {
    throw new Error("Unknown scenario: " + scenario);
  }
  if (h.permissionDecision !== expected.decision) {
    console.error(`[e2e-1] FAIL (${scenario}): expected permissionDecision="${expected.decision}", got "${h.permissionDecision}" (${h.permissionDecisionReason})`);
    process.exit(2);
  }
  if (!h.permissionDecisionReason.startsWith(expected.prefix)) {
    console.error(`[e2e-1] FAIL (${scenario}): expected reason starting with "${expected.prefix}", got "${h.permissionDecisionReason}"`);
    process.exit(2);
  }
  console.error(`[e2e-1] PASS (${scenario}): decision=${h.permissionDecision} reason=${h.permissionDecisionReason}`);
'

DASHBOARD_BASE="${API_URL%/}"
echo "[e2e-1] verify live dashboard at: ${DASHBOARD_BASE}/dashboard" >&2

# Slack Setup

This document describes the Slack integration setup for AgentGate.

## Slack App Configuration

- **App name:** AgentGate
- **Bot scopes:** `chat:write`, `chat:write.public`
- **Slack channel:** `#agentgate1`
- **Socket Mode:** Off

## Interactivity

The Slack Interactivity Request URL is:

https://agentgate-killswitch.vercel.app/api/slack/actions

## Vercel Environment Variables

The following environment variables must be configured in Vercel:

- `SLACK_BOT_TOKEN`
- `SLACK_SIGNING_SECRET`
- `SLACK_CHANNEL_ID`

Secret values must never be committed to the repository.

## Testing the Slack Bot

The Slack bot can be tested using Slack's `chat.postMessage` API.

Make sure `SLACK_BOT_TOKEN` and `SLACK_CHANNEL_ID` are available as environment variables in your terminal.

Run:

    curl -X POST https://slack.com/api/chat.postMessage \
      -H "Authorization: Bearer $SLACK_BOT_TOKEN" \
      -H "Content-type: application/json; charset=utf-8" \
      --data "{\"channel\":\"$SLACK_CHANNEL_ID\",\"text\":\"AgentGate Slack integration test successful.\"}"

A successful response contains `"ok": true`, and the test message appears in `#agentgate1`.

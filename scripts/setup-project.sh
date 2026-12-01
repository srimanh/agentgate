#!/usr/bin/env bash
# Creates the "AgentGate – Sprint" project board with Day 1 issues In Progress.
# One-time: gh auth refresh -s project,read:project
set -euo pipefail
OWNER=srimanh; REPO=srimanh/agentgate
NUM=$(gh project create --owner $OWNER --title "AgentGate – Sprint (1–4 Dec)" --format json --jq .number)
gh project link $NUM --owner $OWNER --repo $REPO
PID=$(gh project view $NUM --owner $OWNER --format json --jq .id)
FIELD=$(gh project field-list $NUM --owner $OWNER --format json --jq '.fields[]|select(.name=="Status")')
FID=$(jq -r .id <<<"$FIELD"); INPROG=$(jq -r '.options[]|select(.name=="In Progress").id' <<<"$FIELD"); TODO=$(jq -r '.options[]|select(.name=="Todo").id' <<<"$FIELD")
for n in $(gh issue list -R $REPO --limit 100 --json number --jq '.[].number'); do
  IID=$(gh project item-add $NUM --owner $OWNER --url https://github.com/$REPO/issues/$n --format json --jq .id)
  MS=$(gh issue view $n -R $REPO --json milestone --jq .milestone.title)
  OPT=$TODO; [[ "$MS" == Day\ 1* ]] && OPT=$INPROG
  gh project item-edit --project-id $PID --id $IID --field-id $FID --single-select-option-id $OPT >/dev/null
  echo "#$n -> $([[ $OPT == $INPROG ]] && echo 'In Progress' || echo Todo)"
done
echo "https://github.com/users/$OWNER/projects/$NUM"

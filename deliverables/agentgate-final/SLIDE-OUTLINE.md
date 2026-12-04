# AgentGate — final pitch

## 1. AGENTGATE

Move fast.
Keep humans in control.

A policy guard for supported AI coding-agent actions.

**Presenter note:** AgentGate: human control at the point of risk. Today we show a single-project pilot, not a claim of universal agent safety.

## 2. THE MOMENT OF RISK

One instruction.
An expensive interpretation.

Imagine: “Clean up the test data.”
The agent proposes a destructive database command.
Who checks before it runs?

**Presenter note:** This is an illustrative scenario, not a claim about a specific company incident. The issue is the gap between a developer’s intent and a tool action.

## 3. WHY TEAMS CARE

Speed is valuable.
Unreviewed risk is not.

Developers need fewer interruptions for routine work.
Reviewers need context when an action is risky.
Teams need a record of what was requested and decided.

**Presenter note:** We focus on workflow control rather than fabricated savings or market statistics.

## 4. THE CONTROL GAP

Permission alone
is not a policy.

Broad tool access cannot express every operational rule.
Manual review of every action slows useful work.
The decision belongs close to the proposed action.

**Presenter note:** This is not a claim that other products have no controls. Our design puts configurable policy at a supported hook boundary.

## 5. OUR APPROACH

Evaluate first.
Then allow, ask, or block.

1 Receive a supported tool-action payload.
2 Evaluate local policy rules.
3 Return a decision; request review when configured.

**Presenter note:** AgentGate is a policy guard with an approval workflow. Enforcement depends on correct host integration; unsupported paths are outside this pilot.

## 6. THREE CLEAR OUTCOMES

Routine work flows.
Risk gets attention.

ALLOW · Continue under policy
ASK · Request explicit human review
BLOCK · Reject a forbidden action

**Presenter note:** Explain the three verdicts. Do not describe an approval as overriding a hard policy block.

## 7. SYSTEM DESIGN

Local policy.
Scoped server workflow.

Supported agent hook → CLI policy evaluation
Approval client → authenticated API → Supabase
Configured Slack review → atomic decision → CLI response

**Presenter note:** Dashboard uses signed sessions; server credentials remain server-side. Global single-project configuration is not tenant isolation. Slack action signatures are verified.

## 8. SAFE DEMONSTRATION

Test dangerous text.
Never execute it.

npx --no-install agentgate test --sql "DROP TABLE users"

Policy-only test: no SQL execution or database connection.
Show the actual configured verdict.

**Presenter note:** Use an installed local package in a disposable demo directory. This policy test does not prove real-host interception. Never paste destructive SQL into a database console.

## 9. HUMAN REVIEW

A decision with context,
not a blind approval.

Configured Slack channel receives an approval request.
Reviewer approves or denies a pending request.
Expired requests cannot authorize the action.

**Presenter note:** Show live Slack only after a successful staging rehearsal. Otherwise show this workflow diagram. Source defaults are900 seconds; published0.1.0 needs explicit local and server settings.

## 10. REVIEW SURFACE

Make decisions
understandable.

Signed dashboard access
Recorded events and approval decisions
Policy verdict distinct from final human decision

**Presenter note:** Use synthetic records only. New hosted database and privacy checks are still pending; do not claim hosted isolation is verified.

## 11. GUIDED PILOT SETUP

From install
to a safe first test.

Workspace draft → repository details → private Slack guidance
Developer install → safe test → review
Manual configuration, with honest readiness labels

**Presenter note:** The six-step setup is a guide. It does not create real organizations, install GitHub Apps, perform Slack OAuth, or persist memberships. Status API reports configuration, not verified connectivity.

## 12. ENGINEERING EVIDENCE

Built. Tested.
Ready for staging validation.

Public npm package: agentgate-guard@0.1.0
Combined candidate: 1,955 tests passed locally
Latest head b436a92: required CI + Vercel previews passed

**Presenter note:** Final Node22 combined run:1586 package plus369 dashboard tests. Production dependency audit:zero vulnerabilities. Hosted privacy, live enforcement, and production release are separate uncompleted gates. Do not infer production readiness from CI.

## 13. WHERE IT FITS

A practical pilot
for developer teams.

Review policy-marked database changes.
Gate supported high-risk tool requests.
Keep synthetic approval evidence for team review.

**Presenter note:** These are intended pilot uses, not audited customer deployments or a compliance guarantee. Describe supported configurations, not universal command interception.

## 14. FUTURE IMPROVEMENTS

From a focused pilot
to a team platform.

Individual sign-in and organization memberships
Verified GitHub / Slack OAuth connections
Tenant-scoped credentials, invitations, and CLI pairing
Broader host coverage and operational observability

**Presenter note:** All listed items are future improvements, not completed features. Multi-tenant isolation needs backend authorization and testing, not just setup UI.

## 15. OUR ASK

Let agents do the work.
Keep risky decisions human.

Try the synthetic pilot.
Help validate policies and reviewer experience.
Build a safer agent workflow with us.

github.com/srimanh/agentgate

**Presenter note:** Close with a request for pilot feedback. Deployment link must be confirmed separately before submission. No guarantee of hackathon outcome or complete prevention of failures.

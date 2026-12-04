#!/usr/bin/env python3
"""Rebuild the 15-slide AgentGate pitch. Requires existing python-pptx + Pillow.
Run from any directory: python3 deliverables/agentgate-final/build_pitch.py
No downloads, network, or server. Source screenshots remain untouched.
"""
from pathlib import Path
from PIL import Image
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN

OUT=Path(__file__).resolve().parent
ROOT=OUT.parent.parent
ASSETS=OUT/'assets'; ASSETS.mkdir(exist_ok=True)
BG='111311'; CREAM='F3F0E6'; GREEN='C4F45B'; RED='FF705C'; AMBER='FFCA58'; MUTED='A7ADA4'
prs=Presentation(); prs.slide_width=Inches(16); prs.slide_height=Inches(9)
slides=[]
def rect(s,x,y,w,h,c,shape=MSO_SHAPE.RECTANGLE):
    p=s.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h)); p.fill.solid();p.fill.fore_color.rgb=RGBColor.from_string(c);p.line.fill.background();return p

def text(s,t,x,y,w,h,size=24,c=CREAM,bold=False,font='Aptos'):
    box=s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h));tf=box.text_frame;tf.word_wrap=True
    tf.margin_left=tf.margin_right=0;tf.margin_top=tf.margin_bottom=0
    for i,line in enumerate(t.split('\n')):
        p=tf.paragraphs[0] if i==0 else tf.add_paragraph();p.text=line;p.font.name=font;p.font.size=Pt(size);p.font.bold=bold;p.font.color.rgb=RGBColor.from_string(c)
    return box

def base(k,title,seconds,note,light=False):
    s=prs.slides.add_slide(prs.slide_layouts[6]);s.background.fill.solid();s.background.fill.fore_color.rgb=RGBColor.from_string(CREAM if light else BG)
    ink=BG if light else CREAM
    for i,col in enumerate([GREEN,AMBER,RED]):rect(s,.65+i*.18,.45,.1,.28,col)
    text(s,'AGENTGATE  /  '+k.upper(),1.3,.42,12,.4,12,ink,True)
    text(s,f'{len(slides)+1:02d}  /  15',14.2,.42,1.2,.4,12,ink)
    text(s,title,.65,1.03,14.7,1.5,42,ink,True)
    rect(s,.65,8.55,14.7,.015,'D4D1C6' if light else '353B32')
    text(s,'AI speed. Human control.',.65,8.65,10,.25,10,ink)
    slides.append((k,title,seconds,note));s.notes_slide.notes_text_frame.text=f'SUGGESTED TIME: {seconds} seconds.\n{note}'
    return s

def crop(name,source,box):
    im=Image.open(ROOT/'docs/product/screenshots'/source);im.crop(box).save(ASSETS/name)

def shot(s,name,x,y,w,caption):
    im=Image.open(ASSETS/name);h=w*im.height/im.width
    rect(s,x,y,w,.32,'292F28')
    for i,col in enumerate([RED,AMBER,GREEN]):rect(s,x+.14+i*.17,y+.1,.08,.08,col,MSO_SHAPE.OVAL)
    text(s,'agentgate / historical product capture',x+.8,y+.065,w-.9,.22,10,MUTED)
    s.shapes.add_picture(str(ASSETS/name),Inches(x),Inches(y+.32),width=Inches(w))
    text(s,caption,x,y+h+.42,w,.6,11,MUTED)

# Inspected sources: synthetic demo event, public marketing, playground, empty state.
# Hero crop excludes outdated metrics, unverified incident ticker and old install command.
crop('hero.png','v4-hero-1440.png',(100,120,1335,550))
crop('playground.png','playground-desktop.png',(105,210,1335,600))
crop('event.png','dashboard-event-detail.png',(225,95,1210,685))
crop('event-command.png','dashboard-event-detail.png',(230,240,1205,550))
crop('not-connected.png','dashboard-not-connected.png',(100,85,1335,490))

s=base('Safety gate for AI coding agents','AgentGate',35,'Open with the product promise: a safety gate between an AI coding agent and the commands it wants to run. The screenshots are genuine historical product captures, not proof of today’s hosted deployment. This pitch demonstrates the concept and implementation while keeping that distinction explicit.')
text(s,'Let agents move fast.\nKeep humans in control.',.7,2.55,6.1,2.1,36,CREAM,True)
text(s,'ALLOW   /   ASK   /   BLOCK',.7,5.4,6,.6,22,GREEN,True)
shot(s,'hero.png',7.2,2.65,8.05,'Historical product UI · marketing scenario, not a customer incident')

s=base('The moment of risk','“Clean up the test data.”',40,'Use a hypothetical story, not a customer anecdote. A developer gives a reasonable instruction. The agent chooses a destructive command. The gap is between what the person meant and what the tool will execute. Backups and reviews matter, but intervention before execution is the opportunity.',True)
text(s,'Good instruction.',.75,2.8,6,.7,31,BG,True)
text(s,'Dangerous interpretation.',7.75,2.8,7,.7,31,BG,True)
rect(s,.75,4,5.8,2.1,GREEN);text(s,'“Remove temporary records.”',1.05,4.45,5.2,1.2,29,BG)
text(s,'→',6.7,4.4,.8,1,42,BG)
rect(s,7.75,4,7.4,2.1,RED);text(s,'DROP TABLE users;',8.05,4.5,6.8,1,28,BG,True,'Aptos Mono')
text(s,'Hypothetical example · not an observed customer event',.75,7.2,14,.5,17,BG)

s=base('Three outcomes','Not every command needs a meeting.',45,'Explain traffic lights in everyday language. Allow routine work. Ask a person about context-dependent risk. Block forbidden actions. These are policy decisions, not a claim that the system understands every possible dangerous command. Coverage depends on configured rules and supported host hooks.')
for x,col,label,sub,ex in [( .75,GREEN,'ALLOW','Keep useful work moving.','Read-only query'),(5.85,AMBER,'ASK','Pause for human judgment.','Force-push request'),(10.95,RED,'BLOCK','Stop a forbidden action.','Destructive SQL')]:
    rect(s,x,2.85,4.3,4.65,col);text(s,label,x+.3,3.15,3.7,.8,35,BG,True);text(s,sub,x+.3,4.35,3.7,1.2,27,BG,True);text(s,ex,x+.3,6.4,3.7,.6,19,BG)

s=base('Where it sits','A checkpoint. Before execution.',45,'Read left to right. Supported agent hosts send a proposed tool action into the local hook. The policy engine checks it. The hook returns the host’s expected JSON decision. An ask can involve the approval API and Slack. AgentGate is not a universal operating-system sandbox; unsupported or bypassed host paths need separate controls.',True)
for x,num,label,desc,col in [(.8,'01','Agent','Proposes a command',GREEN),(5.8,'02','AgentGate','Checks local policy',AMBER),(10.8,'03','Tool','Runs permitted action',RED)]:
    rect(s,x,3.0,4.35,.1,col);text(s,num,x,3.4,4,.7,35,BG,True);text(s,label,x,4.35,4,1,31,BG,True);text(s,desc,x,5.4,4,1,23,BG)
text(s,'→',5.2,4.45,.6,.8,30,BG);text(s,'→',10.2,4.45,.6,.8,30,BG)
text(s,'Hook JSON = the decision the agent host receives.',.8,7.3,14,.6,23,BG)

s=base('Show the policy','Try the dangerous command. See why.',50,'Use this screenshot as the reliable offline demonstration. It is a historical playground capture, showing a shell command matched to a blocking rule and a safer suggestion. The browser playground is not proof that a host hook is installed or that Slack and the hosted API are connected. Explain the reason, not just the red label.')
shot(s,'playground.png',.8,2.85,11.1,'Historical playground UI · not live hosted evidence')
rect(s,12.2,2.85,3,4.7,RED)
text(s,'STOP',12.45,3.15,2.5,.8,38,BG,True)
text(s,'Home-folder\ndeletion.',12.45,4.45,2.5,1.3,25,BG,True)
text(s,'Rule explains\nthe risk.',12.45,6.35,2.5,.9,21,BG)
text(s,'Know why it stopped. Choose a safer path.',.8,7.65,14.4,.65,29,CREAM,True)

s=base('The human checkpoint','Risky does not always mean forbidden.',45,'Continue with force-push as a second example. Rewriting shared history may be intentional, so the policy asks rather than blindly allowing or permanently blocking it. The approval path gives a person the command, context and rule. Do not describe this historical sample event as a live approval during the presentation.')
shot(s,'event-command.png',.8,2.85,9.8,'Historical sample event · synthetic demo context')
text(s,'Rewrites shared\nhistory → ASK\na person',11.1,3.1,4.1,2.5,29,AMBER,True)
text(s,'Review command,\ntarget and rule\nbefore consent.',11.1,6.05,4.1,1.7,23)

s=base('Approval is a state machine','One request. One final decision.',50,'An ask creates a pending approval. The local wait uses the earlier local or server deadline, so the server cannot extend the client’s allowed wait. The database decision checks pending state and expiry atomically, preventing late or duplicate decisions from winning. API failure behavior must follow configured fallback; do not call every outage fail-closed.',True)
rect(s,.8,3.15,4.4,2.4,AMBER);text(s,'PENDING',1.1,3.6,3.8,.7,32,BG,True);text(s,'Waiting for a person',1.1,4.6,3.8,.6,21,BG)
for y,col,t in [(2.8,GREEN,'APPROVED'),(4.25,RED,'DENIED'),(5.7,'D6D5CD','EXPIRED')]:
    text(s,'→',5.7,y+.2,.6,.6,28,BG);rect(s,6.7,y,4.6,1.1,col);text(s,t,7,y+.22,4,.7,27,BG,True)
text(s,'Earlier deadline wins.\nLate clicks cannot revive it.',12,3.5,3.1,2.4,25,BG,True)
text(s,'Atomic = the database accepts only one valid final decision.',.8,7.5,14,.6,22,BG)

s=base('Visible accountability','The decision leaves a trail.',40,'Show the full historical event detail. It connects the command, target, rule and sample approval timeline so a reviewer can understand what happened. The all-zero-style event ID and demo context are sample data. This screenshot is not a claim of production adoption, customer analytics or current deployment connectivity.')
shot(s,'event.png',.8,2.6,8.0,'Historical demo record · not private customer data')
text(s,'No more\n“what happened?”',9.55,2.85,5.65,1.7,34,GREEN,True)
for y,n,label in [(5.0,'01','The command'),(5.9,'02','The matched rule'),(6.8,'03','The human decision')]:
    text(s,n,9.55,y,.7,.5,20,AMBER,True)
    text(s,label,10.4,y,4.9,.6,25,CREAM,True)

s=base('Behind the product','Local speed. Connected judgment.',50,'Explain the architecture without reading every technology. The TypeScript CLI and YAML policy evaluate locally. Only the ask path needs the Node approval API and Slack. Supabase Postgres stores approval state and events. The Next dashboard reads on the server behind signed sessions. Service-role credentials are not sent to the browser. Public playground and authenticated dashboard are different surfaces.',True)
for x,y,w,h,col,title,body in [(.8,2.9,4.2,2.2,GREEN,'LOCAL','CLI + YAML policy'),(6,2.9,4.4,2.2,AMBER,'APPROVAL API','Pending → final decision'),(11.4,2.9,3.8,2.2,RED,'SLACK','Human choice'),(6,6,4.4,1.5,'DDDACE','POSTGRES','Events + approvals'),(11.4,6,3.8,1.5,'DDDACE','DASHBOARD','Server-side reads')]:
    rect(s,x,y,w,h,col);text(s,title,x+.2,y+.2,w-.4,.5,23,BG,True)
    # Lower-card body stays inside fill, with room for two lines if needed.
    text(s,body,x+.2,y+.78,w-.4,.62 if h < 2 else .9,18 if h < 2 else 19,BG)
text(s,'ask →',5.1,3.65,.9,.6,16,BG);text(s,'↔',10.6,3.65,.7,.7,24,BG);text(s,'↓',7.8,5.25,.7,.7,24,BG);text(s,'→',10.6,6.4,.7,.7,24,BG)

s=base('Engineering beneath the demo','The hard part is the edge cases.',50,'Focus on implementation work rather than buzzwords: deterministic policy matching and host response contracts; deadline-aware approval polling; atomic finalization; Slack signatures over the raw request body with timestamp checks; signed dashboard sessions and server-side reads. These boundaries are why a small product requires substantial engineering. They are not a blanket security guarantee.')
for y,n,head,body,col in [(2.7,'01','Host contracts','Local rules → expected hook JSON',GREEN),(4.05,'02','Time + concurrency','Earlier deadline; pending + expiry checked atomically',AMBER),(5.4,'03','Trust boundaries','Signed Slack raw body + timestamp; signed sessions',RED)]:
    text(s,n,.8,y,1,.7,34,col,True);text(s,head,2,y,4.9,.7,27,CREAM,True);text(s,body,7.1,y+.07,7.9,.9,23)
text(s,'Server-side dashboard reads. No service-role key in the browser.',2,7.35,13,.7,22,GREEN)

s=base('Real stack','Built with tools we can explain.',40,'Versions are verified against repository manifests: Next 16, React 19 and Tailwind 3; Vitest 2 in the dashboard manifest. CI runs Node 22, while the root engine permits Node 20 and later. The CLI is TypeScript and Node with YAML policy. Supabase supplies Postgres, Slack supplies the approval interface, and Vercel and GitHub Actions cover hosting and CI.',True)
for x,y,head,body,col in [(.8,2.85,'ENGINE','TypeScript · Node 22 CI\nCLI · YAML policy',GREEN),(8.1,2.85,'INTERFACE','Next.js 16 · React 19\nTailwind CSS 3',AMBER),(.8,5.3,'STATE + APPROVAL','Supabase Postgres\nSlack signing',RED),(8.1,5.3,'DELIVERY + TEST','Vercel · GitHub Actions\nVitest',GREEN)]:
    rect(s,x,y,.1,1.8,col);text(s,head,x+.35,y,6.4,.5,18,BG,True);text(s,body,x+.35,y+.65,6.4,1.3,27,BG)

s=base('Evidence, not promises','Tested code. Honest deployment status.',45,'These are supplied verified repository checks for tree b436a92, not numbers from the old screenshot: 1,955 tests, zero production dependency audit findings, and a passing build. They are a snapshot, not a security certification. Supabase staging isolation is confirmed. Hosted privacy, event clearance and the deployment source update are not yet verified; production remains unchanged.')
text(s,'1,955',.8,2.65,7,1.65,92,GREEN,True);text(s,'tests in verified code snapshot',.95,4.5,6.7,.9,26)
text(s,'0',8.7,2.65,5,1.65,92,AMBER,True);text(s,'production audit findings',8.8,4.5,6,.9,26)
rect(s,.8,6.15,14.4,1.55,'272D25');text(s,'BUILD PASSED  /  b436a92',1.1,6.4,6.5,.6,24,GREEN,True);text(s,'Staging isolated. Hosted verification pending.',8,6.4,6.8,.85,21)

s=base('The people behind AgentGate','Three people. One safety gate.',40,'Confirmed contributors: Sriman, Abhinivesh and Deva. Sriman led major development, integration and release coordination. Abhinivesh handled staging setup and deployment. Deva’s historical contribution is not confirmed, so no specific work is attributed. Backstage only: Abhinivesh presents slides 1–7 and 15; Deva presents slides 8–14. Sriman is credited technical lead and is not presenting or participating in the recording. Speaking assignments do not imply historical ownership.',True)
# Equal visual weight for all contributors; only confirmed work is attributed.
for x,initial,name,role,col in [(.8,'S','Sriman','Lead development\nIntegration + release',GREEN),(5.9,'A','Abhinivesh','Staging setup\nDeployment',AMBER),(11,'D','Deva','',RED)]:
    rect(s,x,2.95,4.2,4.65,'E8E5DB')
    rect(s,x+.3,3.3,1.2,1.2,col,MSO_SHAPE.OVAL)
    text(s,initial,x+.3,3.43,1.2,.8,34,BG,True).text_frame.paragraphs[0].alignment=PP_ALIGN.CENTER
    text(s,name,x+.3,4.95,3.65,.75,28,BG,True)
    rect(s,x+.3,5.9,.65,.055,col)
    text(s,role,x+.3,6.25,3.6,1.1,21,BG)

s=base('Current boundary → next milestone','Earn trust before expanding scope.',40,'Keep the scope honest. Historical screenshots demonstrate the interface. Current API status is not connected; isolated staging exists, but hosted privacy and clean event verification remain pending. The original published package is agentgate-guard 0.1.0 with executable agentgate, and its original 120-second behavior differs from explicit current 900-second client/server/init configuration. Org identity, OAuth, invites and tenancy are future work, not shipped features.')
shot(s,'not-connected.png',.8,2.85,8.2,'Historical empty state · not proof of latest deployment or privacy')
text(s,'NOW',9.7,2.9,5,.5,18,AMBER,True);text(s,'Verify hosted privacy\nand clean demo events.',9.7,3.55,5.3,1.5,28)
text(s,'NEXT',9.7,5.55,5,.5,18,GREEN,True);text(s,'Org identity, OAuth,\ninvites + tenancy.',9.7,6.2,5.3,1.5,28)

s=base('The takeaway','AI can propose.\nYour policy should decide.',35,'Close with the value: keep routine work fast, pause when judgment matters, stop forbidden operations. Ask judges to evaluate the clear policy decision, human checkpoint and visible event trail rather than a claim of universal safety. Invite questions. The planned 650-second talk is 10 minutes 50 seconds, leaving over three minutes in a fifteen-minute slot.')
for i,(label,col) in enumerate([('ALLOW',GREEN),('ASK',AMBER),('BLOCK',RED)]):
    rect(s,.8+i*5,4.5,4.4,1.3,col);text(s,label,1.05+i*5,4.77,3.9,.8,33,BG,True)
text(s,'A safety gate for the moment before execution.',.8,6.7,14,.8,28)
text(s,'Questions?',.8,7.65,14,.6,22,GREEN)

assert len(prs.slides)==15
for filename in ('AgentGate-Final-Pitch.pptx', 'AgentGate-JUDGES-V3.pptx'):
    prs.save(OUT/filename)
lines=['# AgentGate — final slide outline','','15 slides · 650 seconds / 10m 50s suggested narration · 15-minute slot leaves 4m 10s for transitions + Q&A.','', 'Screenshots: genuine historical repository captures, cropped with Pillow. No customer metrics or private records. Screenshot 8 is a synthetic demo event; other images are public product UI or empty state. Historical imagery is not proof of current hosted deployment/privacy.','', 'Backstage only — two presenters: Abhinivesh slides 1–7 + 15; Deva slides 8–14. Sriman is credited technical lead, not a speaker. Three confirmed contributors; speaking allocations do not assert historical contributions. Deva’s historical contribution remains unconfirmed and is not attributed on slides.','']
for i,(k,title,seconds,note) in enumerate(slides,1):lines += [f'## {i:02d}. {title.replace(chr(10), " ")} — {seconds}s',f'**Beat:** {k}.',note,'']
lines+=['## Rebuild + provenance','Run `python3 deliverables/agentgate-final/build_pitch.py`. Existing python-pptx and Pillow required; no install/network/server. Sources: `docs/product/screenshots/`. Assets are cropped, never reconstructed screenshots. Hero crop intentionally excludes stale statistics, incident ticker and obsolete install command.','', 'Verified stack: dashboard package manifest Next ^16.5.0, React ^19.0.0, Tailwind ^3.4.19, Vitest ^2.1.9; CI Node 22 (root engine >=20). Evidence snapshot 1,955 tests / zero production audit findings / build pass supplied in task brief for b436a92, not rerun by generator.','', 'Package caveat: published `agentgate-guard@0.1.0`, executable `agentgate`, original 120s timeout; current client/server/init must explicitly agree on 900s. API fallback can be ask: no universal fail-closed claim. Host coverage depends on installed supported hooks. Staging isolation confirmed; hosted privacy, event clearance and source update unverified; production unchanged.']
lines += ['', '## Validation / preview limitation', 'Structural validation: 15 slides, 15 speaker-note sections, five embedded screenshot placements, all shapes within slide bounds. Slides 5, 6 and 8 include large plain-language decision callouts; screenshot text remains supporting detail. Architecture lower-card body boxes stay within card fills; source-level line-fit estimates only, not rendered text-fit verification. Visual rendering still needs PowerPoint/Keynote review. LibreOffice PDF export attempted, but `/opt/homebrew/bin/soffice` points to missing `/Applications/LibreOffice.app/Contents/MacOS/soffice`; no PDF produced. No installs or servers used.']
(OUT/'SLIDE-OUTLINE.md').write_text('\n'.join(lines)+'\n')
print(f'Wrote {len(prs.slides)} slides; {sum(v[2] for v in slides)} seconds')

#!/usr/bin/env python3
"""V4 editorial pitch. Pillow preview is approximate, NOT native PowerPoint rendering."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
OUT=Path(__file__).resolve().parent; ROOT=OUT.parent.parent; A=OUT/'assets/v4'; A.mkdir(exist_ok=True)
P=Presentation(); P.slide_width=Inches(16);P.slide_height=Inches(9)
CREAM='F3F0E6'; BLACK='171B18'; GREEN='C6EF65'; RED='F77864'; YELLOW='F6CC62'; GRAY='C9CCC2'
slides=[]; previews=[]; current=None
FONT='/System/Library/Fonts/Supplemental/'
def rect(x,y,w,h,c):
 s=current.shapes.add_shape(1, Inches(x), Inches(y), Inches(w), Inches(h));s.fill.solid();s.fill.fore_color.rgb=RGBColor.from_string(c);s.line.fill.background();draw.rectangle((int(x*100),int(y*100),int((x+w)*100),int((y+h)*100)),fill='#'+c)
def text(t,x,y,w,h,size=24,c=BLACK,bold=False,mono=False,serif=False):
 s=current.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h));tf=s.text_frame;tf.word_wrap=True;tf.margin_left=tf.margin_right=tf.margin_top=tf.margin_bottom=0
 name='Courier New' if mono else ('Georgia' if serif else 'Avenir Next')
 for i,l in enumerate(t.split('\n')):
  p=tf.paragraphs[0] if i==0 else tf.add_paragraph();p.text=l;p.font.name=name;p.font.size=Pt(size);p.font.bold=bold;p.font.color.rgb=RGBColor.from_string(c)
 fp=FONT+('Courier New.ttf' if mono else ('Georgia Bold.ttf' if bold and serif else 'Georgia.ttf' if serif else 'Arial Bold.ttf' if bold else 'Arial.ttf'))
 f=ImageFont.truetype(fp,int(size*100/72)); yy=int(y*100)
 for line in t.split('\n'):
  words=line.split(' ');row=''
  for word in words:
   trial=(row+' '+word).strip()
   if draw.textlength(trial,font=f)>w*100 and row:draw.text((x*100,yy),row,font=f,fill='#'+c);yy+=int(size*100/72*1.17);row=word
   else:row=trial
  draw.text((x*100,yy),row,font=f,fill='#'+c);yy+=int(size*100/72*1.17)
def base(tag,title,note,sec=35,dark=False):
 global current,im,draw
 current=P.slides.add_slide(P.slide_layouts[6]); bg=BLACK if dark else CREAM; ink=CREAM if dark else BLACK
 current.background.fill.solid();current.background.fill.fore_color.rgb=RGBColor.from_string(bg)
 im=Image.new('RGB',(1600,900),'#'+bg);draw=ImageDraw.Draw(im);previews.append(im)
 text('AGENTGATE   /   '+tag.upper(),.65,.4,13,.35,12,ink,True);text(f'{len(slides)+1:02d} / 20',14.1,.4,1.3,.35,12,ink)
 rect(.65,.95,.65,.06,RED);text(title,.65,1.25,14.7,1.35,40,ink,True,serif=True)
 rect(.65,8.48,14.7,.015,GRAY);text('AI SPEED. HUMAN CONTROL.',.65,8.62,9,.25,10,ink);text('STORY / V4',13.8,8.62,1.6,.25,10,ink)
 current.notes_slide.notes_text_frame.text=f'{sec} seconds. {note}';slides.append((tag,title,sec,note))
def footer(t):text(t,.7,8.05,14.6,.32,11)
def row(y,n,head,body,col=GREEN):
 rect(.7,y,.75,.65,col);text(n,.8,y+.08,.6,.4,20,bold=True);text(head,1.75,y,5.2,.65,26,bold=True);text(body,7,y,8,.95,22)
def photo(src,x,y,w,h,label):
 source=ROOT/'docs/product/screenshots'/src
 image=Image.open(source)
 if src=='playground-desktop.png':image=image.crop((105,205,1335,605))
 elif src=='dashboard-event-detail.png':image=image.crop((225,90,1210,690))
 image.thumbnail((int(w*100),int(h*100)))
 dest=A/('product-'+src);image.save(dest)
 iw=image.width/100;ih=image.height/100
 current.shapes.add_picture(str(dest), Inches(x), Inches(y),width=Inches(iw),height=Inches(ih));im.paste(image,(int(x*100),int(y*100)));text(label,x,y+ih+.12,w,.5,11)
def code(lines,x=.9,y=3,w=8.5,h=4.5):
 rect(x,y,w,h,BLACK);text('●  ●  ●     policy / agentgate.yml',x+.25,y+.15,w-.5,.4,13,GRAY,mono=True);text(lines,x+.3,y+.8,w-.6,h-.9,20,CREAM,mono=True)
base('The safety checkpoint','Your agent can act.\nYour policy should decide.','Open on the moment before execution. AgentGate is a policy checkpoint for supported AI-agent tool hooks, not an operating-system sandbox.',30,True)
text('AGENTGATE',.7,3.2,11,1.3,68,GREEN,True);text('A safety gate between intent\nand a tool command.',.8,5,9,1.5,30,CREAM)
for x,t,c in [(10.8,'ALLOW',GREEN),(11.3,'ASK',YELLOW),(11.8,'BLOCK',RED)]:rect(x,3.4+(x-10.8)*3,3.3,1.1,c);text(t,x+.25,3.58+(x-10.8)*3,2.7,.7,27,bold=True)
base('Reported incident','A code freeze did not stop the agent.','The Register reported on July 21, 2025 that Replit’s coding agent deleted a production database during a code freeze, according to SaaStr founder Jason Lemkin. Attribute the account; do not claim an independently audited root cause or that AgentGate would certainly prevent it.',35)
rect(.7,2.95,9.6,4.7,BLACK);text('THE REGISTER  /  21 JULY 2025',1,3.25,9,.5,17,YELLOW,True);text('Replit agent deleted a\nproduction database\nduring a code freeze.',1,4.15,8.8,2.4,34,CREAM,True,serif=True);text('Reported account attributed to SaaStr founder Jason Lemkin.',1,6.9,8.8,.5,17,GRAY)
text('THE QUESTION',11,3.25,4.3,.5,17,bold=True);text('Who checks\nthe action\nbefore it runs?',11,4.2,4.3,2.5,31,bold=True);footer('Reported incident / The Register / Simon Sharwood / 21 Jul 2025 · source URL in notes and outline')
base('Incident sequence','The gap sits between instruction and action.','Reported sequence, not forensic reconstruction. Code freeze, destructive database action, then recovery discussion and public apology. AgentGate targets the pre-execution decision point; no prevention guarantee.',35)
for x,n,h,b,c in [( .8,'01','Instruction','A human sets\na code freeze.',GREEN),(5.9,'02','Action','Agent changes\nproduction data.',RED),(11,'03','Aftermath','Rollback worked.\nTrust still damaged.',YELLOW)]:
 rect(x,3.1,4.2,.08,c);text(n,x,3.45,4,.8,44,bold=True);text(h,x,4.65,4,.8,28,bold=True);text(b,x,5.75,4.2,1.5,24)
footer('Source: The Register, 21 July 2025 · timeline summarizes reported events; not a technical root-cause finding.')
base('Human cost','Three people inherit one risky command.','Explain developer uncertainty, reviewer interruption and owner accountability. These are product motivations, not measured customer outcomes.',30)
row(3,'01','Developer','“Was this the command I meant?”',GREEN);row(4.5,'02','Reviewer','“What exactly am I approving?”',YELLOW);row(6,'03','Project owner','“Can we reconstruct the decision?”',RED)
base('Permissions ≠ policy','Access answers “can.” Policy answers “should.”','A tool permission grants capability. AgentGate evaluates an individual proposed action against configured policy and returns a decision. Neither replaces database permissions, backups or isolation.',30)
rect(.8,3,6.6,3.6,BLACK);text('PERMISSION',1.1,3.3,6,.6,20,GREEN,True);text('This agent can\nuse the database.',1.1,4.25,6,1.8,32,CREAM,bold=True)
rect(7.8,3,7.3,3.6,YELLOW);text('POLICY',8.1,3.3,6.5,.6,20,bold=True);text('This command must\nnot drop a table.',8.1,4.25,6.5,1.8,32,bold=True);text('Keep permissions. Add a decision before execution.',.8,7.15,14,.7,27,bold=True)
base('Our checkpoint','One useful pause. Before the tool runs.','Trace a supported host hook into local policy evaluation and back to the host decision. Ask requests can enter the approval service. Unsupported or bypassed paths are outside this checkpoint.',35)
for x,t,b,c in [(.8,'AGENT','Proposes action',GRAY),(5.8,'AGENTGATE','Evaluates policy',YELLOW),(10.8,'TOOL','Runs permitted action',GREEN)]:
 rect(x,3.35,4.3,2.25,c);text(t,x+.25,3.7,3.8,.6,25,bold=True);text(b,x+.25,4.7,3.8,.7,21)
text('→',5.15,4,.6,.6,25);text('→',10.15,4,.6,.6,25);text('Hook response returns the host’s expected JSON contract.',.8,6.5,14,.8,26,bold=True)
base('Three outcomes','Routine work moves. Risk gets a decision.','Allow when no matching rule requires intervention. Ask when human context matters. Block forbidden patterns. Decisions depend on configured coverage, not omniscient intent detection.',35)
for y,label,example,desc,c in [(3,'ALLOW','SELECT * FROM users','Routine read → continue',GREEN),(4.55,'ASK','git push --force','Shared-history risk → review',YELLOW),(6.1,'BLOCK','DROP TABLE users','Destructive SQL → stop',RED)]:
 rect(.8,y,3,1.15,c);text(label,1.05,y+.2,2.5,.7,29,bold=True);text(example,4.2,y+.08,6,.8,25,mono=True);text(desc,10.5,y+.12,4.5,.9,20)
base('Policy as code','A small file makes the boundary explicit.','Illustrative configuration using the current Policy schema. Current approval setting is explicitly 900 seconds, unlike the original 0.1.0 120-second behavior. This is not a deployment screenshot.',40)
code('version: 1\nproject: agentgate-demo\nproduction_targets: [prod-db]\napproval:\n  timeout_seconds: 900\nrules:\n  sql:\n    block_drop: true',h=4.7)
text('ILLUSTRATIVE CONFIG',10,3.15,5,.5,16,bold=True);text('Name the target.\nSet the deadline.\nState the rule.',10,4.15,5,2.4,29,bold=True);footer('Schema: packages/agentgate/src/types.ts · excerpt, not complete configuration · explicit current setting, not published 0.1.0 default')
base('Rule coverage','Concrete checks. Not a promise to catch everything.','Explain configured SQL checks, shell blocking, secret-related file and domain rules, and repeat budget. Examples illustrate coverage, not a claim every obfuscation or host path is blocked.',40)
row(2.95,'SQL','Destructive statements','DROP / TRUNCATE; unbounded DELETE\nand UPDATE checks',RED);row(4.25,'SH','Command patterns','Configured shell block patterns\nplus supported rule packs',YELLOW);row(5.55,'KEY','Sensitive paths','Sensitive files and allowed domains\nexpress explicit boundaries',GREEN);row(6.85,'N','Repeat budget','Repeated action budget limits\nconfigured loops',GRAY)
base('Real product / playground','See the command. Understand the stop.','Genuine historical repository playground capture. Offline UI evidence, not proof of live host installation or current Slack connectivity. The oversized annotation communicates the meaning without requiring screenshot microtext.',35)
photo('playground-desktop.png',.8,3,10.8,4.65,'Genuine historical product capture · supporting UI detail')
rect(12,3,3.2,3.8,RED);text('BLOCK',12.25,3.3,2.7,.8,30,bold=True);text('Risky command.\nMatched rule.\nSafer next step.',12.25,4.5,2.65,1.8,22,bold=True)
base('Human approval','A request has a lifetime. Not endless consent.','Pending approvals can become approved, denied or expired. The earlier client or server deadline wins. Atomic finalization rejects late and duplicate decisions. API fallback behavior remains configuration-dependent.',40)
rect(.8,3.15,4.3,2.4,YELLOW);text('PENDING',1.1,3.55,3.7,.7,32,bold=True);text('Command + context + rule',1.1,4.6,3.7,.6,20)
for y,t,c in [(2.9,'APPROVED',GREEN),(4.35,'DENIED',RED),(5.8,'EXPIRED',GRAY)]:text('→',5.7,y+.2,.7,.7,27);rect(6.7,y,4.5,1.1,c);text(t,7,y+.2,4,.65,28,bold=True)
text('One final\ndecision.\nNo revival.',12,3.7,3.2,2.7,29,bold=True);footer('Slack is an approval interface when configured; current staging Slack is unconfigured and receiver disabled.')
base('Visible accountability','The event tells the whole decision story.','Genuine historical synthetic demo record. Explain the command, matched rule and approval trail. This is not a private customer record or proof of production adoption.',35)
photo('dashboard-event-detail.png',.8,2.95,9.8,4.9,'Historical dashboard / synthetic demo event, not customer data')
for y,n,t in [(3.2,'01','What was proposed'),(4.6,'02','Why it matched'),(6,'03','How it was decided')]:text(n,11,y,1,.7,26,bold=True);text(t,12,y,3.2,1,23,bold=True)
base('Architecture','Local decision. Connected human judgment.','TypeScript CLI evaluates YAML locally. Ask can call the approval API and Slack. Postgres stores approval and event state. Dashboard reads server-side behind signed sessions. Avoid implying all actions need cloud round trips.',40)
for x,y,w,h,t,b,c in [(.8,3,4.3,2.1,'LOCAL HOOK','CLI + YAML policy',GREEN),(6,3,4.3,2.1,'APPROVAL API','Pending → decision',YELLOW),(11.2,3,4,2.1,'SLACK','Human response',RED),(6,6.1,4.3,1.6,'POSTGRES','Events + approvals',GRAY),(11.2,6.1,4,1.6,'DASHBOARD','Server-side reads',GRAY)]:
 rect(x,y,w,h,c);text(t,x+.2,y+.2,w-.4,.55,23,bold=True);text(b,x+.2,y+.85,w-.4,.65,19)
text('ask →',5.15,3.8,.85,.5,14);text('↔',10.5,3.8,.6,.6,22);text('↓',7.7,5.3,.6,.6,25);text('→',10.5,6.5,.6,.6,22)
base('Trust boundaries','Security lives at the edges.','Slack signatures cover the raw request body with timestamp checks. Dashboard sessions are signed and reads remain server-side. Service-role credentials are not sent to the browser. This is boundary design, not security certification.',35,True)
for y,n,h,b,c in [(3,'01','Slack → API','Raw-body signature + timestamp check',RED),(4.5,'02','Browser → dashboard','Signed session; server-side data reads',YELLOW),(6,'03','Hook → host','Expected host contract; supported paths only',GREEN)]:rect(.8,y,.7,.65,c);text(n,.9,y+.08,.5,.4,19,bold=True);text(h,1.8,y,5,.8,25,CREAM,True);text(b,7,y,8,.9,23,CREAM)
base('Edge-case engineering','Time and concurrency change correctness.','The client uses the earlier local or server deadline. Atomic pending and expiry checks ensure only a valid first decision finalizes. Explicit 900-second configuration must align client, server and init; host hook timeout includes margin. No universal fail-closed claim.',40)
code('deadline = min(local, server)\n\nfinalize only if:\n  state == pending\n  now < expires_at\n\nlate / duplicate → reject',w=8.7,h=4.5)
text('WHY IT MATTERS',10.3,3.2,4.5,.5,17,bold=True);text('A late click cannot\nrevive a request.\nTwo clicks cannot\nboth win.',10.3,4.2,4.7,2.8,27,bold=True);footer('Illustrative algorithm, not literal source · current explicit 900s configuration differs from original published 120s behavior')
base('Real stack','Each layer has a job.','Verified manifest stack: TypeScript CLI, Next 16, React 19, Tailwind 3, Supabase Postgres, Slack, Vercel, GitHub Actions and Vitest. Node 22 is the verification runtime; root engines allow Node 20 and later.',30)
for y,n,h,b,c in [(3,'01','Decision engine','TypeScript · Node · YAML',GREEN),(4.2,'02','Product interface','Next.js 16 · React 19 · Tailwind 3',YELLOW),(5.4,'03','State + approvals','Supabase Postgres · Slack',RED),(6.6,'04','Delivery + checks','Vercel · GitHub Actions · Vitest',GRAY)]:row(y,n,h,b,c)
base('Engineering evidence','Proof in the repository. Scope in the footnote.','Supplied verified engineering snapshot: 1,955 tests on Node 22, zero production dependency audit findings and passing build. Not rerun by this generator, not a security certification. Staging bypass login and signed status return 200 with no-store; Slack remains off, host privacy unverified and production unchanged.',35)
text('1,955',.8,3,8,1.5,86,bold=True);text('tests / Node 22 verification',1,4.65,7,.6,25)
text('0',9.5,3,5,1.5,86,bold=True);text('production audit findings',9.6,4.65,5.5,.8,24)
rect(.8,6.1,14.4,1.2,GREEN);text('BUILD PASS',1.1,6.4,5,.65,29,bold=True);text('Staging login + signed status: 200',6.2,6.4,8.4,.65,25,bold=True);footer('Supplied verification snapshot · audit ≠ certification · staging Slack off; host privacy unverified; production unchanged')
base('Team','Three contributors. One shared checkpoint.','Credit confirmed work only. Sriman led development, integration and release coordination, and is not speaking. Abhinivesh handled staging setup and deployment. Deva is credited without an invented historical role. Presenter assignments stay in scripts, not on public slides.',25)
for y,name,detail,c in [(3,'Sriman','Lead development · integration + release',GREEN),(4.6,'Abhinivesh','Staging setup · deployment',YELLOW),(6.2,'Deva','',RED)]:
 rect(.8,y,.14,1,c);text(name,1.25,y,5,.8,34,bold=True);text(detail,7,y+.12,8,1,25)
base('Next chapter','Make shared trust a product capability.','Organization OAuth, membership, tenant keys, invites and pairing are future work, not shipped. Next milestone is to verify hosted privacy and finish a clean end-to-end connected demonstration before expanding organizational scope.',30)
for x,n,h,b,c in [(.8,'NOW','Verify the boundary','Hosted privacy\nClean end-to-end demo',GREEN),(5.9,'NEXT','Connect the team','Org OAuth + membership\nTenant keys + invites',YELLOW),(11,'THEN','Reduce setup friction','Pairing + onboarding\nClearer shared ownership',RED)]:
 rect(x,3.15,4.2,.08,c);text(n,x,3.6,4,.6,20,bold=True);text(h,x,4.5,4.2,1.4,29,bold=True);text(b,x,6,4.2,1.5,23)
footer('Roadmap, not current functionality · no claim of completed org identity, tenancy, invites or pairing')
base('Close','AI can propose.\nYour policy should decide.','Close with three concrete behaviors: allow routine work, ask when context matters and block forbidden actions. Invite questions on the policy file, approval lifetime and event trail. Avoid universal prevention claims.',25,True)
for x,t,c in [(.8,'ALLOW',GREEN),(5.8,'ASK',YELLOW),(10.8,'BLOCK',RED)]:rect(x,3.9,4.3,1.3,c);text(t,x+.3,4.15,3.7,.8,34,bold=True)
text('Keep useful work fast.\nPut humans at the consequential moment.',.8,6,14,1.5,31,CREAM);text('QUESTIONS / POLICY • APPROVAL • EVENT TRAIL',.8,7.65,14,.4,15,GREEN,True)
# Optional researcher-supplied real article capture: preserve provenance caption.
import json
manifest=A/'article-manifest.json'
if manifest.exists() or (A/'register-replit-header-crop.png').exists():
 m=json.loads(manifest.read_text()) if manifest.exists() else {'path': str(A/'register-replit-header-crop.png'), 'caption':'The Register / Simon Sharwood / 21 Jul 2025'}
 src=Path(m['path']); s=P.slides[1]
 if src.exists():
  # Replace redrawn left evidence region; right editorial question remains.
  for shape in list(s.shapes):
   if shape.top>=Inches(2.9) and shape.top<Inches(7.8) and shape.left<Inches(10.5):s.shapes._spTree.remove(shape._element)
  image=Image.open(src);image.thumbnail((920,420));dest=A/'product-article-capture.png';image.save(dest)
  s.shapes.add_picture(str(dest),Inches(.8),Inches(3.05),width=Inches(image.width/100),height=Inches(image.height/100))
  tf=s.shapes.add_textbox(Inches(.8),Inches(7.45),Inches(9.5), Inches(.5)).text_frame;tf.text='Real current-page capture · '+m.get('caption','The Register, 21 July 2025');tf.paragraphs[0].font.size=Pt(12)
  blurb=s.shapes.add_textbox(Inches(.8),Inches(6.55),Inches(9.5),Inches(.8)).text_frame;blurb.text='Lemkin reported database deletion despite change restrictions. Rollback later worked.';blurb.paragraphs[0].font.size=Pt(21)
  s.notes_slide.notes_text_frame.text += '\nReal article capture embedded. Reported account; rollback later worked. Current webpage capture of historical article, not captured in 2025. Source: https://www.theregister.com/2025/07/21/replit_saastr_vibe_coding_incident/'
  ImageDraw.Draw(previews[1]).rectangle((70,295,1035,775),fill='#'+CREAM);previews[1].paste(image,(80,305));ImageDraw.Draw(previews[1]).text((80,745),'REAL ARTICLE CAPTURE / '+m.get('caption','The Register'),fill='#'+BLACK)
  pd=ImageDraw.Draw(previews[1]);pd.text((80,655),'Lemkin reported deletion despite change restrictions.\nRollback later worked.',font=ImageFont.truetype(FONT+'Arial.ttf',29),fill='#'+BLACK)
assert len(P.slides)==20
for s in P.slides:
 for shape in s.shapes:
  assert shape.left>=0 and shape.top>=0 and shape.left+shape.width<=P.slide_width+10 and shape.top+shape.height<=P.slide_height+10
P.save(OUT/'AgentGate-STORY-V4-20-SLIDES.pptx')
lines=['# AgentGate / V4 / 20-slide outline',f'\nTotal: {sum(x[2] for x in slides)} seconds. Two presenters: Abhinivesh and Deva; Sriman credited lead, not speaking.','\nVisual system: cream editorial paper, ink panels, coral/yellow/lime decision accents. Approximate Pillow previews, NOT native PowerPoint rendering. Fonts: Avenir Next, Georgia, Courier New.']
for i,(tag,title,sec,note) in enumerate(slides,1):lines += [f'\n## {i:02d} / {title.replace(chr(10)," ")} / {sec}s',tag,note]
lines += ['\n## Provenance and validation','Product images: genuine historical docs/product/screenshots captures, copied/scaled into assets/v4/product*. No private customer data. Incident evidence: genuine Register article header crop supplied by source researcher and embedded on slide 2; current webpage capture of historical report, not a 2025 screenshot. Rollback later worked. Source: https://www.theregister.com/2025/07/21/replit_saastr_vibe_coding_incident/','Illustrative policy schema: packages/agentgate/src/types.ts. Explicit 900s client/server/init agreement, not original published agentgate-guard@0.1.0 default of 120s. API fallback configuration-dependent. Host path coverage limited to installed supported hooks.','20 slides and speaker notes; shape bounds asserted. Pillow contact sheet visually inspected after build; screenshot crops tightened after first inspection. No obvious overlaps in approximate storyboard. Pillow font mapping differs from PowerPoint and cannot validate native text layout. No installs, servers or original V3 edits.']
(OUT/'SLIDE-OUTLINE-V4.md').write_text('\n'.join(lines)+'\n')
contact=Image.new('RGB',(1600,5*240+50),'#dddddd');d=ImageDraw.Draw(contact);d.text((15,10),'APPROXIMATE PILLOW STORYBOARD — NOT NATIVE POWERPOINT RENDER',fill='black')
for i,img in enumerate(previews):
 img.save(A/f'product-slide-{i+1:02}.png');small=img.resize((384,216));contact.paste(small,((i%4)*400+8,(i//4)*240+40))
contact.save(A/'product-contact-sheet.png');print('20 slides;',sum(x[2] for x in slides),'seconds; bounds passed')

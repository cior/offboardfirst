export const style = `
* { box-sizing: border-box }
:root { --ink:#132f30; --teal:#006a60; --line:#d9dfd9; --sub:#526762; --paper:#fffefa; color:var(--ink); background:#f4f5ef; font:16px/1.5 system-ui,sans-serif }
body,h1,h2,h3,p { margin:0 }
.wrap { width:min(1080px,92%); margin:auto }
header { background:var(--ink); color:white }
.top,.row,.actions { display:flex; align-items:center; gap:12px; flex-wrap:wrap; justify-content:space-between }
.top { min-height:68px; padding:10px 0 }
strong { font-size:22px; letter-spacing:-1px }
i { background:#bcf2c7; display:inline-block; border-radius:8px; color:var(--ink); width:32px; text-align:center; font-style:normal; margin-right:6px }
.local,#count,.eyebrow { font:600 13px/1.4 ui-monospace,monospace }
.local { color:#bcf2c7 }
.intro { padding:46px 0 32px; color:var(--sub) }
#example-link,#example-hint { margin-top:12px; font-size:14px }
#example-link a { color:var(--teal); font-weight:650; text-underline-offset:3px }
#example-hint { padding:12px 16px; background:#e6f5e9; border-left:4px solid var(--teal); color:var(--ink) }
.eyebrow { letter-spacing:1.8px; color:var(--teal) }
h1 { font:normal clamp(36px,6vw,64px)/1.1 Georgia,serif; letter-spacing:-.045em; color:var(--ink); margin:8px 0 12px }
.layout { display:grid; grid-template-columns:minmax(280px, .9fr) minmax(0,1.6fr); gap:22px }
form,article,#outputs,#draft,#agenda { background:var(--paper); padding:clamp(18px,3vw,30px); border:1px solid var(--line); border-radius:16px }
#draft { margin-top:14px; overflow-wrap:anywhere }
#draft .actions,#draft-status:not(:empty),#draft-summary { margin-top:12px }
#draft-status { font-size:14px }
#draft-options,#draft-full { margin-top:14px; padding-top:12px; border-top:1px solid var(--line); font-size:14px }
#draft-pairs section { margin-top:12px; padding:12px; background:#f3f5f0; border-radius:8px }
#draft-pairs h3 { font-size:14px }
#draft-pairs p { margin:8px 0; color:var(--sub) }
#draft-pairs bdi { display:block; white-space:pre-wrap; color:var(--ink) }
#draft-pairs label { margin-bottom:12px }
#draft-options details { margin-bottom:12px }
#draft-full,#draft-options legend { font-weight:650 }
#draft-options fieldset { min-width:0; margin:12px 0; padding:0; border:0 }
#draft-options legend { padding:0 }
#draft-options label { display:flex; gap:8px; margin-top:8px; cursor:pointer }
#draft-impact,#draft-changes,#draft-edits,#draft-undo { font-size:14px; margin-top:10px }
#draft-impact { font-weight:600 }
#draft-list { padding:12px; background:#f3f5f0; border-radius:8px; margin-top:8px }
#draft-list ul { margin:4px 0 0; padding-left:18px }
#draft-list ul+p { margin-top:12px }
#draft-list li+li { margin-top:5px }
h2 { letter-spacing:-.6px; font-size:22px }
h3 { font-size:17px; line-height:1.4; white-space:pre-wrap; margin:0 0 12px }
form label,.follow-up label,#work-review label { display:block; margin-top:18px; font-weight:600; font-size:14px }
input,select,button,textarea { font:inherit; color:inherit }
form input,.follow-up input,select,textarea { display:block; width:100%; min-width:0; border:1px solid #b6c4bd; background:white; padding:11px; border-radius:7px; font-weight:400; font-size:16px; margin-top:6px }
small { display:block; color:var(--sub); margin-top:8px }
button,summary,select,#groups section>label,input[type=checkbox] { cursor:pointer }
button { border-radius:8px; border:1px solid var(--teal); color:var(--teal); background:transparent; font-size:14px; padding:11px 16px; font-weight:650 }
button:hover:enabled { background:#e6f5e9 }
#clear { padding:5px 0; border:none; text-decoration:underline; font-size:13px }
#count,summary,[role=status] { color:var(--teal) }
progress { display:block; width:100%; height:10px; margin:18px 0 12px; accent-color:var(--teal) }
#overview { background:#f3f5f0; padding:12px 14px; border-radius:8px; margin-bottom:24px; font-size:14px }
#section-links button { width:100%; text-align:left; padding:10px 12px; margin-top:8px; background:white; border-color:var(--line) }
#section-links button:hover { border-color:var(--teal) }
#section-links span { display:block; color:var(--sub); font-weight:400; margin-top:3px }
#groups section+section { border-top:1px solid var(--line); margin-top:14px; padding-top:20px }
#groups section>label { display:flex; gap:12px; padding:7px 0; font-size:15px }
#groups details { margin:8px 0; font-size:14px }
article>details:not(#overview) { border-top:1px solid var(--line); margin-top:18px; padding-top:18px }
#work-empty,#dates-empty { margin:14px 0 }
#work-review .omit { display:flex; gap:8px; cursor:pointer }
#move-dates,#undo-review { margin-bottom:16px; font-size:14px }
#move-dates label { display:block; margin:12px 0 }
#move-dates fieldset { min-width:0; margin:12px 0; padding:0; border:0 }
#move-dates legend { padding:0; font-weight:600 }
#move-choices label { display:flex; gap:8px; margin:8px 0; cursor:pointer }
#date-review:has(#move-dates[open]) #dates { display:none }
#move-preview:empty { display:none }
article [role=status]:not(:empty) { margin-top:6px }
.follow-up { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr)); column-gap:12px }
.follow-up label { min-width:0; margin-top:10px }
.follow-up label:last-child { grid-column:1/-1 }
input[type=checkbox] { flex:none; width:18px; height:18px; margin:3px 0 0; accent-color:var(--teal) }
input:checked+span { color:var(--sub); text-decoration:line-through }
#outputs,#agenda { margin-top:22px }
#agenda .actions,#agenda-key,#agenda-owners,#copy-agenda,#meeting .actions { margin-top:14px }
#agenda label { min-width:0; max-width:100% }
#agenda-date,#first-due,#work-due-by { display:block; width:100%; margin-top:6px; padding:10px; border:1px solid #b6c4bd; border-radius:7px }
#agenda-names { overflow-wrap:anywhere; list-style:none; padding:0 }
#agenda-names li { display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin-top:8px }
#agenda-names button { padding:5px 10px }
#agenda-names label { display:flex; gap:8px; padding:5px 0; cursor:pointer }
#agenda-warning:not(:empty),#move-warning:not(:empty) { margin-top:14px; padding:12px; background:#fff3d6; color:#603c09; border-radius:8px }
#move-warning:not(:empty) { white-space:pre-line; margin-bottom:14px }
#agenda-status { margin-top:6px; font-size:14px }
#agenda-workload { margin-top:14px; overflow-x:auto; font-size:14px }
#agenda-workload table { border-collapse:collapse; width:100%; font-variant-numeric:tabular-nums }
#agenda-workload caption { text-align:left; padding-bottom:8px; font-weight:600 }
#agenda-workload thead { background:#f3f5f0 }
#agenda-workload :is(th,td) { padding:8px; text-align:right; border-bottom:1px solid var(--line) }
#agenda-workload th:first-child { text-align:left; min-width:9rem; overflow-wrap:anywhere }
#hint { color:var(--sub); margin-top:10px }
textarea { resize:vertical; min-height:250px; padding:18px; margin:16px 0; line-height:1.55 }
#move-days-off { min-height:0; padding:10px; margin:6px 0 }
.actions { justify-content:flex-start }
#download { background:var(--teal); color:white }
#download:enabled:hover { background:var(--ink) }
button:disabled { cursor:default; opacity:.52 }
#status { min-height:32px; padding-top:6px }
summary { font-weight:600 }
pre { white-space:pre-wrap; overflow-wrap:anywhere; background:#f3f5f0; padding:16px }
footer { padding:24px 0 48px; font-size:14px; color:var(--sub) }
:focus-visible { outline:3px solid #cc691b; outline-offset:3px }
@media(max-width:760px) { .layout { grid-template-columns:1fr } .intro { padding:28px 0 } .actions button { width:100% } .local { font-size:11px } }
`;

import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {JSDOM} from 'jsdom';
import {buildUi} from '../dist/ui.js';
import {createKit} from '../dist/core.js';

function page(t, url = 'https://offline.invalid/') {
  const html = buildUi();
  const dom = new JSDOM(html,{runScripts:'dangerously',url});
  const w = dom.window;
  w.confirm = () => true;
  t.after(() => w.close());
  const get = selector => w.document.querySelector(selector);
  const enter = (field,value,section = 0) => {
    const input = w.document.querySelectorAll(`[name="${field}"]`)[section];
    input.value = value;
    input.dispatchEvent(new w.Event('input',{bubbles:true}));
  };
  function filterWork(label) {
    const select = get('#work-owner');
    const option = [...select.options].find(item => item.text === label);
    assert.ok(option,`Missing filter: ${label}`);
    select.value = option.value;
    select.dispatchEvent(new w.Event('change',{bubbles:true}));
  }
  function fill() {
    enter('client','Acme Bakery');
    enter('agency','Northwind Studio');
    enter('project','Site refresh');
  }
  return {get,enter,filterWork,fill,w,html};
}
test('page runs offline with an empty initial form and no saved input', t => {
  const {get,fill,w,html} = page(t);
  assert.match(html,/connect-src 'none'/);
  assert.equal(get('script[src],link[href],img,iframe'),null);
  assert.equal(get('#download').disabled,true);
  assert.equal(w.document.querySelectorAll('#groups section').length,4);
  fill();
  assert.equal(w.localStorage.length,0);
  assert.equal(w.sessionStorage.length,0);
  assert.equal(w.document.cookie,'');
  assert.equal(get('#download').disabled,false);
  assert.equal(get('#markdown').textContent,createKit().bundle('website',{client:'Acme Bakery',agency:'Northwind Studio',project:'Site refresh'}));
});
test('the example opens the same offline file separately and demonstrates a note-only deadline', t => {
  const url = 'file:///offline/Project%20handoff.html';
  const original = page(t,url);
  original.fill();
  original.enter('action','Keep this local');
  original.get('#groups input').click();
  const link = original.get('#example-link a');
  assert.equal(link.target,'_blank');
  assert.ok(link.relList.contains('noopener'));
  assert.equal(link.href,url + '#example');
  const example = page(t,link.href);
  const {get,enter} = example;
  assert.equal(get('#example-hint').hidden,false);
  assert.equal(get('#example-link').hidden,true);
  assert.equal(get('#count').textContent,'12 of 12 confirmed');
  assert.equal(get('#overview-summary').textContent,'1 open section with open items');
  assert.ok(get('#groups details').open && get('#overview').open && get('#update-review').open);
  assert.match(get('#markdown').textContent,/Send the final logo files/);
  assert.doesNotMatch(get('#markdown').textContent,/Keep this local|Acme Bakery/);
  assert.match(get('#update').textContent,/Due today · Repository & asset transfer · Open items/);
  assert.doesNotMatch(get('#update').textContent,/logo|Design team|Example Bakery/);
  assert.equal(get('#download-dates').disabled,false);
  assertUnsaved(example,false);
  enter('action','');
  assertUnsaved(example,true);
  assert.equal(get('#overview-summary').textContent,'No open work');
  assert.match(get('#update').textContent,/No open work/);
  assert.equal(get('#dates').textContent,'');
  assert.equal(get('#download-dates').disabled,true);
  get('#clear').click();
  assert.equal(get('#example-hint').hidden,true);
  assert.equal(get('#progress').value,0);
  assert.equal(get('[name=client]').value,'');
  assertUnsaved(example,false);
  original.w.location.hash = '#example';
  original.w.dispatchEvent(new original.w.HashChangeEvent('hashchange'));
  assert.equal(original.get('#progress').value,1);
  assert.equal(original.get('[name=action]').value,'Keep this local');
  assertUnsaved(original,true);
});

test('opening a saved handoff in the example tab retires the example instructions', async t => {
  const original = page(t);
  const files = captureDownloads(original.w);
  original.fill();
  original.get('#draft-save').click();
  const example = page(t,original.get('#example-link a').href);
  await openDraft(example,await files[0].text);
  assert.equal(example.get('#example-hint').hidden,false);
  example.get('#draft-replace').click();
  assert.equal(example.get('#example-hint').hidden,true);
  assert.equal(example.get('[name=client]').value,'Acme Bakery');
  assert.equal(example.get('#progress').value,0);
  assert.equal(example.get('#dates').textContent,'');
  assertUnsaved(example,false);
});

test('progress and exports reflect checks and reset on preset changes', t => {
  const {get,enter,fill} = page(t);
  fill();
  get('#groups input').click();
  assert.equal(get('#progress').value,1);
  assert.match(get('#markdown').textContent,/- \[x\] Hand over/);
  enter('preset','retainer');
  assert.equal(get('#progress').value,0);
  assert.match(get('#markdown').textContent,/final report/);
  assert.doesNotMatch(get('#markdown').textContent,/licensed media|\[x\]/);
});
test('follow-ups stay with their section and out of progress and the client message', t => {
  const {get,enter,fill,w} = page(t);
  const copied = [];
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>copied.push(text)}});
  fill();
  const original = get('#markdown').textContent;
  const message = get('#preview').value;
  get('#groups summary').click();
  enter('owner','  Design team  ');
  enter('due','2027-01-05');
  enter('action','Send <draft> & [notes](example)');
  get('#groups summary').click();
  assert.equal(get('#groups summary').textContent,'Edit follow-up');
  const billing = get('#group-1').parentElement.querySelector('[name=owner]');
  billing.value = 'Finance team';
  billing.dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.equal(get('#count').textContent,'0 of 12 confirmed');
  assert.equal(get('#progress').max,12);
  get('#groups input[type=checkbox]').click();
  assert.equal(get('#progress').value,1);
  get('[data-copy="message"]').click();
  get('[data-copy="bundle"]').click();
  assert.equal(copied[0],message);
  assert.equal(copied[1],get('#markdown').textContent);
  const [,assets,billingSection,access] = copied[1].split('\n## ');
  assert.ok(assets.includes('**Owner:** Design team'));
  assert.ok(assets.includes('**Due date:** 2027-01-05'));
  assert.ok(assets.includes('**Open items:** Send &lt;draft&gt; &amp; \\[notes\\](example)'));
  assert.doesNotMatch(assets,/Finance team/);
  assert.ok(billingSection.includes('**Owner:** Finance team'));
  assert.ok(billingSection.includes('**Due date:** [Confirm with client]'));
  assert.ok(access.includes('Owner / due date / open items: [Confirm with client]'));
  enter('owner','  ');
  enter('due','');
  enter('action','');
  billing.value = '';
  get('#groups input[type=checkbox]').click();
  assert.equal(get('#groups summary').textContent,'Add follow-up');
  assert.equal(get('#markdown').textContent,original);
});
test('the overview keeps open items visible after all checks are confirmed', t => {
  const {get,enter,filterWork,w,fill} = page(t);
  fill();
  enter('owner','Design');
  enter('due','2028-02-29');
  enter('action','Send final logo',2);
  assert.equal(get('#overview-summary').textContent,'4 open sections · 1 with open items');
  filterWork('Owner · Design');
  for (const box of w.document.querySelectorAll('#groups input[type=checkbox]')) box.click();
  assert.equal(get('#count').textContent,'12 of 12 confirmed');
  assert.equal(get('[data-copy=work]').disabled,true);
  assert.equal(get('#overview-summary').textContent,'1 open section with open items');
  get('#overview-summary').click();
  const visible = () => [...w.document.querySelectorAll('#section-links button:not([hidden])')];
  assert.equal(visible().length,1);
  const [jump] = visible();
  assert.match(jump.textContent,/Agency access/);
  assert.equal(jump.querySelector('span').textContent,'Open items · Needs owner · Needs date');
  const section = get('#group-2').parentElement;
  assert.equal(section.querySelector('details').open,false);
  for (const [field,value] of [['owner','Team'],['due','2028-03-01'],['action','  ']]) {
    jump.click();
    assert.equal(section.querySelector('details').open,true);
    assert.equal(w.document.activeElement,section.querySelector(`[name="${field}"]`));
    enter(field,value,2);
  }
  assert.equal(visible().length,0);
  assert.equal(get('#overview-summary').textContent,'No open work');
  assert.equal(get('#dates').textContent,'');
  assert.match(get('#markdown').textContent,/2028-03-01/);
});
test('overview jumps to the first unchecked task without changing work or exports', t => {
  const {get,enter,w,fill} = page(t);
  fill();
  enter('owner','Support desk',3);
  enter('due','2028-02-29',3);
  const tasks = get('#group-3').parentElement.querySelectorAll('input[type=checkbox]');
  tasks[0].click();
  const outputs = () => ['#work','#markdown','#dates'].map(selector => get(selector).textContent);
  const before = outputs();
  get('#overview-summary').click();
  const jump = get('#section-links button:last-child');
  assert.equal(jump.querySelector('span').textContent,'2 unchecked');
  jump.click();
  assert.equal(w.document.activeElement,tasks[1]);
  assert.deepEqual(outputs(),before);
  assert.equal(get('#progress').value,1);
  enter('preset','retainer');
  assert.equal(get('#overview').open,false);
  assert.equal(get('#overview-summary').textContent,'4 open sections');
  assert.equal(get('#section-links button:last-child span').textContent,'3 unchecked · Needs owner · Needs date');
  get('#overview-summary').click();
  get('#section-links button:last-child').click();
  assert.equal(w.document.activeElement,get('#group-3').parentElement.querySelector('[name=owner]'));
});
test('open work copies only unchecked tasks and their section follow-ups', async t => {
  const {get,enter,fill,w} = page(t);
  const copied = [];
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>copied.push(text)}});
  get('#work-summary').click();
  const copy = get('[data-copy="work"]');
  copy.click();
  assert.equal(copied[0].match(/^- /gm).length,12);
  fill();
  enter('warranty','Extended coverage');
  enter('contact','Support desk');
  enter('owner','Design team');
  enter('due','2027-01-05');
  get('#groups input').click();
  copy.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(copied.length,2);
  assert.equal(copied[1],get('#work').textContent);
  assert.equal(copied[1].match(/^- /gm).length,11);
  assert.doesNotMatch(copied[1],/licensed media|Acme Bakery|Northwind Studio|Site refresh|Extended coverage|Support desk|Thanks/);
  assert.match(copied[1],/Owner: Design team\nDue: 2027-01-05\n\nDNS, hosting/);
  assert.equal(get('#work-status').textContent,'Open work copied.');
  assert.equal(get('#status').textContent,'');
});
test('Markdown task lists copy only the selected team’s unfinished work and escape follow-ups', t => {
  const {get,enter,fill,filterWork,w} = page(t);
  const copied = [];
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>copied.push(text)}});
  fill();
  enter('owner',' @Studio & *art* ');
  enter('due','2028-02-29');
  enter('action','Send <logo> [v2](draft) for #42');
  enter('owner','Finance',1);
  enter('action','Review billing',1);
  enter('owner','@Studio & *art*',3);
  const boxes = w.document.querySelectorAll('#groups input[type=checkbox]');
  for (const index of [0,1,2,9,10]) boxes[index].click();
  filterWork('Owner · @Studio & *art*');
  const plain = get('#work').textContent;
  const bundle = get('#markdown').textContent;
  const format = get('#work-format');
  format.value = 'markdown';
  format.dispatchEvent(new w.Event('change',{bubbles:true}));
  const expected = [
    '### Repository & asset transfer', '',
    '**Owner:** &#64;Studio &amp; \\*art\\* · **Due:** 2028-02-29', '',
    '- [ ] Follow-up: Send &lt;logo&gt; \\[v2\\](draft) for &#35;42', '',
    '### Post-launch support & warranty', '',
    '**Owner:** &#64;Studio &amp; \\*art\\*', '',
    '- [ ] Ask for receipt of the handoff and document unresolved items with owners and dates.',
  ].join('\n');
  assert.equal(get('#work').textContent,expected);
  get('[data-copy="work"]').click();
  assert.deepEqual(copied,[expected]);
  assert.equal(get('#markdown').textContent,bundle);
  format.value = 'text';
  format.dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.equal(get('#work').textContent,plain);
  assert.match(plain,/Send <logo> \[v2\]\(draft\) for #42/);
});
test('omitting owners and notes keeps a private follow-up visible without changing the handoff', async t => {
  const editor = page(t);
  const {get,enter,fill,filterWork,w} = editor;
  const files = captureDownloads(w);
  fill();
  enter('owner','Design team');
  enter('action','Send the internal mockup');
  enter('due','2028-02-29');
  enter('action','Review private quote',1);
  for (const box of get('#groups section').querySelectorAll('input[type=checkbox]')) box.click();
  filterWork('Owner · Design team');
  const full = get('#markdown').textContent;
  const original = get('#work').textContent;
  get('#draft-save').click();
  const omit = get('#work-omit');
  omit.click();
  assert.equal(get('#draft-unsaved').hidden,true);
  assert.equal(get('#markdown').textContent,full);
  const expected = 'Repository & asset transfer\n- Review open items privately\nDue: 2028-02-29';
  assert.equal(get('#work').textContent,expected);
  get('[data-copy="work"]').click();
  assert.equal(w.getSelection().toString(),expected);
  omit.click();
  assert.equal(get('#work').textContent,original);
  omit.click();
  enter('action','');
  assert.equal(get('[data-copy="work"]').disabled,true);
  await openDraft(editor,await files[0].text);
  get('#draft-replace').click();
  assert.equal(omit.checked,true);
  assert.doesNotMatch(get('#work').textContent,/Design team|mockup|private quote/);
  assert.equal(get('#markdown').textContent,full);
  get('#clear').click();
  assert.equal(omit.checked,false);
});
test('unassigned Markdown tasks support manual copying and disappear when assigned', t => {
  const {get,enter,filterWork,w} = page(t);
  for (const index of [0,1,2]) enter('owner','Assigned',index);
  filterWork('Unassigned sections');
  get('#work-format').value = 'markdown';
  get('#work-format').dispatchEvent(new w.Event('input',{bubbles:true}));
  const copy = get('[data-copy="work"]');
  copy.click();
  const selection = w.getSelection().toString();
  assert.equal(selection,get('#work').textContent);
  assert.match(selection,/^### Post-launch support & warranty\n\n- \[ \] List outstanding/);
  assert.equal(selection.match(/^- \[ \] /gm).length,3);
  assert.doesNotMatch(selection,/Assigned|Owner|Due/);
  enter('owner','Assigned',3);
  assert.equal(copy.disabled,true);
  assert.equal(get('#work').textContent,'');
});
test('status uses the local day, puts missing dates last and excludes free text', () => {
  const kit = createKit();
  const checked = new Set(['0-0','0-1','0-2','1-0']);
  const followUps = [
    {owner:'Design team', due:'2028-03-01', action:'Private note'},
    {owner:'  ', due:'2028-02-29'},
    {due:'2028-02-30'},
    {owner:'Support', due:'2028-02-28'},
  ];
  for (const hour of [0,23]) {
    assert.equal(kit.statusUpdate('website',checked,followUps,new Date(2028,1,29,hour)), [
      'Handoff status · 2028-02-29',
      '4 of 12 checks confirmed',
      '- Overdue (2028-02-28) · Post-launch support & warranty · 3 unchecked',
      '- Due today · DNS, hosting & billing ownership · 2 unchecked · Needs owner',
      '- Due 2028-03-01 · Repository & asset transfer · Open items',
      '- Needs date · Agency access & credential rotation · 3 unchecked · Needs owner',
    ].join('\n'));
  }
});
test('reviewing and copying status after midnight use the new local day', async t => {
  const {get,enter,w} = page(t);
  let day = 28;
  w.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [2028,1,day])); }
  };
  enter('due','2028-02-29');
  assert.match(get('#update').textContent,/Due 2028-02-29 · Repository/);
  day++;
  const review = get('#update-review');
  const toggled = new Promise(resolve => review.addEventListener('toggle',resolve,{once:true}));
  review.open = true;
  await toggled;
  assert.match(get('#update').textContent,/Due today · Repository/);
  day++;
  get('#copy-update').click();
  assert.match(w.getSelection().toString(),/^Handoff status · 2028-03-01\n.*\n- Overdue \(2028-02-29\) · Repository/);
});
test('status copies the reviewed whole project without names or notes even with an owner filter', async t => {
  const {get,enter,filterWork,fill,w} = page(t);
  const copied = [];
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>copied.push(text)}});
  fill();
  enter('warranty','Private terms');
  enter('contact','Private desk');
  enter('owner','Studio');
  enter('owner','Finance',1);
  enter('action','Private invoice',1);
  enter('due','2028-01-01',1);
  const preview = get('#update').textContent;
  filterWork('Owner · Studio');
  assert.doesNotMatch(get('#work').textContent,/DNS/);
  assert.equal(get('#update').textContent,preview);
  assert.match(preview,/DNS, hosting & billing ownership · 3 unchecked · Open items/);
  assert.doesNotMatch(preview,/Acme Bakery|Northwind|Site refresh|Private|Studio|Finance|licensed media/);
  assert.equal(copied.length,0);
  get('#copy-update').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(copied,[preview]);
  assert.equal(get('#update-status').textContent,'Status update copied.');
  get('#clear').click();
  assert.equal(get('#update-status').textContent,'');
  assert.equal(get('#update').textContent.match(/Needs date/g).length,4);
  assert.doesNotMatch(get('#update').textContent,/Open items/);
});
test('status keeps open items after the last check and supports manual copy without project details', async t => {
  const {get,enter,w} = page(t);
  for (const box of w.document.querySelectorAll('#groups input[type=checkbox]')) box.click();
  enter('due','2028-02-29');
  enter('owner','Team');
  enter('action','Send artwork',3);
  get('#copy-update').click();
  await new Promise(resolve => w.setTimeout(resolve,0));
  assert.equal(get('#update-review').open,true);
  assert.equal(w.getSelection().toString(),get('#update').textContent);
  assert.match(w.getSelection().toString(),/12 of 12 checks confirmed\n- Needs date · Post-launch support & warranty · Open items · Needs owner$/);
  enter('action',' ',3);
  assert.match(get('#update').textContent,/12 of 12 checks confirmed\nNo open work$/);
  assert.equal(get('#update-status').textContent,'');
});
test('owner filter copies matching sections and leaves the full handoff and dates intact', async t => {
  const {get,enter,filterWork,fill,w} = page(t);
  const copied = [];
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>copied.push(text)}});
  const files = captureDownloads(w);
  fill();
  enter('owner','  Studio  ');
  enter('due','2028-01-10');
  enter('action','Send logo');
  enter('owner','studio',1);
  enter('due','2028-02-01',1);
  enter('action','Review invoice',1);
  enter('owner','Studio',3);
  enter('action','Confirm support',3);
  for (const box of w.document.querySelectorAll('#groups section:first-child input[type=checkbox]')) box.click();
  const full = get('#work').textContent;
  const markdown = get('#markdown').textContent;
  const dates = get('#dates').textContent;
  get('#work-summary').click();
  assert.equal(get('#named-owners').children.length,2);
  filterWork('Owner · Studio');
  get('[data-copy="work"]').click();
  assert.equal(copied[0],get('#work').textContent);
  assert.equal(copied[0],full.split('\n\n').filter(section => section.includes('Owner: Studio')).join('\n\n'));
  assert.match(copied[0],/Send logo[\s\S]*2028-01-10[\s\S]*Confirm support/);
  assert.doesNotMatch(copied[0],/licensed media|Review invoice|2028-02-01|Agency access|Acme Bakery/);
  assert.equal(get('#markdown').textContent,markdown);
  assert.equal(get('#dates').textContent,dates);
  get('#download-dates').click();
  assert.match(await files[0].text,/20280110[\s\S]*20280201/);
  filterWork('Unassigned sections');
  get('[data-copy="work"]').click();
  assert.equal(copied[1],full.split('\n\n')[2]);
  filterWork('All sections');
  assert.equal(get('#work').textContent,full);
});
test('a missing owner cannot expose another section through copy or manual selection', t => {
  const {get,enter,filterWork,w} = page(t);
  get('#work-summary').click();
  const copy = get('[data-copy="work"]');
  enter('owner','All sections');
  enter('owner','<design>',1);
  filterWork('Owner · All sections');
  enter('owner','<design>',2);
  copy.click();
  assert.equal(w.getSelection().toString(),get('#work').textContent);
  assert.doesNotMatch(w.getSelection().toString(),/DNS|Agency access|Post-launch/);
  for (const box of w.document.querySelectorAll('#groups section:first-child input[type=checkbox]')) box.click();
  assert.equal(copy.disabled,true);
  assert.match(get('#work-empty').textContent,/No open work for this selection/);
  enter('action','Finish artwork');
  assert.equal(copy.disabled,false);
  enter('owner','New team');
  assert.equal(copy.disabled,true);
  assert.equal(get('#work').textContent,'');
  assert.match(get('#work-empty').textContent,/Choose who to include/);
  assert.equal(get('#named-owners design'),null);
  filterWork('Owner · <design>');
  assert.match(get('#work').textContent,/DNS[\s\S]*Agency access/);
  enter('owner','',1);
  assert.doesNotMatch(get('#work').textContent,/DNS/);
  enter('owner','',2);
  assert.equal(copy.disabled,true);
  assert.equal(get('#work').textContent,'');
});
test('open items survive completed checks until cleared, with manual copy fallback', t => {
  const {get,enter,w} = page(t);
  get('#work-summary').click();
  enter('owner','Design team');
  enter('due','2027-01-05');
  enter('action','Send <logo> & notes');
  for (const box of w.document.querySelectorAll('#groups input[type=checkbox]')) box.click();
  assert.equal(get('#count').textContent,'12 of 12 confirmed');
  const copy = get('[data-copy="work"]');
  copy.click();
  assert.equal(get('#work logo'),null);
  assert.equal(w.getSelection().toString(),
    'Repository & asset transfer\n- Send <logo> & notes\nOwner: Design team\nDue: 2027-01-05');
  assert.match(get('#work-status').textContent,/Clipboard unavailable/);
  enter('action','  ');
  assert.equal(get('#work-status').textContent,'');
  assert.equal(get('#work').textContent,'');
  assert.equal(get('#work-empty').hidden,false);
  assert.equal(copy.disabled,true);
  get('#groups input').click();
  assert.equal(copy.disabled,false);
  assert.equal(get('#work-empty').hidden,true);
  assert.match(get('#work').textContent,/licensed media/);
});
test('cancelling a type switch or reset preserves the full handoff and pending draft', async t => {
  const editor = page(t);
  const {get,enter,fill,filterWork,w} = editor;
  const downloads = captureDownloads(w);
  get('#draft-save').click();
  const original = await downloads[0].text;
  await agendaPicker(editor)(original);
  fill();
  get('#meeting-start').click();
  get('#groups input').click();
  enter('owner','Sample team',1);
  enter('action','Sample note',1);
  enter('due','2028-02-29',3);
  filterWork('Owner · Sample team');
  await openDraft(editor,original);
  const state = () => ['#markdown','#meeting-report','#work','#agenda-preview','#draft-list']
    .map(selector => get(selector).textContent);
  const before = state();
  const prompts = [];
  w.confirm = message => { prompts.push(message); return false; };
  enter('preset','webapp');
  get('[name=preset]').dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.equal(get('[name=preset]').value,'website');
  assert.deepEqual(state(),before);
  get('#clear').click();
  assert.deepEqual(state(),before);
  assert.equal(get('#groups input').checked,true);
  assert.equal(get('#work-owner').value,'owner:Sample team');
  assert.equal(get('#draft-replace').disabled,false);
  assert.equal(prompts.length,2);
  assert.match(prompts[0],/Switch to Web app/);
  assert.doesNotMatch(prompts[0],/Project details|Meeting agenda/);
  assert.match(prompts[1],/Reset all.*Project details.*Meeting agenda/s);
  for (const message of prompts) {
    assert.match(message,/1 confirmed check\b.*2 follow-ups.*Meeting recap/s);
    assert.doesNotMatch(message,/Sample|Acme|Northwind|2028|private/);
  }
  get('#draft-replace').click();
  assert.equal(get('#progress').value,0);
  assert.equal(prompts.length,2);
});

test('only work the action would discard prompts, once per selection', async t => {
  const editor = page(t);
  const {get,enter,w} = editor;
  const prompts = [];
  w.confirm = message => { prompts.push(message); return true; };
  get('#clear').click();
  enter('client','Example');
  enter('preset','retainer');
  assert.equal(prompts.length,0);
  assert.equal(get('[name=client]').value,'Example');
  get('#clear').click();
  assert.match(prompts[0],/Project details/);
  get('#meeting-start').click();
  enter('preset','webapp');
  assert.match(prompts[1],/Meeting recap/);
  enter('owner','Team',3);
  enter('preset','website');
  get('[name=preset]').dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.match(prompts[2],/1 follow-up\b/);
  assert.equal(prompts.length,3);
  get('#groups input').click();
  get('[name=preset]').value = 'retainer';
  get('[name=preset]').dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.match(prompts[3],/1 confirmed check/);
  assert.equal(get('#progress').value,0);
  const downloads = captureDownloads(w);
  get('#draft-save').click();
  await agendaPicker(editor)(await downloads[0].text);
  enter('preset','website');
  assert.equal(prompts.length,4);
  get('#clear').click();
  assert.match(prompts[4],/Meeting agenda/);
  assert.equal(get('#agenda-preview').textContent,'');
});

test('switching types and resetting discard all follow-up fields and work filters', t => {
  const {get,enter,filterWork,fill,w} = page(t);
  fill();
  for (const reset of [() => enter('preset','webapp'), () => get('#clear').click()]) {
    enter('owner','Project lead');
    enter('due','2027-02-01');
    enter('action','Verify renewal');
    get('#work-format').value = 'markdown';
    get('#work-deadline').value = 'range';
    get('#work-due-from').value = '2027-01-30';
    get('#work-due-by').value = '2027-02-01';
    filterWork('Owner · Project lead');
    assert.match(get('#markdown').textContent,/Verify renewal/);
    assert.match(get('#work').textContent,/Verify renewal/);
    reset();
    assert.equal(get('#named-owners').children.length,0);
    assert.equal(get('#work-owner').selectedOptions[0].text,'All sections');
    assert.equal(get('#work-deadline').value,'all');
    assert.equal(get('#work-due-from').value,'');
    assert.equal(get('#work-due-by').value,'');
    assert.equal(get('#work-format').value,'text');
    assert.doesNotMatch(get('#work').textContent,/Project lead|2027-02-01|Verify renewal/);
    assert.match(get('#work').textContent,get('[name=preset]').value === 'webapp' ? /deployment runbook/ : /licensed media/);
    fill();
    for (const input of w.document.querySelectorAll('.follow-up input')) assert.equal(input.value,'');
    assert.doesNotMatch(get('#markdown').textContent,/Project lead|2027-02-01|Verify renewal/);
  }
});
test('input stays text, including markup and punctuation', t => {
  const {get,fill,enter} = page(t);
  fill();
  enter('client','<b>Sample & Co</b>');
  assert.equal(get('#markdown b'),null);
  assert.match(get('#preview').value,/<b>Sample & Co/);
  assert.match(get('#markdown').textContent,/&lt;b&gt;Sample &amp; Co/);
});
test('copy is explicit and always uses fresh values', async t => {
  const {get,fill,enter,w} = page(t);
  const copied = [];
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>copied.push(text)}});
  fill();
  enter('warranty','30 days');
  assert.equal(copied.length,0);
  get('[data-copy="message"]').click();
  enter('warranty','14 days');
  get('[data-copy="bundle"]').click();
  // Allow the clipboard promise to settle across the jsdom and Node realms.
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(copied.length,2);
  assert.match(copied[0],/30 days/);
  assert.match(copied[1],/14 days/);
  assert.doesNotMatch(copied[1],/30 days/);
  assert.equal(get('#status').textContent,'Markdown copied.');
});
test('clipboard fallback selects the content for manual copying', t => {
  const {get,fill,w} = page(t);
  fill();
  get('[data-copy="bundle"]').click();
  assert.equal(get('#source').open,true);
  assert.equal(w.getSelection().toString(),get('#markdown').textContent);
  assert.match(get('#status').textContent,/Clipboard unavailable/);
});
function captureDownloads(w) {
  const files = [];
  let file;
  w.URL.createObjectURL = blob => {file=blob; return 'blob:local';};
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function() {
    const text = new Promise((resolve,reject) => {
      const reader = new w.FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsText(file);
    });
    files.push({name:this.download, type:file.type, text});
  };
  return files;
}
test('download is click-only and includes current checklist state', async t => {
  const {get,fill,w,enter} = page(t);
  const files = captureDownloads(w);
  fill();
  get('#groups input').click();
  enter('action','Send source files');
  assert.equal(files.length,0);
  get('#download').click();
  assert.equal(files[0].name,'project-handoff.md');
  assert.equal(files[0].type,'text/markdown;charset=utf-8');
  const text = await files[0].text;
  assert.equal(text,get('#markdown').textContent);
  assert.match(text,/- \[x\]/);
  assert.match(text,/Send source files/);
});
test('printable handout preserves open items after every check and treats entries as plain text', async t => {
  const {get,enter,fill,w} = page(t);
  const files = captureDownloads(w);
  const button = get('#handout');
  assert.equal(button.disabled,true);
  fill();
  enter('project','<b>Design & build</b>');
  enter('action','Send <em>final</em> logo & notes',2);
  enter('owner','Production',0);
  for (const box of w.document.querySelectorAll('#groups input[type=checkbox]')) box.click();
  enter('due','10000-01-01');
  button.click();
  assert.match(get('#status').textContent,/invalid due dates/);
  assert.equal(files.length,0);
  enter('due','');
  button.click();
  assert.equal(files[0].name,'project-handoff.html');
  assert.equal(files[0].type,'text/html;charset=utf-8');
  const doc = new w.DOMParser().parseFromString(await files[0].text,'text/html');
  assert.equal(doc.querySelector('script,link,img,iframe,form,button,input,em,h1 b'),null);
  assert.match(doc.querySelector('meta[http-equiv]').content,/default-src 'none'/);
  assert.equal(doc.querySelector('h1').textContent,'<b>Design & build</b>');
  assert.match(doc.body.textContent,/12 of 12 checks confirmed · 1 open section\b/);
  assert.doesNotMatch(doc.body.textContent,/Hi Acme|Choose drafts|Reset all/);
  const groups = doc.querySelectorAll('section');
  assert.equal(groups.length,4);
  assert.equal(groups[0].querySelector('p').textContent,'Owner Production');
  assert.equal(groups[1].querySelector('p'),null);
  assert.equal(groups[2].querySelector('p').textContent,
    'Owner To confirm · Due To confirm · Open items Send <em>final</em> logo & notes');
  assert.match(doc.querySelector('footer').textContent,/Confirm agreed terms and end date/);
  get('#clear').click();
  assert.equal(button.disabled,true);
});
test('printable open work needs no client details and prints only visible tasks as static text', async t => {
  const {get,enter,filterWork,w} = page(t);
  const files = captureDownloads(w);
  const button = get('#print-work');
  enter('contact','Private contact');
  enter('owner','Design & <b>print</b>');
  enter('due','2028-02-29');
  enter('action','Send <em>logo</em> & artwork');
  enter('action','Private renewal',1);
  get('[value="0-0"]').click();
  filterWork('Owner · Design & <b>print</b>');
  button.click();
  assert.equal(files[0].name,'open-work.html');
  assert.equal(files[0].type,'text/html;charset=utf-8');
  const html = await files[0].text;
  assert.doesNotMatch(html,/Private|licensed media|DNS, hosting/);
  const doc = new w.DOMParser().parseFromString(html,'text/html');
  assert.equal(doc.querySelector('script,link,img,iframe,form,button,input,em,b'),null);
  assert.match(doc.querySelector('meta[http-equiv]').content,/default-src 'none'/);
  assert.equal(doc.querySelector('h1').textContent,'Filtered open work');
  assert.equal(doc.querySelectorAll('section').length,1);
  assert.equal(doc.querySelector('p').textContent,'Owner Design & <b>print</b> · Due 2028-02-29');
  assert.equal(doc.querySelectorAll('li').length,3);
  assert.equal(doc.querySelector('li:last-child').textContent,'Follow-up Send <em>logo</em> & artwork');
  enter('owner','New team');
  assert.equal(button.disabled,true);
  button.click();
  assert.equal(files.length,1);
});
test('calendar preview tracks open work even without project details', t => {
  const {get,enter,w} = page(t);
  const button = get('#download-dates');
  assert.equal(button.disabled,true);
  enter('due','2028-02-29');
  assert.equal(button.disabled,false);
  assert.equal(get('#dates').textContent,'2028-02-29  Handoff: Repository & asset transfer');
  for (const box of w.document.querySelectorAll('#groups section:first-child input[type=checkbox]')) box.click();
  enter('owner','Studio');
  assert.equal(button.disabled,true);
  assert.equal(get('#dates').textContent,'');
  assert.equal(get('#dates-empty').hidden,false);
  enter('action','Send logo');
  assert.equal(button.disabled,false);
  enter('action',' ');
  assert.equal(button.disabled,true);
  get('#groups input').click();
  assert.equal(button.disabled,false);
  enter('due','');
  assert.equal(button.disabled,true);
});
function proposeMove({get,w}, date) {
  get('#date-review').open = get('#move-dates').open = true;
  const input = get('#first-due');
  input.value = date;
  input.dispatchEvent(new w.Event('input',{bubbles:true}));
  input.dispatchEvent(new w.Event('change',{bubbles:true}));
}

test('moving open dates previews all owners and updates only dated open sections on apply', async t => {
  const editor = page(t);
  const {get,enter,filterWork,fill,w} = editor;
  const files = captureDownloads(w);
  fill();
  enter('due','2028-03-01');
  enter('owner','Design');
  enter('due','2028-02-28',1);
  enter('owner','Finance',1);
  enter('action','Private note',1);
  enter('due','2028-01-01',2);
  for (const i of [1,2]) {
    for (const box of get('#group-' + i).parentElement.querySelectorAll('input[type=checkbox]')) box.click();
  }
  filterWork('Owner · Design');
  get('#draft-save').click();
  const original = await files[0].text;
  get('#meeting-start').click();
  await openDraft(editor,original);
  proposeMove(editor,'2028-02-29');
  assert.equal(get('#move-from').textContent,'2028-02-28');
  assert.equal(get('#move-preview').textContent,[
    '2028-02-28 → 2028-02-29  Handoff: DNS, hosting & billing ownership',
    '2028-03-01 → 2028-03-02  Handoff: Repository & asset transfer',
  ].join('\n'));
  assert.equal(get('#draft-review').hidden,false);
  assertUnsaved(editor,false);
  assert.match(get('#meeting-report').textContent,/No changes/);
  get('#cancel-move').click();
  assert.equal(get('#move-preview').textContent,'');
  assert.equal(get('#first-due').value,'');
  assertUnsaved(editor,false);
  proposeMove(editor,'2028-02-29');
  get('#apply-move').click();
  assertUnsaved(editor,true);
  assert.equal(get('#draft-review').hidden,true);
  assert.equal(get('#apply-move').disabled,true);
  assert.equal(get('#work-owner').value,'owner:Design');
  assert.match(get('#work').textContent,/2028-03-02/);
  assert.match(get('#meeting-report').textContent,/2028-02-28 → 2028-02-29/);
  assert.match(get('#markdown').textContent,/2028-03-02/);
  get('#download-dates').click();
  assert.deepEqual((await files[1].text).match(/^DTSTART.+$/gm),
    ['DTSTART;VALUE=DATE:20280229','DTSTART;VALUE=DATE:20280302']);
  get('#draft-save').click();
  const expected = JSON.parse(original);
  expected.sections[0].due = '2028-03-02';
  expected.sections[1].due = '2028-02-29';
  assert.deepEqual(JSON.parse(await files[2].text),expected);
});

test('a fixed deadline stays in the calendar and draft when other sections move', async t => {
  const editor = page(t);
  const {get,enter,w} = editor;
  const files = captureDownloads(w);
  enter('due','2028-03-02');
  enter('due','2028-02-27',1);
  enter('due','2028-02-28',2);
  get('#draft-save').click();
  const original = JSON.parse(await files[0].text);
  get('#meeting-start').click();
  await openDraft(editor,JSON.stringify(original));
  proposeMove(editor,'2028-02-29');
  const billing = get('#move-choices input');
  assert.match(billing.parentElement.textContent,/2028-02-27.*billing/);
  billing.click();
  assert.equal(get('#move-from').textContent,'2028-02-28');
  assert.equal(get('#first-due').value,'');
  assert.equal(get('#apply-move').disabled,true);
  proposeMove(editor,'2028-02-29');
  const preview = get('#move-preview').textContent;
  assert.doesNotMatch(preview,/billing/);
  assert.match(preview,/2028-03-02 → 2028-03-03/);
  assert.equal(get('#draft-review').hidden,false);
  assertUnsaved(editor,false);
  get('#download-dates').click();
  assert.deepEqual((await files[1].text).match(/^DTSTART.+$/gm),
    ['DTSTART;VALUE=DATE:20280227','DTSTART;VALUE=DATE:20280228','DTSTART;VALUE=DATE:20280302']);
  assert.equal(get('#move-preview').textContent,preview);
  get('#apply-move').click();
  assertUnsaved(editor,true);
  assert.equal(get('#draft-review').hidden,true);
  assert.doesNotMatch(get('#meeting-report').textContent,/billing/);
  get('#download-dates').click();
  assert.deepEqual((await files[2].text).match(/^DTSTART.+$/gm),
    ['DTSTART;VALUE=DATE:20280227','DTSTART;VALUE=DATE:20280229','DTSTART;VALUE=DATE:20280303']);
  get('#draft-save').click();
  original.sections[0].due = '2028-03-03';
  original.sections[2].due = '2028-02-29';
  assert.deepEqual(JSON.parse(await files[3].text),original);
});

test('moving onto a fixed deadline warns once, keeps owners private and still allows apply and undo', t => {
  const editor = page(t);
  const {get,enter,w} = editor;
  const warning = get('#move-warning');
  enter('due','2028-03-03');
  enter('due','2028-03-06',1);
  enter('due','2028-03-03',2);
  enter('action','Private renewal details',1);
  for (const box of get('#group-1').parentElement.querySelectorAll('input[type=checkbox]')) box.click();
  proposeMove(editor,'2028-03-06');
  assert.equal(warning.textContent,''); // Billing would move too.
  get('#move-choices input[value="1"]').click();
  const expected = 'New dates overlap fixed deadlines\n2028-03-06 · Handoff: DNS, hosting & billing ownership';
  assert.equal(warning.textContent,expected);
  enter('owner','Studio',1);
  enter('owner','studio',2);
  assert.equal(warning.textContent,expected);
  enter('owner',' Studio ',2);
  assert.equal(warning.textContent,expected + ' · Same owner');
  assert.equal(get('#apply-move').disabled,false);
  const dates = () => [...w.document.querySelectorAll('[name=due]')].map(input => input.value);
  const before = dates();
  get('#apply-move').click();
  assert.deepEqual(dates(),['2028-03-06','2028-03-06','2028-03-06','']);
  assert.equal(warning.textContent,'');
  get('#undo-move').click();
  assert.deepEqual(dates(),before);
});

test('weekday moves recompute fixed overlaps and clear warnings on invalid targets or cancellation', t => {
  const editor = page(t);
  const {get,enter} = editor;
  enter('due','2028-03-02');
  enter('due','2028-03-03',1);
  enter('due','2028-03-06',2);
  enter('due','2028-03-06',3);
  const warning = get('#move-warning');
  proposeMove(editor,'2028-03-03');
  for (const i of [2,3]) get(`#move-choices input[value="${i}"]`).click();
  assert.equal(warning.textContent,'');
  get('#move-weekdays').click();
  assert.match(warning.textContent,/2028-03-06 .*Agency access.*\n2028-03-06 .*Post-launch/);
  proposeMove(editor,'2028-03-04');
  assert.equal(warning.textContent,'');
  proposeMove(editor,'2028-03-03');
  assert.match(warning.textContent,/Agency access/);
  get('#cancel-move').click();
  assert.equal(warning.textContent,'');
});

test('a silent change to a fixed date or owner requires a fresh review before moving', t => {
  const editor = page(t);
  const {get,enter,w} = editor;
  enter('due','2028-03-03');
  enter('owner','Studio');
  enter('due','2028-03-07',1);
  const [transfer,billing] = w.document.querySelectorAll('[name=due]');
  proposeMove(editor,'2028-03-06');
  get('#move-choices input[value="1"]').click();
  billing.value = '2028-03-06';
  get('#apply-move').click();
  assert.equal(transfer.value,'2028-03-03');
  assert.match(get('#date-status').textContent,/Review the dates/);
  proposeMove(editor,'2028-03-06');
  get('#move-choices input[value="1"]').click();
  w.document.querySelectorAll('[name=owner]')[1].value = 'Studio';
  get('#apply-move').click();
  assert.equal(transfer.value,'2028-03-03');
  assert.match(get('#move-warning').textContent,/Same owner/);
  get('#apply-move').click();
  assert.equal(transfer.value,'2028-03-06');
});

test('tied dates can move separately and empty or cancelled selections cannot leak into a new move', t => {
  const editor = page(t);
  const {get,enter,w} = editor;
  enter('due','2028-03-01');
  enter('due','2028-03-01',1);
  proposeMove(editor,'2028-03-04');
  const choices = () => [...w.document.querySelectorAll('#move-choices input')];
  const [transfer,billing] = choices();
  billing.click();
  assert.equal(get('#first-due').value,'2028-03-04');
  assert.doesNotMatch(get('#move-preview').textContent,/billing/);
  transfer.click();
  assert.equal(get('#first-due').disabled,true);
  assert.equal(get('#apply-move').disabled,true);
  assert.match(get('#move-preview').textContent,/at least one/i);
  billing.click();
  assert.equal(get('#first-due').disabled,false);
  assert.equal(get('#first-due').value,'');
  get('#cancel-move').click();
  assert.equal(choices().filter(box => box.checked).length,2);
  proposeMove(editor,'2028-03-04');
  choices()[0].click();
  get('#apply-move').click();
  assert.deepEqual([...w.document.querySelectorAll('[name=due]')].map(input => input.value),
    ['2028-03-01','2028-03-04','','']);
  assert.equal(choices().filter(box => box.checked).length,2);
  choices()[0].click();
  enter('due','',1);
  assert.equal(choices().length,1);
  assert.equal(choices()[0].checked,true);
  assert.equal(get('#first-due').value,'');
});

test('undo restores only moved dates and keeps later edits even after completing a section', async t => {
  const editor = page(t);
  const {get,enter,w,fill} = editor;
  const files = captureDownloads(w);
  fill();
  enter('due','2028-02-28');
  enter('due','2028-02-28',1);
  enter('due','2028-02-29',2);
  get('#meeting-start').click();
  proposeMove(editor,'2028-03-02');
  w.document.querySelectorAll('#move-choices input')[1].click();
  get('#apply-move').click();
  enter('due','2028-03-10',1);
  enter('owner','Design',2);
  enter('action','Send logo',2);
  for (const box of get('#groups section').querySelectorAll('input[type=checkbox]')) box.click();
  get('#draft-save').click();
  const saved = await files[0].text;
  assertUnsaved(editor,false);
  await openDraft(editor,saved);
  assert.equal(get('#draft-review').hidden,false);
  assert.equal(get('#undo-review').hidden,false);
  get('#undo-review').open = true;
  const preview = get('#undo-preview').textContent;
  assert.match(preview,/2028-03-02 → 2028-02-28.*Repository/);
  assert.match(preview,/2028-03-03 → 2028-02-29/);
  assert.doesNotMatch(preview,/billing|Design|Send logo/);
  get('#undo-move').click();
  assert.equal(get('#undo-review').hidden,true);
  assert.equal(get('#undo-preview').textContent,'');
  assert.equal(get('#draft-review').hidden,true);
  assert.equal(w.document.activeElement,get('#date-summary'));
  assertUnsaved(editor,true);
  assert.doesNotMatch(get('#meeting-report').textContent,/2028-03-0[23]/);
  assert.match(get('#markdown').textContent,/2028-02-28/);
  get('#download-dates').click();
  assert.deepEqual((await files[1].text).match(/^DTSTART.+$/gm),
    ['DTSTART;VALUE=DATE:20280229','DTSTART;VALUE=DATE:20280310']);
  get('#draft-save').click();
  const expected = JSON.parse(saved);
  expected.sections[0].due = '2028-02-28';
  expected.sections[2].due = '2028-02-29';
  assert.deepEqual(JSON.parse(await files[2].text),expected);
});

test('only the latest applied move can be undone and a pending proposal is cleared', t => {
  const editor = page(t);
  const {get,enter,w} = editor;
  captureDownloads(w);
  enter('due','2028-01-01');
  proposeMove(editor,'2028-01-02');
  get('#apply-move').click();
  get('#draft-save').click();
  get('#meeting-start').click();
  proposeMove(editor,'2028-01-03');
  get('#apply-move').click();
  proposeMove(editor,'2028-01-04');
  assert.match(get('#undo-preview').textContent,/2028-01-03 → 2028-01-02/);
  get('#undo-move').click();
  assert.equal(get('#apply-move').disabled,true);
  assert.equal(get('#first-due').value,'');
  assert.match(get('#meeting-report').textContent,/No changes/);
  assertUnsaved(editor,false);
  get('#undo-move').click();
  assert.equal(get('[name=due]').value,'2028-01-02');
});

test('manual date changes block the whole move or undo, even without an input event', t => {
  const editor = page(t);
  const {get,enter,w} = editor;
  enter('due','2028-01-01');
  enter('due','2028-01-02',1);
  const [first,second] = w.document.querySelectorAll('[name=due]');
  proposeMove(editor,'2028-01-05');
  second.value = '2028-01-03';
  get('#apply-move').click();
  assert.equal(first.value,'2028-01-01');
  assert.equal(second.value,'2028-01-03');
  assert.equal(get('#undo-review').hidden,true);
  proposeMove(editor,'2028-01-05');
  get('#apply-move').click();
  second.value = '2028-01-09';
  get('#undo-move').click();
  assert.equal(first.value,'2028-01-05');
  assert.equal(second.value,'2028-01-09');
  assert.match(get('#date-status').textContent,/No dates were restored/);
  proposeMove(editor,'2028-02-01');
  get('#apply-move').click();
  enter('due','',1);
  assert.equal(get('#undo-review').hidden,true);
  assert.equal(get('#undo-preview').textContent,'');
});

test('a replacement with identical dates, type change or reset discards undo', async t => {
  const editor = page(t);
  const {get,enter,w} = editor;
  const files = captureDownloads(w);
  function move() {
    enter('due','2028-01-01');
    proposeMove(editor,'2028-01-02');
    get('#apply-move').click();
    assert.equal(get('#undo-review').hidden,false);
  }
  move();
  get('#draft-save').click();
  await openDraft(editor,await files[0].text);
  get('#draft-replace').click();
  assert.equal(get('#undo-review').hidden,true);
  move();
  enter('preset','webapp');
  assert.equal(get('#undo-review').hidden,true);
  move();
  get('#clear').click();
  assert.equal(get('#undo-review').hidden,true);
});

test('moving dates earlier preserves ties and day gaps across daylight saving and year boundaries', t => {
  const editor = page(t);
  const {get,enter,w} = editor;
  enter('due','2028-03-11');
  enter('due','2028-03-13',1);
  enter('due','2028-03-11',3);
  proposeMove(editor,'2027-12-31');
  get('#apply-move').click();
  assert.deepEqual([...w.document.querySelectorAll('[name=due]')].map(input => input.value),
    ['2027-12-31','2028-01-02','','2027-12-31']);
});

test('weekday moves preserve spacing across weekends, update the calendar and undo together', async t => {
  const editor = page(t);
  const {get,enter,w} = editor;
  const files = captureDownloads(w);
  const dates = () => [...w.document.querySelectorAll('[name=due]')].map(input => input.value);
  const original = ['2028-03-10','2028-03-13','2028-03-21','2028-03-10'];
  original.forEach((date,i) => enter('due',date,i));
  proposeMove(editor,'2028-03-13');
  assert.match(get('#move-preview').textContent,/2028-03-13 → 2028-03-16/);
  get('#move-weekdays').click();
  assert.match(get('#move-preview').textContent,/2028-03-13 → 2028-03-14/);
  assert.deepEqual(dates(),original);
  get('#apply-move').click();
  assert.equal(get('#move-weekdays').checked,false);
  assert.deepEqual(dates(),['2028-03-13','2028-03-14','2028-03-22','2028-03-13']);
  get('#download-dates').click();
  assert.deepEqual((await files[0].text).match(/^DTSTART.+$/gm),[
    'DTSTART;VALUE=DATE:20280313','DTSTART;VALUE=DATE:20280313',
    'DTSTART;VALUE=DATE:20280314','DTSTART;VALUE=DATE:20280322',
  ]);
  get('#undo-move').click();
  assert.deepEqual(dates(),original);
});

function setDaysOff({get,w}, dates) {
  const field = get('#move-days-off');
  field.value = dates;
  field.dispatchEvent(new w.Event('input',{bubbles:true}));
}

test('days off preserve working gaps, including closures around a weekend and a fixed overlap', async t => {
  const editor = page(t);
  const {get,enter,w} = editor;
  const files = captureDownloads(w);
  const original = ['2028-03-10','2028-03-15','2028-03-22',''];
  original.forEach((date,i) => enter('due',date,i));
  const dates = () => [...w.document.querySelectorAll('[name=due]')].map(input => input.value);
  proposeMove(editor,'2028-03-16');
  get('#move-choices input[value="2"]').click();
  assert.equal(get('#days-off-options').hidden,true);
  get('#move-weekdays').click();
  assert.equal(get('#days-off-options').hidden,false);
  // Two working days after Thursday, skipping Friday and Monday.
  setDaysOff(editor,'2028-03-20, 2028-03-13\n2028-03-17, 2028-03-18, 2028-03-17');
  assert.match(get('#move-preview').textContent,/2028-03-15 → 2028-03-22/);
  assert.match(get('#move-warning').textContent,/overlap fixed deadlines\n2028-03-22/);
  assert.deepEqual(dates(),original);
  get('#apply-move').click();
  assert.deepEqual(dates(),['2028-03-16','2028-03-22','2028-03-22','']);
  assert.equal(get('#move-days-off').value,'');
  get('#download-dates').click();
  assert.deepEqual((await files[0].text).match(/^DTSTART.+$/gm),[
    'DTSTART;VALUE=DATE:20280316','DTSTART;VALUE=DATE:20280322','DTSTART;VALUE=DATE:20280322',
  ]);
  get('#draft-save').click();
  assert.doesNotMatch(await files[1].text,/2028-03-(13|17|18|20)/);
  get('#undo-move').click();
  assert.deepEqual(dates(),original);
});

test('days off validate the original and target dates and apply only to weekday moves', t => {
  const editor = page(t);
  const {get,enter} = editor;
  enter('due','2028-03-06');
  enter('due','2028-03-07',1);
  proposeMove(editor,'2028-02-28');
  get('#move-weekdays').click();
  for (const [date,problem] of [
    ['2028-02-29, 2028-02-30',/YYYY-MM-DD/],
    ['2028-03-07',/Uncheck deadlines on 2028-03-07/],
    ['2028-02-28',/outside your days off/],
  ]) {
    setDaysOff(editor,date);
    assert.equal(get('#apply-move').disabled,true);
    assert.match(get('#move-preview').textContent,problem);
  }
  setDaysOff(editor,'2028-02-29');
  assert.match(get('#move-preview').textContent,/2028-03-07 → 2028-03-01/);
  get('#move-weekdays').click();
  assert.equal(get('#days-off-options').hidden,true);
  assert.match(get('#move-preview').textContent,/2028-03-07 → 2028-02-29/);
  get('#cancel-move').click();
  assert.equal(get('#move-days-off').value,'');
});

test('a day off added after preview requires a fresh review before applying', t => {
  const editor = page(t);
  const {get,enter} = editor;
  enter('due','2028-03-10');
  enter('due','2028-03-13',1);
  proposeMove(editor,'2028-03-13');
  get('#move-weekdays').click();
  get('#move-days-off').value = '2028-03-14';
  get('#apply-move').click();
  assert.match(get('#date-status').textContent,/preview changed/);
  assert.equal(get('[name=due]').value,'2028-03-10');
  assert.match(get('#move-preview').textContent,/2028-03-13 → 2028-03-15/);
});

test('weekday moves can go earlier across a year and leave a weekend deadline fixed', t => {
  const editor = page(t);
  const {get,enter,w} = editor;
  enter('due','2028-01-03');
  enter('due','2028-01-04',1);
  enter('due','2028-01-08',2);
  proposeMove(editor,'2027-12-31');
  get('#move-weekdays').click();
  assert.equal(get('#apply-move').disabled,true);
  assert.match(get('#move-preview').textContent,/Uncheck weekend/);
  assert.match(get('#move-choices label:last-child').textContent,/2028-01-08 \(weekend\)/);
  get('#move-choices label:last-child input').click();
  assert.equal(get('#apply-move').disabled,false);
  get('#apply-move').click();
  assert.deepEqual([...w.document.querySelectorAll('[name=due]')].map(input => input.value),
    ['2027-12-31','2028-01-03','2028-01-08','']);
});

test('weekday moves reject weekend targets and overflow without changing any dates', t => {
  const editor = page(t);
  const {get,enter} = editor;
  enter('due','2028-02-28');
  enter('due','2028-02-29',1);
  const before = get('#dates').textContent;
  proposeMove(editor,'2028-03-03');
  get('#move-weekdays').click();
  assert.match(get('#move-preview').textContent,/2028-02-29 → 2028-03-06/);
  for (const date of ['2028-03-04','2028-03-05','9999-12-31']) {
    proposeMove(editor,date);
    assert.equal(get('#apply-move').disabled,true);
    assert.match(get('#move-preview').textContent,date === '9999-12-31' ? /9999-12-31/ : /Monday through Friday/);
    get('#apply-move').click();
    assert.equal(get('#dates').textContent,before);
  }
  get('#cancel-move').click();
  assert.equal(get('#move-weekdays').checked,false);
  proposeMove(editor,'2028-03-03');
  assert.match(get('#move-preview').textContent,/2028-02-29 → 2028-03-04/);
});

test('invalid, unchanged or stale date proposals cannot move any deadline', t => {
  const editor = page(t);
  const {get,enter} = editor;
  assert.equal(get('#move-dates').hidden,true);
  enter('due','2028-01-01');
  enter('due','2028-01-03',1);
  const dates = get('#dates').textContent;
  for (const date of ['','2028-01-01','9999-12-30']) {
    proposeMove(editor,date);
    assert.equal(get('#apply-move').disabled,true);
    get('#apply-move').click();
    assert.equal(get('#dates').textContent,dates);
  }
  assert.match(get('#move-preview').textContent,/9999-12-31/);
  enter('due','10000-01-01',2);
  proposeMove(editor,'2028-01-02');
  assert.equal(get('#apply-move').disabled,true);
  assert.match(get('#move-preview').textContent,/invalid due dates/);
  enter('due','',2);
  proposeMove(editor,'2028-01-02');
  assert.equal(get('#apply-move').disabled,false);
  enter('due','2028-01-05',1);
  assert.equal(get('#apply-move').disabled,true);
  assert.equal(get('#move-preview').textContent,'');
  proposeMove(editor,'2028-01-02');
  get('#clear').click();
  assert.equal(get('#move-dates').hidden,true);
  assert.equal(get('#first-due').value,'');
});

test('calendar exports dated open sections in order without free text or invitations', async t => {
  const {get,enter,w,fill} = page(t);
  const files = captureDownloads(w);
  fill();
  enter('contact','Private desk');
  enter('warranty','Extended coverage');
  enter('owner','Design lead');
  enter('action','Send logo');
  enter('due','2028-03-01');
  const billing = get('#group-1').parentElement.querySelector('[name=due]');
  billing.value = '2028-02-29';
  billing.dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.equal(get('#dates').textContent,
    '2028-02-29  Handoff: DNS, hosting & billing ownership\n2028-03-01  Handoff: Repository & asset transfer');
  assert.equal(files.length,0);
  get('#download-dates').click();
  assert.equal(files[0].name,'handoff-dates.ics');
  assert.equal(files[0].type,'text/calendar;charset=utf-8');
  const text = await files[0].text;
  assert.ok(text.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(text.endsWith('END:VEVENT\r\nEND:VCALENDAR\r\n'));
  const lines = text.split('\r\n');
  assert.ok(lines.every(line => !/[\r\n]/.test(line) && Buffer.byteLength(line) <= 75));
  assert.equal(lines.filter(line => line === 'BEGIN:VEVENT').length,2);
  assert.equal(lines.filter(line => /^DTSTAMP:\d{8}T\d{6}Z$/.test(line)).length,2);
  assert.deepEqual(lines.filter(line => line.startsWith('DTSTART')),[
    'DTSTART;VALUE=DATE:20280229','DTSTART;VALUE=DATE:20280301']);
  assert.deepEqual(lines.filter(line => line.startsWith('SUMMARY')),[
    'SUMMARY:Handoff: DNS\\, hosting & billing ownership','SUMMARY:Handoff: Repository & asset transfer']);
  assert.doesNotMatch(text,/Acme Bakery|Northwind Studio|Site refresh|Private desk|Extended coverage|Design lead|Send logo|ATTENDEE|ORGANIZER|VALARM|METHOD/);
  assert.match(get('#date-status').textContent,/download requested/);
  const ids = lines.filter(line => line.startsWith('UID:'));
  assert.equal(new Set(ids).size,2);
  billing.value = '';
  enter('due','2028-04-01');
  get('#download-dates').click();
  const revised = await files[1].text;
  assert.deepEqual(revised.match(/^UID:.+$/gm),[ids[1]]);
  assert.match(revised,/DATE:20280401/);
  for (const reset of [() => enter('preset','webapp'), () => get('#clear').click()]) {
    reset();
    assert.equal(get('#dates').textContent,'');
    assert.equal(get('#date-status').textContent,'');
    assert.equal(get('#download-dates').disabled,true);
    enter('due','2028-04-01');
    get('#download-dates').click();
    assert.ok(!(await files.at(-1).text).includes(ids[1]));
  }
});
test('calendar omits impossible or malformed dates without moving them to another day', () => {
  const kit = createKit();
  for (const due of ['2027-02-29','2027-13-01','2027-04-31','0000-01-01','10000-01-01','2027-01-01\nExtra']) {
    assert.deepEqual(kit.deadlines('website',new Set(),[{due}]),[]);
  }
});
test('clearing required inputs or resetting removes stale output', t => {
  const {get,fill,enter} = page(t);
  fill();
  enter('client','  ');
  assert.equal(get('#preview').value,'');
  assert.equal(get('#markdown').textContent,'');
  assert.equal(get('[data-copy="message"]').disabled,true);
  fill();
  get('#groups input').click();
  get('#clear').click();
  assert.equal(get('#progress').value,0);
  assert.equal(get('[name=agency]').value,'');
  assert.equal(get('#markdown').textContent,'');
  assert.equal(get('#download').disabled,true);
});

function openDraft({get,w}, text) {
  const picker = get('#draft-file');
  const file = new w.File([text],'draft.json',{type:'application/json'});
  Object.defineProperty(picker,'files',{configurable:true,value:[file]});
  // Wait for the real FileReader, including the synchronous size rejection path.
  const read = w.FileReader.prototype.readAsText;
  let done = Promise.resolve();
  w.FileReader.prototype.readAsText = function(...args) {
    done = new Promise(resolve => this.addEventListener('loadend',resolve));
    return read.apply(this,args);
  };
  picker.dispatchEvent(new w.Event('change',{bubbles:true}));
  w.FileReader.prototype.readAsText = read;
  return done;
}

test('CLI draft bundle and handout match the page download including checks and filtered-out follow-ups', async t => {
  const {get,enter,filterWork,fill,w} = page(t);
  const files = captureDownloads(w);
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'snapshot.json'), out = join(dir,'handoff.md');
  fill();
  enter('preset','webapp');
  enter('project','   ');
  enter('warranty','Two weeks');
  enter('contact','Support desk');
  enter('owner','Design');
  enter('owner','   ',1);
  enter('owner','Operations',3);
  enter('action','Send <report> & [notes]',3);
  enter('due','2028-02-29',3);
  get('[value="0-1"]').click();
  get('[value="3-2"]').click();
  filterWork('Owner · Design');
  get('#draft-save').click();
  get('#download').click();
  get('#handout').click();
  const text = await files[0].text;
  writeFileSync(path,text);
  const result = spawnSync(process.execPath,['dist/cli.js','bundle','--draft',path,'--out',out],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stdout,`Wrote ${out}\n`);
  assert.equal(result.stderr,'');
  assert.equal(readFileSync(path,'utf8'),text);
  const markdown = readFileSync(out,'utf8');
  assert.equal(markdown,await files[1].text);
  assert.match(markdown,/^# Web app — project handoff/);
  assert.equal(markdown.match(/^- \[x\]/gm).length,2);
  assert.match(markdown,/Operations[\s\S]*2028-02-29[\s\S]*Send &lt;report&gt; &amp;/);

  const printable = join(dir,'handoff.html');
  const handout = spawnSync(process.execPath,['dist/cli.js','handout','--draft',path,'--out',printable],{encoding:'utf8'});
  assert.equal(handout.status,0,handout.stderr);
  assert.equal(handout.stdout,`Wrote ${printable}\n`);
  const html = readFileSync(printable,'utf8');
  assert.equal(html,await files[2].text);
  const doc = new w.DOMParser().parseFromString(html,'text/html');
  assert.equal(doc.querySelector('h1').textContent,'Web app');
  assert.equal(doc.querySelectorAll('li').length,12);
  assert.deepEqual([...doc.querySelectorAll('li b')].map(el => el.textContent),
    Array.from({length:12},(_,i) => i === 1 || i === 11 ? 'Confirmed' : 'Open'));
  assert.match(doc.body.textContent,/Operations.*2028-02-29.*Send <report> & \[notes\]/);
  assert.match(doc.body.textContent,/Two weeks[\s\S]*Support desk/);
});

test('the work cutoff includes earlier and same-day tasks and never widens an incomplete selection', t => {
  const {get,enter,filterWork,fill,w} = page(t);
  fill();
  enter('due','2028-02-28');
  enter('due','2028-02-29',1);
  enter('due','2028-03-01',2);
  enter('owner','Design',1);
  const otherOutputs = () => ['#markdown','#dates','#update'].map(id => get(id).textContent);
  const original = otherOutputs();
  const work = get('#work'), copy = get('[data-copy=work]');
  const change = (selector,value) => {
    get(selector).value = value;
    get(selector).dispatchEvent(new w.Event('input',{bubbles:true}));
  };
  assert.equal(get('#work-cutoff').hidden,true);
  change('#work-deadline','by');
  assert.equal(get('#work-cutoff').hidden,false);
  assert.equal(copy.disabled,true);
  assert.match(get('#work-empty').textContent,/valid deadline/);
  change('#work-due-by','2028-02-29');
  assert.equal(copy.disabled,false);
  assert.match(work.textContent,/Repository[\s\S]*DNS/);
  assert.doesNotMatch(work.textContent,/Agency access|Post-launch/);
  assert.deepEqual(otherOutputs(),original);
  filterWork('Owner · Design');
  assert.match(work.textContent,/DNS/);
  assert.doesNotMatch(work.textContent,/Repository/);
  change('#work-due-by','');
  assert.equal(work.textContent,'');
  assert.equal(copy.disabled,true);
  change('#work-deadline','undated');
  assert.equal(get('#work-cutoff').hidden,true);
  assert.match(get('#work-empty').textContent,/No open work for this selection/);
  enter('due','',1);
  assert.match(work.textContent,/DNS/);
  assert.doesNotMatch(work.textContent,/Post-launch/);
  enter('owner','New team',1);
  assert.equal(copy.disabled,true);
  assert.match(get('#work-empty').textContent,/Choose who to include/);
});

test('open work includes both date limits, blocks incomplete ranges and ignores hidden limits', async t => {
  const {get,enter,w} = page(t);
  const files = captureDownloads(w);
  for (const [i,date] of ['2028-02-28','2028-02-29','2028-03-01','2028-03-02'].entries()) enter('due',date,i);
  const calendar = get('#dates').textContent;
  const change = (id,value) => {
    get(id).value = value;
    get(id).dispatchEvent(new w.Event('input',{bubbles:true}));
  };
  const work = get('#work'), copy = get('[data-copy=work]'), print = get('#print-work');
  function blocked(reason) {
    assert.match(get('#work-empty').textContent,reason);
    assert.equal(work.textContent,'');
    assert.equal(copy.disabled,true);
    assert.equal(print.disabled,true);
  }
  assert.equal(get('#work-start').hidden,true);
  change('#work-deadline','range');
  assert.equal(get('#work-start').hidden,false);
  change('#work-due-from','2028-02-29');
  blocked(/both dates/);
  change('#work-due-by','2028-02-28');
  blocked(/on or after/);
  change('#work-due-by','2028-03-01');
  assert.equal(copy.disabled,false);
  assert.match(work.textContent,/DNS[\s\S]*Agency access/);
  assert.doesNotMatch(work.textContent,/Repository|Post-launch/);
  print.click();
  const sheet = await files[0].text;
  assert.match(sheet,/2028-02-29[\s\S]*2028-03-01/);
  assert.doesNotMatch(sheet,/2028-02-28|2028-03-02/);
  change('#work-due-from','');
  blocked(/both dates/);
  change('#work-due-from','2028-03-01');
  assert.match(work.textContent,/Agency access/);
  assert.doesNotMatch(work.textContent,/DNS|Post-launch/);
  change('#work-deadline','from');
  assert.equal(get('#work-cutoff').hidden,true);
  assert.match(work.textContent,/Agency access[\s\S]*Post-launch/);
  assert.doesNotMatch(work.textContent,/Repository|DNS/);
  change('#work-deadline','by');
  assert.equal(get('#work-start').hidden,true);
  assert.match(work.textContent,/Repository[\s\S]*DNS[\s\S]*Agency access/);
  assert.doesNotMatch(work.textContent,/Post-launch/);
  assert.equal(get('#dates').textContent,calendar);
});

test('the recap filter never falls back to older work when tracking stops or edits are undone', t => {
  const {get,enter,w} = page(t);
  const work = get('#work'), copy = get('[data-copy=work]');
  const copied = [];
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>copied.push(text)}});
  get('[value="0-0"]').click();
  enter('action','Older note');
  enter('action','Resolved note',1);
  get('#work-since').click();
  assert.equal(copy.disabled,true);
  assert.match(get('#work-empty').textContent,/Start or resume/);
  get('#meeting-start').click();
  enter('owner','Design');
  enter('due','2028-03-01');
  enter('action','  Older note  ');
  enter('action','',1);
  assert.equal(work.textContent,'');
  assert.equal(copy.disabled,true);
  assert.match(get('#work-empty').textContent,/No reopened checks/);
  get('[value="0-0"]').click();
  const transfer = createKit().sections('website')[0];
  const expected = [transfer.title,'- ' + transfer.items[0],'Owner: Design','Due: 2028-03-01'].join('\n');
  assert.equal(work.textContent,expected);
  copy.click();
  assert.deepEqual(copied,[expected]);
  get('[value="0-0"]').click();
  assert.equal(work.textContent,'');
  enter('action','Request new files',1);
  assert.match(work.textContent,/DNS.*\n- Request new files$/);
  get('#meeting-stop').click();
  assert.equal(work.textContent,'');
  assert.equal(copy.disabled,true);
  get('#work-since').click();
  assert.match(work.textContent,/Older note/);
});

test('reassigned sections include outstanding work once and follow the current owner', t => {
  const {get,enter,filterWork} = page(t);
  const work = get('#work'), toggle = get('#work-reassigned');
  const transfer = createKit().sections('website')[0];
  enter('owner','Production');
  enter('action','Send logo');
  enter('owner','Design',1);
  enter('owner','Design',2);
  enter('action','Confirm support dates',3);
  for (const box of get('#group-3').parentElement.querySelectorAll('input[type=checkbox]')) box.click();
  get('[value="0-0"]').click();
  get('[value="0-1"]').click();
  get('#meeting-start').click();
  enter('owner','Design');
  enter('owner','  Design  ',1);
  enter('due','2028-02-29',1);
  enter('owner','',2);
  get('[value="0-0"]').click();
  filterWork('Owner · Design');
  assert.equal(get('#work-reassigned-option').hidden,true);
  get('#work-since').click();
  assert.equal(get('#work-reassigned-option').hidden,false);
  assert.equal(toggle.checked,false);
  assert.equal(work.textContent,[transfer.title,'- ' + transfer.items[0],'Owner: Design'].join('\n'));
  toggle.click();
  assert.equal(work.textContent,[transfer.title,'- ' + transfer.items[0],'- ' + transfer.items[2],
    '- Send logo','Owner: Design'].join('\n'));
  filterWork('Unassigned sections');
  assert.match(work.textContent,/^Agency access/);
  assert.doesNotMatch(work.textContent,/Design|Post-launch|Send logo/);
  enter('owner','Design',2);
  assert.equal(get('[data-copy=work]').disabled,true);
  assert.match(get('#work-empty').textContent,/reassigned/);
  enter('owner','design',2);
  filterWork('Owner · design');
  assert.match(work.textContent,/^Agency access/);
  enter('owner','Support',3);
  filterWork('Owner · Support');
  assert.equal(work.textContent,'Post-launch support & warranty\n- Confirm support dates\nOwner: Support');
  enter('action','',3);
  assert.equal(work.textContent,'');
  enter('action','Confirm support dates',3);
  get('#meeting-stop').click();
  assert.equal(work.textContent,'');
  assert.equal(get('[data-copy=work]').disabled,true);
  get('#work-since').click();
  assert.equal(toggle.checked,false);
  assert.equal(get('#work-reassigned-option').hidden,true);
});

test('work --since matches the earlier-draft preview with current team, deadline and privacy filters', async t => {
  const editor = page(t);
  const {get,fill,enter,filterWork,w} = editor;
  const files = captureDownloads(w);
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const before = join(dir,'before.json'), after = join(dir,'after.json'), out = join(dir,'ticket.md');
  fill();
  get('[value="0-0"]').click();
  enter('action','Old note');
  for (const box of get('#group-1').parentElement.querySelectorAll('input[type=checkbox]')) box.click();
  get('#draft-save').click();
  const first = await files[0].text;
  writeFileSync(before,first);
  get('[value="0-0"]').click();
  for (let i=0; i<4; i++) {
    enter('owner',i === 2 ? 'Other team' : 'Design',i);
    enter('due',i === 3 ? '2028-03-01' : '2028-02-29',i);
    enter('action','New note ' + i,i);
  }
  get('#draft-save').click();
  writeFileSync(after,await files[1].text);
  await openDraft(editor,first);
  get('#draft-track').click();
  get('#work-since').click();
  assert.match(get('#work').textContent,/New note 0/);
  assert.doesNotMatch(get('#work').textContent,/Old note/);
  get('#work-format').value = 'markdown';
  get('#work-deadline').value = 'by';
  get('#work-due-by').value = '2028-02-29';
  filterWork('Owner · Design');
  get('#work-omit').click();
  function exportTicket(path,...options) {
    const result = spawnSync(process.execPath,['dist/cli.js','work','--draft',after,'--since',before,
      '--owner','Design','--due-by','2028-02-29','--format','markdown','--omit-owners-and-notes',
      ...options,'--out',path],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    const text = readFileSync(path,'utf8');
    assert.equal(text,get('#work').textContent + '\n');
    assert.doesNotMatch(text,/Design|note|Agency access|Post-launch/);
    return text;
  }
  const ticket = exportTicket(out);
  assert.equal(ticket.match(/^- \[ \]/gm).length,3);
  assert.equal(ticket.match(/Review open items privately/g).length,2);
  assert.match(ticket,/licensed media[\s\S]*DNS/);
  get('#work-reassigned').click();
  const expandedTicket = exportTicket(join(dir,'expanded.md'),'--include-reassigned');
  assert.equal(expandedTicket.match(/^- \[ \]/gm).length,5);
  assert.equal(expandedTicket.match(/Review open items privately/g).length,2);
  get('#print-work').click();
  const sheet = join(dir,'work.html');
  const result = spawnSync(process.execPath,['dist/cli.js','work','--draft',after,'--since',before,
    '--include-reassigned','--owner','Design','--due-by','2028-02-29','--omit-owners-and-notes',
    '--format','html','--out',sheet],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stdout,`Wrote ${sheet}\n`);
  const html = await files[2].text;
  assert.equal(readFileSync(sheet,'utf8'),html);
  assert.doesNotMatch(html,/Design|note|Other team|Agency access|Post-launch|Acme|Northwind|Site refresh/);
  assert.equal(html.match(/<li>/g).length,5);
  assert.equal(html.match(/Review open items privately/g).length,2);
  assert.equal(html.match(/2028-02-29/g).length,2);
  enter('project','Different project');
  assert.equal(get('#work').textContent,'');
  assert.equal(get('#print-work').disabled,true);
  assert.equal(get('[data-copy=work]').disabled,true);
  enter('project','Site refresh');
  assert.equal(get('#work').textContent + '\n',expandedTicket);
  get('#clear').click();
  assert.equal(get('#work-since').checked,false);
  assert.equal(get('#work-reassigned').checked,false);
});

test('CLI work matches offline previews for all, named and unassigned sections', async t => {
  const {get,enter,filterWork,w} = page(t);
  const files = captureDownloads(w);
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'draft.json');
  enter('preset','retainer');
  enter('contact','Private contact');
  enter('owner','  Design team  ');
  enter('action','Send <logo> to @studio for #42');
  enter('due','2028-02-29');
  enter('owner','Finance',1);
  enter('due','2028-02-28',1);
  enter('owner','  ',2);
  enter('owner','Design team',3);
  for (const box of get('#group-0').parentElement.querySelectorAll('input[type=checkbox]')) box.click();
  filterWork('Owner · Design team');
  get('#draft-save').click();
  const text = await files[0].text;
  writeFileSync(path,text);
  function exportWork(name,...args) {
    const out = join(dir,name);
    const result = spawnSync(process.execPath,['dist/cli.js','work','--draft',path,...args,'--out',out],
      {encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    assert.equal(result.stdout,`Wrote ${out}\n`);
    assert.equal(result.stderr,'');
    const list = readFileSync(out,'utf8');
    assert.equal(list,get('#work').textContent + '\n');
    assert.doesNotMatch(list,/Private contact/);
    return list;
  }
  get('#work-format').value = 'markdown';
  get('#work-format').dispatchEvent(new w.Event('change',{bubbles:true}));
  const team = exportWork('team.md','--owner',' Design team ','--format','markdown');
  assert.match(team,/Follow-up: Send &lt;logo&gt; to &#64;studio for &#35;42/);
  assert.doesNotMatch(team,/Finance|final report/);
  get('#work-omit').click();
  const shared = exportWork('shared.md','--owner','Design team','--format','markdown','--omit-owners-and-notes');
  assert.match(shared,/\*\*Due:\*\* 2028-02-29\n\n- \[ \] Follow-up: Review open items privately/);
  assert.match(shared,/- \[ \] Agree who handles open tickets/);
  assert.doesNotMatch(shared,/Design team|Finance|logo|studio|DNS|credential rotation/i);
  const copied = [];
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>copied.push(text)}});
  get('[data-copy="work"]').click();
  assert.equal(copied[0] + '\n',shared);
  filterWork('Unassigned sections');
  const unassigned = exportWork('shared-unassigned.md','--unassigned','--omit-owners-and-notes','--format','markdown');
  assert.match(unassigned,/credential rotation/);
  assert.doesNotMatch(unassigned,/Review open items privately|Due:|Owner:/);
  get('#work-omit').click();
  exportWork('unassigned.md','--unassigned','--format','markdown');
  get('#work-format').value = 'text';
  filterWork('All sections');
  assert.match(exportWork('all.txt'),/Owner: Finance/);
  get('#work-omit').click();
  const plain = exportWork('shared.txt','--omit-owners-and-notes');
  assert.match(plain,/- Review open items privately\nDue: 2028-02-29/);
  assert.doesNotMatch(plain,/Design team|Finance|logo|studio|Owner:/i);
  get('#work-deadline').value = 'by';
  get('#work-due-by').value = '2028-02-29';
  get('#work-format').value = 'markdown';
  filterWork('Owner · Design team');
  const due = exportWork('due.md','--owner','Design team','--due-by','2028-02-29','--format','markdown','--omit-owners-and-notes');
  assert.match(due,/2028-02-29[\s\S]*Review open items privately/);
  assert.doesNotMatch(due,/Design team|logo|DNS|Agency access|Post-launch/);
  get('#work-deadline').value = 'range';
  get('#work-due-from').value = '2028-02-29';
  filterWork('All sections');
  assert.equal(exportWork('day.md','--due-from','2028-02-29','--due-by','2028-02-29',
    '--format','markdown','--omit-owners-and-notes'),due);
  get('#work-deadline').value = 'from';
  get('#work-format').value = 'text';
  filterWork('Owner · Design team');
  assert.equal(exportWork('later.txt','--due-from','2028-02-29','--owner','Design team','--omit-owners-and-notes'),
    'Repository & asset transfer\n- Review open items privately\nDue: 2028-02-29\n');
  get('#work-deadline').value = 'undated';
  get('#work-omit').click();
  filterWork('Unassigned sections');
  const undated = exportWork('undated.txt','--unassigned','--undated');
  assert.match(undated,/Agency access/);
  assert.doesNotMatch(undated,/Post-launch|Due:/);
  filterWork('All sections');
  assert.doesNotMatch(exportWork('missing.txt','--undated'),/Repository|DNS/);
  assert.equal(get('#draft-unsaved').hidden,true);
  assert.equal(readFileSync(path,'utf8'),text);
});

test('CLI status matches a saved page across owner filters and reporting dates', async t => {
  const {get,enter,filterWork,fill,w} = page(t);
  const files = captureDownloads(w);
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'draft.json');
  const out = join(dir,'report.txt');
  const status = (...args) => spawnSync(process.execPath,['dist/cli.js','status','--draft',path,...args],
    {encoding:'utf8',env:{...process.env,TZ:'America/Los_Angeles'}});
  fill();
  enter('preset','retainer');
  enter('owner','Design');
  enter('action','Send sample logo');
  enter('due','2028-02-28');
  enter('due','2028-02-29',3);
  for (const box of w.document.querySelectorAll('#groups input[type=checkbox]')) {
    if (box.value !== '3-2') box.checked = true;
  }
  filterWork('Owner · Design');
  get('#draft-save').click();
  const text = await files[0].text;
  writeFileSync(path,text);
  const asOf = ['--as-of','2028-02-29'];
  const expected = [
    'Handoff status · 2028-02-29',
    '11 of 12 checks confirmed',
    '- Overdue (2028-02-28) · Repository & asset transfer · Open items',
    '- Due today · Post-launch support & warranty · 1 unchecked · Needs owner',
    '',
  ].join('\n');
  const result = status(...asOf);
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stdout,expected);
  assert.equal(result.stderr,'');
  const pageDate = get('#update').textContent.split('\n')[0].split(' · ')[1];
  assert.equal(status('--as-of',pageDate).stdout,get('#update').textContent + '\n');
  assert.equal(status(...asOf,'--out',out).status,0);
  assert.equal(readFileSync(out,'utf8'),expected);
  assert.equal(status('--out',path).status,2);
  assert.equal(readFileSync(path,'utf8'),text);
  for (const day of ['2027-02-29','2028-2-29','2028-02-29T00:00:00Z']) {
    const invalid = status('--as-of',day);
    assert.equal(invalid.status,2);
    assert.equal(invalid.stdout,'');
    assert.match(invalid.stderr,/YYYY-MM-DD/);
  }
  get('[value="3-2"]').click();
  get('#draft-save').click();
  writeFileSync(path,await files[1].text);
  assert.match(status().stdout,/12 of 12 checks confirmed\n- .*Repository & asset transfer · Open items\n$/);
  enter('action','');
  get('#draft-save').click();
  writeFileSync(path,await files[2].text);
  assert.match(status().stdout,/12 of 12 checks confirmed\nNo open work\n$/);

  const revised = JSON.parse(text);
  revised.sections[0].items[0].text = 'Changed task wording';
  writeFileSync(path,JSON.stringify(revised));
  assert.equal(status().status,2);
  // Padding keeps the JSON valid so only the byte limit can reject it.
  writeFileSync(path,text + ' '.repeat(1024 * 1024 - Buffer.byteLength(text)));
  assert.equal(status(...asOf).stdout,expected);
  writeFileSync(path,' ',{flag:'a'});
  assert.equal(status().status,2);
});

test('meeting recap matches CLI compare for swapped checks and private fields across all owners', async t => {
  const {get,enter,filterWork,fill,w} = page(t);
  const copied = [];
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>copied.push(text)}});
  const files = captureDownloads(w);
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const before = join(dir,'sample-before.json'), after = join(dir,'sample-after.json');
  const out = join(dir,'changes.txt');
  const compare = (a,b,...args) => spawnSync(process.execPath,
    ['dist/cli.js','compare','--before',a,'--after',b,...args],{encoding:'utf8'});
  fill();
  enter('owner','Design');
  enter('owner','Operations',1);
  enter('action','Private note',1);
  enter('due','2028-02-29',1);
  enter('due','2028-03-01',2);
  get('[value="0-0"]').click();
  filterWork('Owner · Design');
  get('#draft-save').click();
  const first = await files[0].text;
  writeFileSync(before,first);
  get('#meeting-start').click();
  assert.equal(get('#meeting-report').textContent,'Handoff changes\nNo changes');
  get('[value="0-0"]').click();
  get('[value="1-2"]').click();
  enter('contact','Private contact');
  enter('owner','Finance',1);
  enter('action','',1);
  enter('due','2028-03-01',1);
  enter('due','',2);
  get('#draft-save').click();
  const second = await files[1].text;
  writeFileSync(after,second);
  const groups = createKit().sections('website');
  const expected = [
    'Handoff changes',
    'Checks · 1 newly confirmed · 1 reopened',
    '', 'Project details',
    '- Added support contact',
    '', groups[0].title,
    '- Reopened · ' + groups[0].items[0],
    '', groups[1].title,
    '- Confirmed · ' + groups[1].items[2],
    '- Changed owner',
    '- Cleared open items',
    '- Due date · 2028-02-29 → 2028-03-01',
    '', groups[2].title,
    '- Due date · 2028-03-01 → None',
    '',
  ].join('\n');
  const result = compare(before,after);
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stderr,'');
  assert.equal(result.stdout,expected);
  assert.equal(get('#meeting-report').textContent + '\n',expected);
  get('#copy-changes').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(copied,[expected.trimEnd()]);
  assert.equal(get('#meeting-status').textContent,'Changes copied.');
  assert.equal(compare(before,after,'--out',out).status,0);
  assert.equal(readFileSync(out,'utf8'),expected);
  assert.equal(compare(before,after,'--out',before).status,2);
  assert.equal(readFileSync(before,'utf8'),first);
  assert.equal(readFileSync(after,'utf8'),second);
  assert.equal(compare(before,before).stdout,'Handoff changes\nNo changes\n');
  assert.match(compare(after,before).stdout,/Cleared support contact[\s\S]*Added open items[\s\S]*None → 2028-03-01/);

  // Recreate the same recap in a new session, with the latest file open first.
  const next = page(t);
  await openDraft(next,second);
  next.get('#draft-replace').click();
  next.filterWork('Owner · Design');
  const markdown = next.get('#markdown').textContent;
  await openDraft(next,first);
  next.get('#draft-track').click();
  assert.equal(next.get('#draft-review').hidden,true);
  assert.equal(next.get('#meeting').open,true);
  assert.equal(next.get('#meeting-report').textContent,expected.trimEnd());
  assert.equal(next.get('#markdown').textContent,markdown);
  assert.equal(next.get('#work-owner').value,'owner:Design');
  assertUnsaved(next,false);
  next.get('#copy-changes').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(next.w.getSelection().toString(),expected.trimEnd());
});

test('an earlier draft can track unsaved edits but pauses when the project no longer matches', async t => {
  const editor = page(t);
  const {get,fill,enter,w} = editor;
  const files = captureDownloads(w);
  fill();
  get('#draft-save').click();
  const first = await files[0].text;
  enter('action','Private reminder');
  await openDraft(editor,first);
  assert.equal(get('#draft-additions').hidden,true);
  assert.equal(get('#draft-recap').hidden,false);
  get('#draft-track').click();
  const report = get('#meeting-report'), copy = get('#copy-changes');
  assert.match(report.textContent,/Added open items/);
  assert.doesNotMatch(report.textContent,/Private reminder/);
  assertUnsaved(editor,true);
  get('#groups input').click();
  get('#draft-save').click();
  assertUnsaved(editor,false);
  assert.match(report.textContent,/1 newly confirmed/);
  enter('project','Another project');
  assert.equal(report.textContent,'');
  assert.equal(copy.disabled,true);
  assert.match(get('#meeting-status').textContent,/Restore the matching/);
  enter('project','Site refresh');
  assert.equal(copy.disabled,false);
  assert.match(report.textContent,/1 newly confirmed/);
  enter('action','');
  get('#groups input').click();
  assert.equal(report.textContent,'Handoff changes\nNo changes');
  assertUnsaved(editor,true);
  get('#clear').click();
  assert.equal(report.textContent,'');
  assert.equal(get('#meeting-start').hidden,false);
});

test('calendar recap copies only event changes, pauses for invalid dates and resets on stop', async t => {
  const {get,enter,filterWork,w} = page(t);
  const copied = [];
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>copied.push(text)}});
  const view = get('#meeting-view'), report = get('#meeting-report');
  assert.equal(get('#meeting-options').hidden,true);
  enter('owner','Private team');
  enter('due','2028-02-29');
  filterWork('Owner · Private team');
  get('#meeting-start').click();
  assert.equal(get('#meeting-options').hidden,false);
  enter('action','Private delivery');
  enter('due','');
  enter('due','2028-03-01',1);
  assert.match(report.textContent,/Added open items/);
  view.value = 'calendar';
  view.dispatchEvent(new w.Event('change',{bubbles:true}));
  const expected = [
    'Handoff calendar changes',
    '- Remove · 2028-02-29 · Handoff: Repository & asset transfer',
    '- Add · 2028-03-01 · Handoff: DNS, hosting & billing ownership',
  ].join('\n');
  assert.equal(report.textContent,expected);
  get('#copy-changes').click();
  assert.deepEqual(copied,[expected]);
  enter('due','10000-01-01',1);
  assert.equal(report.textContent,'');
  assert.equal(get('#copy-changes').disabled,true);
  enter('due','',1);
  enter('due','2028-02-29');
  assert.equal(report.textContent,'Handoff calendar changes\nNo calendar changes');
  get('#meeting-stop').click();
  assert.equal(get('#meeting-options').hidden,true);
  get('#meeting-start').click();
  assert.equal(view.value,'all');
  assert.equal(report.textContent,'Handoff changes\nNo changes');
});

test('meeting recap reflects reversals, blocks invalid dates and supports manual copy', async t => {
  const {get,enter,w} = page(t);
  const start = get('#meeting-start'), copy = get('#copy-changes'), report = get('#meeting-report');
  enter('due','10000-01-01');
  start.click();
  assert.equal(start.hidden,false);
  assert.match(get('#meeting-status').textContent,/invalid due dates/);
  enter('due','2028-02-29');
  start.click();
  get('#groups input').click();
  assert.match(report.textContent,/1 newly confirmed/);
  get('#groups input').click();
  assert.equal(report.textContent,'Handoff changes\nNo changes');
  enter('due','10000-01-01');
  assert.equal(copy.disabled,true);
  assert.equal(report.textContent,'');
  enter('due','2028-03-01');
  assert.equal(copy.disabled,false);
  assert.match(report.textContent,/2028-02-29 → 2028-03-01/);
  copy.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(w.getSelection().toString(),report.textContent);
  get('#meeting-stop').click();
  assert.equal(get('[name=due]').value,'2028-03-01');
  assert.equal(report.textContent,'');
  start.click();
  assert.equal(report.textContent,'Handoff changes\nNo changes');
});

test('meeting tracking survives draft review but clears on replacement, project type change or reset', async t => {
  const editor = page(t);
  const {get,enter,w} = editor;
  const files = captureDownloads(w);
  get('#draft-save').click();
  const text = await files[0].text;
  for (const action of ['replace','type','reset']) {
    get('#meeting-start').click();
    enter('owner','Sample team');
    if (action === 'replace') {
      await openDraft(editor,text);
      get('#draft-cancel').click();
      assert.match(get('#meeting-report').textContent,/Added owner/);
      await openDraft(editor,text);
      get('#draft-replace').click();
    } else if (action === 'type') enter('preset','webapp');
    else get('#clear').click();
    assert.equal(get('#meeting-report').textContent,'');
    assert.equal(get('#copy-changes').hidden,true);
    assert.equal(get('#meeting-start').hidden,false);
    enter('contact','Example desk');
    assert.equal(get('#meeting-report').textContent,'');
  }
});

test('a saved draft resumes all sections in a fresh page after explicit replacement', async t => {
  const {get,enter,filterWork,fill,w} = page(t);
  const files = captureDownloads(w);
  fill();
  enter('preset','webapp');
  enter('client','<b>Sample</b>');
  enter('contact','Support desk');
  enter('warranty','Two weeks');
  enter('owner','Design');
  enter('owner','Operations',2);
  enter('action','Review notes & <logo>',2);
  enter('due','2028-02-29',2);
  get('[value="0-1"]').click();
  get('[value="3-2"]').click();
  const outputs = find => ['#markdown','#work','#dates','#overview-summary'].map(id => find(id).textContent);
  const expected = outputs(get);
  filterWork('Owner · Design');
  assert.doesNotMatch(get('#work').textContent,/Operations/);
  assert.equal(files.length,0);
  get('#draft-save').click();
  assert.equal(files[0].name,'offboardfirst-draft.json');
  assert.equal(files[0].type,'application/json;charset=utf-8');
  const next = page(t);
  next.enter('client','Other client');
  next.enter('owner','Old team');
  next.filterWork('Owner · Old team');
  await openDraft(next,await files[0].text);
  assert.equal(next.get('#draft-summary').textContent,'<b>Sample</b> · Site refresh · Web app · 2 of 12 confirmed');
  assert.equal(next.get('#draft-summary b'),null);
  assert.match(next.get('#draft-impact').textContent,/Website → Web app.*Checks are not compared/);
  assert.doesNotMatch(next.get('#draft-list').textContent,/Confirm ·|Reopen ·|Sample|Operations|logo/);
  assert.match(next.get('#draft-list').textContent,/Change client.*Add support contact.*Change owner.*Add open items.*None → 2028-02-29/);
  assert.equal(next.get('[name=client]').value,'Other client');
  assert.equal(next.get('#progress').value,0);
  next.get('#draft-replace').click();
  assert.equal(next.get('#draft-review').hidden,true);
  assert.equal(next.get('#draft-list').textContent,'');
  assert.equal(next.get('#work-owner').value,'all');
  assert.equal(next.get('#progress').value,2);
  assert.equal(next.get('#preview').value,get('#preview').value);
  assert.deepEqual(outputs(next.get),expected);
  next.filterWork('Owner · Operations');
  assert.match(next.get('#work').textContent,/Review notes & <logo>/);
  assert.equal(next.get('#work logo'),null);
  assert.equal(next.w.localStorage.length + next.w.sessionStorage.length,0);
});

test('draft review catches swapped checks and lost follow-ups even when counts match and owners are filtered', async t => {
  const p = page(t);
  const {get,enter,fill,filterWork,w} = p;
  const files = captureDownloads(w);
  fill();
  enter('owner','Design');
  enter('owner','Operations',1);
  enter('due','2028-02-29',1);
  enter('action','   ',1);
  get('[value="0-0"]').click();
  get('#draft-save').click();
  const text = await files[0].text;
  await openDraft(p,text);
  assert.match(get('#draft-impact').textContent,/matches your current work/);
  assert.equal(get('#draft-changes').hidden,true);
  get('[value="0-0"]').click();
  get('[value="1-2"]').click();
  enter('contact','Support desk');
  enter('owner','Billing',1);
  enter('due','2028-03-01',1);
  enter('action','Send <invoice>',1);
  enter('due','2028-04-01',3);
  filterWork('Owner · Design');
  const before = get('#markdown').textContent;
  await openDraft(p,text);
  assert.equal(get('#progress').value,1);
  assert.match(get('#draft-summary').textContent,/1 of 12 confirmed/);
  assert.equal(get('#draft-impact').textContent,'1 check would reopen. 3 fields would be cleared.');
  assert.equal(get('#draft-changes').hidden,false);
  get('#draft-changes summary').click();
  const rows = [...w.document.querySelectorAll('#draft-list li')].map(item => item.textContent);
  const groups = createKit().sections('website');
  assert.deepEqual(rows,[
    'Clear support contact',
    'Confirm · ' + groups[0].items[0],
    'Reopen · ' + groups[1].items[2],
    'Change owner','Clear open items',
    'Due date · 2028-03-01 → 2028-02-29',
    'Due date · 2028-04-01 → None',
  ]);
  assert.equal(get('#markdown').textContent,before);
  assert.equal(get('#work-owner').value,'owner:Design');
  get('#draft-cancel').click();
  assert.equal(get('#draft-list').textContent,'');
  assert.equal(get('#draft-impact').textContent,'');
  assert.equal(get('#draft-changes').open,false);
  assert.equal(get('#markdown').textContent,before);
  assert.equal(files.length,1);
});

async function toggleComparison({get}) {
  const comparison = get('#draft-conflicts');
  const toggled = new Promise(resolve => comparison.addEventListener('toggle',resolve,{once:true}));
  get('#draft-conflicts summary').click();
  await toggled;
}

test('private comparison shows only differing filled values and jumps to the right filtered field', async t => {
  const p = page(t);
  const {get,enter,fill,filterWork,w} = p;
  const files = captureDownloads(w);
  fill();
  enter('owner','Design');
  enter('owner','Billing',1);
  enter('due','2028-02-29',1);
  enter('action','Check invoice',1);
  enter('action','Local only',2);
  filterWork('Owner · Design');
  get('#draft-save').click();
  const other = JSON.parse(await files[0].text);
  other.sections[0].owner = ' Design ';
  Object.assign(other.sections[1],{owner:'billing',due:'2028-03-01',action:'Send <b>renewal-slip</b>'});
  other.sections[2].action = '  ';
  other.details.contact = 'Other desk';
  const before = get('#markdown').textContent;
  get('#meeting-start').click();
  await openDraft(p,JSON.stringify(other));
  assert.equal(get('#draft-options').hidden,false);
  assert.equal(get('#draft-add').disabled,true);
  assert.equal(get('#draft-conflicts').hidden,false);
  assert.equal(get('#draft-conflicts').open,false);
  assert.match(get('#draft-conflicts-title').textContent,/private.*3 differences/);
  assert.equal(get('#draft-pairs').textContent,'');
  await toggleComparison(p);
  const rows = [...w.document.querySelectorAll('#draft-pairs section')];
  assert.deepEqual(rows.map(row => row.querySelector('h3').textContent),
    ['Owner','Due date','Open items'].map(label => other.sections[1].title+' · '+label));
  assert.deepEqual(rows.map(row => [...row.querySelectorAll('bdi')].map(entry => entry.textContent)),[
    ['Billing','billing'],['2028-02-29','2028-03-01'],['Check invoice','Send <b>renewal-slip</b>'],
  ]);
  assert.equal(get('#draft-pairs b'),null);
  for (const id of ['draft-list','draft-status','meeting-report','update','markdown']) {
    assert.doesNotMatch(get('#'+id).textContent,/renewal-slip|Other desk/);
  }
  await toggleComparison(p);
  assert.equal(get('#draft-pairs').textContent,'');
  await toggleComparison(p);
  get('#draft-pairs section:last-child button').click();
  const input = w.document.querySelectorAll('#groups [name=action]')[1];
  assert.equal(w.document.activeElement,input);
  assert.equal(input.closest('details').open,true);
  assert.equal(get('#draft-review').hidden,false);
  assert.equal(get('#work-owner').value,'owner:Design');
  assert.equal(get('#markdown').textContent,before);
  assertUnsaved(p,false);
  enter('action','Revised note',1);
  assert.equal(get('#draft-conflicts').hidden,true);
  assert.equal(get('#draft-pairs').textContent,'');
  assert.equal(get('#draft-review').hidden,true);
  assertUnsaved(p,true);
});

test('accepting a revised deadline keeps other filled entries, local checks and private details', async t => {
  const p = page(t);
  const {get,enter,fill,w} = p;
  const files = captureDownloads(w);
  fill();
  enter('owner','Design');
  enter('action','Keep this note');
  enter('due','2028-02-29');
  get('#groups input').click();
  get('#draft-save').click();
  const local = JSON.parse(await files[0].text);
  const other = structuredClone(local);
  other.details.contact = 'Other desk';
  other.sections[0].items[0].checked = false;
  Object.assign(other.sections[0],{owner:'Billing',action:'Private receipt',due:'2028-03-01'});
  await openDraft(p,JSON.stringify(other));
  await toggleComparison(p);
  assert.equal(get('#draft-pairs :checked'),null);
  get('#draft-pairs [value="0-due"]').click();
  assert.equal(get('#draft-add').textContent,'Apply 1 replacement');
  assert.equal(get('#draft-track').disabled,true);
  assert.equal(get('#draft-replace').disabled,true);
  assertUnsaved(p,false);
  await toggleComparison(p);
  assert.equal(get('#draft-pairs').textContent,'');
  assert.equal(get('#draft-add').disabled,true);
  assert.equal(get('#draft-track').disabled,false);
  assert.equal(get('#draft-replace').disabled,false);
  await toggleComparison(p);
  assert.equal(get('#draft-pairs :checked'),null);
  get('#draft-pairs [value="0-due"]').click();
  get('#draft-add').click();
  assertUnsaved(p,true);
  assert.match(get('#dates').textContent,/2028-03-01/);
  assert.doesNotMatch(get('#dates').textContent,/2028-02-29/);
  get('#draft-save').click();
  local.sections[0].due = '2028-03-01';
  assert.deepEqual(JSON.parse(await files[1].text),local);
});

test('mixed replacements, blanks and checks apply together only if the reviewed values still match', async t => {
  const p = page(t);
  const {get,enter,fill,w} = p;
  const files = captureDownloads(w);
  fill();
  enter('owner','Design');
  enter('action','Old note',1);
  get('#draft-save').click();
  const other = JSON.parse(await files[0].text);
  Object.assign(other.sections[0],{owner:'Studio',due:'2028-02-29'});
  other.sections[1].action = 'Send <b>receipt</b>';
  other.sections[1].items[0].checked = true;
  get('#meeting-start').click();
  async function selectAll() {
    await openDraft(p,JSON.stringify(other));
    get('#draft-choices input').click();
    get('#draft-fields input').click();
    await toggleComparison(p);
    get('#draft-pairs [value="0-owner"]').click();
    get('#draft-pairs [value="1-action"]').click();
    assert.equal(get('#draft-add').textContent,'Apply 2 replacements · 1 check · 1 blank field');
  }
  await selectAll();
  const note = w.document.querySelectorAll('#groups [name=action]')[1];
  note.value = 'Later edit';
  get('#draft-add').click();
  assert.match(get('#draft-status').textContent,/field changed/);
  assert.equal(get('[name=owner]').value,'Design');
  assert.equal(get('[name=due]').value,'');
  assert.equal(note.value,'Later edit');
  assert.equal(get('#progress').value,0);
  await selectAll();
  get('#draft-add').click();
  assert.match(get('#meeting-report').textContent,/Changed owner[\s\S]*Changed open items/);
  for (const id of ['meeting-report','update','draft-status']) {
    assert.doesNotMatch(get('#'+id).textContent,/Design|Studio|receipt|Later edit/);
  }
  get('#draft-save').click();
  assert.deepEqual(JSON.parse(await files[1].text),other);
});

async function applyTeamSelection(t) {
  const p = page(t);
  const {get,enter,fill,w} = p;
  const files = captureDownloads(w);
  fill();
  enter('owner','  Design  ');
  enter('due','2028-02-29');
  enter('action','   ');
  get('#draft-save').click();
  const original = JSON.parse(await files[0].text);
  const incoming = structuredClone(original);
  Object.assign(incoming.sections[0],{owner:'Accounts',due:'2028-03-04',action:'Private receipt'});
  incoming.sections[1].items[0].checked = true;
  get('#meeting-start').click();
  await openDraft(p,JSON.stringify(incoming));
  get('#draft-choices input').click();
  get('#draft-fields input').click();
  await toggleComparison(p);
  get('#draft-pairs [value="0-owner"]').click();
  get('#draft-pairs [value="0-due"]').click();
  get('#draft-add').click();
  assert.equal(get('#draft-undo').hidden,false);
  return {...p,files,original,incoming};
}

test('undo previews a mixed selection privately and restores the exact saved entries and recap', async t => {
  const p = await applyTeamSelection(t);
  const {get,files,original} = p;
  assertUnsaved(p,true);
  get('#draft-undo summary').click();
  const preview = get('#draft-undo-preview').textContent;
  assert.match(preview,/Change owner/);
  assert.match(preview,/Clear open items/);
  assert.match(preview,/2028-03-04 → 2028-02-29/);
  assert.ok(preview.includes(original.sections[1].items[0].text));
  assert.doesNotMatch(preview,/Accounts|Design|Private receipt|Acme Bakery/);
  get('#draft-restore').click();
  assertUnsaved(p,false);
  assert.equal(get('#draft-undo').hidden,true);
  assert.equal(get('#draft-undo-preview').textContent,'');
  assert.match(get('#meeting-report').textContent,/No changes/);
  assert.match(get('#dates').textContent,/2028-02-29/);
  get('#draft-save').click();
  assert.deepEqual(JSON.parse(await files[1].text),original);
});

test('undo after saving keeps unrelated edits and updates the section preview', async t => {
  const p = await applyTeamSelection(t);
  const {get,enter,files,original,w} = p;
  get('#draft-save').click();
  assert.doesNotMatch(get('#draft-undo-preview').textContent,/Would close/);
  for (const box of w.document.querySelectorAll('#groups section:first-child input[type=checkbox]')) box.click();
  assert.match(get('#draft-undo-preview').textContent,/Would close/);
  enter('contact','Other desk');
  enter('due','2029-01-01',2);
  get('#draft-restore').click();
  assertUnsaved(p,true);
  assert.doesNotMatch(get('#dates').textContent,/2028-/);
  assert.match(get('#dates').textContent,/2029-01-01/);
  original.details.contact = 'Other desk';
  original.sections[2].due = '2029-01-01';
  for (const item of original.sections[0].items) item.checked = true;
  get('#draft-save').click();
  assert.deepEqual(JSON.parse(await files[2].text),original);
});

test('undo rejects the whole selection after a silent field edit or an explicit check change', async t => {
  const first = await applyTeamSelection(t);
  first.get('[name=owner]').value = 'New owner';
  first.get('#draft-restore').click();
  assert.match(first.get('#draft-status').textContent,/Nothing was restored/);
  assert.equal(first.get('[name=owner]').value,'New owner');
  assert.equal(first.get('[name=due]').value,'2028-03-04');
  assert.equal(first.get('#progress').value,1);
  const second = await applyTeamSelection(t);
  second.get('#groups :checked').click();
  assert.equal(second.get('#draft-undo').hidden,true);
  second.get('#draft-restore').click();
  assert.equal(second.get('[name=action]').value,'Private receipt');
});

test('a check confirmed during review cannot be claimed by a selection or undone with it', async t => {
  const p = await applyTeamSelection(t);
  const {get,incoming} = p;
  incoming.sections[2].items[0].checked = true;
  incoming.sections[2].owner = 'Other team';
  await openDraft(p,JSON.stringify(incoming));
  get('#draft-choices input').click();
  get('#draft-fields input').click();
  const box = get('#groups [value="2-0"]');
  box.checked = true;
  get('#draft-add').click();
  assert.match(get('#draft-status').textContent,/check changed/);
  assert.equal(get('#groups section:nth-child(3) [name=owner]').value,'');
  get('#draft-restore').click();
  assert.equal(box.checked,true);
  assert.equal(get('#progress').value,1);
});

test('a newer selection replaces undo and a full draft replacement clears it even for identical entries', async t => {
  const p = await applyTeamSelection(t);
  const {get,incoming} = p;
  incoming.sections[2].items[0].checked = true;
  async function addCheck() {
    await openDraft(p,JSON.stringify(incoming));
    get('#draft-choices input').click();
    get('#draft-add').click();
    assert.equal(get('#progress').value,2);
  }
  await addCheck();
  get('#draft-restore').click();
  assert.equal(get('#progress').value,1);
  assert.equal(get('[name=owner]').value,'Accounts');
  assert.equal(get('#draft-undo').hidden,true);
  await addCheck();
  await openDraft(p,JSON.stringify(incoming));
  get('#draft-replace').click();
  assert.equal(get('#draft-undo').hidden,true);
  assert.equal(get('#draft-undo-preview').textContent,'');
});

test('undo refuses to exceed the draft limit and can retry after an unrelated edit', async t => {
  const p = page(t);
  const {get,enter,fill,w} = p;
  const files = captureDownloads(w);
  fill();
  enter('action','é'.repeat(260000));
  get('#draft-save').click();
  const other = JSON.parse(await files[0].text);
  other.sections[0].action = 'Short';
  other.sections[0].items[0].checked = true;
  await openDraft(p,JSON.stringify(other));
  get('#draft-choices input').click();
  await toggleComparison(p);
  get('#draft-pairs input').click();
  get('#draft-add').click();
  enter('contact','x'.repeat(550000));
  get('#draft-restore').click();
  assert.match(get('#draft-status').textContent,/exceed 1 MiB/);
  assert.equal(get('[name=action]').value,'Short');
  assert.equal(get('#progress').value,1);
  enter('contact','');
  get('#draft-restore').click();
  assertUnsaved(p,false);
});

test('private differences never become additions or carry over to a different or invalid draft', async t => {
  const p = page(t);
  const {get,enter,fill,w} = p;
  const files = captureDownloads(w);
  fill();
  enter('owner','Design');
  get('#draft-save').click();
  const saved = await files[0].text;
  const other = JSON.parse(saved);
  other.sections[0].owner = 'Illustration team';
  other.sections[0].action = 'Send logo';
  const text = JSON.stringify(other);
  other.details.project = 'Another project';
  for (const next of [saved,JSON.stringify(other),'bad']) {
    await openDraft(p,text);
    assert.equal(get('#draft-conflicts').open,false);
    await toggleComparison(p);
    assert.match(get('#draft-pairs').textContent,/Illustration team/);
    await openDraft(p,next);
    assert.equal(get('#draft-conflicts').hidden,true);
    assert.equal(get('#draft-pairs').textContent,'');
  }
  await openDraft(p,text);
  get('#draft-fields input').click();
  await toggleComparison(p);
  assert.equal(get('#draft-replace').disabled,true);
  get('#draft-add').click();
  assert.equal(get('[name=owner]').value,'Design');
  assert.equal(get('[name=action]').value,'Send logo');
  assert.equal(get('#draft-pairs').textContent,'');
  assert.equal(get('#draft-conflicts').open,false);
});

test('adding selected confirmations preserves local work and refreshes the recap and calendar', async t => {
  const p = page(t);
  const {get,enter,fill,filterWork,w} = p;
  const files = captureDownloads(w);
  fill();
  enter('owner','Design');
  enter('owner','Billing',1);
  enter('due','2028-02-29',1);
  enter('action','Keep this note',2);
  enter('contact','Support desk');
  for (const id of ['0-0','1-0','1-1']) get(`#groups [value="${id}"]`).click();
  filterWork('Owner · Design');
  get('#draft-save').click();
  const local = JSON.parse(await files[0].text);
  const other = structuredClone(local);
  other.details.client = '  Acme Bakery ';
  other.details.contact = 'Other desk';
  other.sections[0].items[0].checked = false;
  other.sections[0].items[1].checked = true;
  other.sections[1].items[2].checked = true;
  other.sections[2].items[0].checked = true;
  other.sections[2].action = 'Other note';
  other.sections[1].owner = 'Other owner';
  other.sections[1].due = '';
  get('#meeting-start').click();
  await openDraft(p,JSON.stringify(other));
  assert.equal(get('#draft-track').disabled,true);
  assert.equal(get('#draft-additions').hidden,false);
  assert.match(get('#draft-additions-title').textContent,/3 available/);
  assert.doesNotMatch(get('#draft-choices').textContent,/Other|Support desk|Keep this note/);
  get('#draft-additions summary').click();
  const options = [...w.document.querySelectorAll('#draft-choices input')];
  assert.deepEqual(options.map(box => box.value),['0-1','1-2','2-0']);
  assert.ok(options.every(box => !box.checked));
  assert.equal(get('#draft-add').disabled,true);
  options[1].click();
  options[2].click();
  assert.equal(get('#draft-replace').disabled,true);
  assert.equal(get('#draft-add').textContent,'Add 2 selected checks');
  assert.equal(get('#progress').value,3);
  assert.match(get('#dates').textContent,/2028-02-29/);
  get('#draft-add').click();
  assert.equal(get('#draft-review').hidden,true);
  assert.equal(get('#draft-choices').childElementCount,0);
  assert.equal(get('#progress').value,5);
  assert.equal(get('#work-owner').value,'owner:Design');
  assert.equal(get('#dates').textContent,'');
  assert.match(get('#meeting-report').textContent,/2 newly confirmed · 0 reopened/);
  assert.equal(files.length,1);
  get('#draft-save').click();
  local.sections[1].items[2].checked = true;
  local.sections[2].items[0].checked = true;
  assert.deepEqual(JSON.parse(await files[1].text),local);
  await openDraft(p,await files[1].text);
  assert.equal(get('#draft-additions').hidden,true);
  assert.equal(get('#draft-match').hidden,true);
});

test('review fills only selected blanks alongside checks and updates the calendar and private recap', async t => {
  const p = page(t);
  const {get,w,fill,enter,filterWork} = p;
  const files = captureDownloads(w);
  fill();
  enter('owner','Design');
  enter('action','Keep local notes');
  enter('due','2028-03-01',1);
  enter('owner','   ',1);
  for (const box of w.document.querySelectorAll('#groups section:first-child input[type=checkbox]')) box.click();
  filterWork('Owner · Design');
  get('#draft-save').click();
  const local = JSON.parse(await files[0].text);
  const other = structuredClone(local);
  other.details.contact = 'Different contact';
  Object.assign(other.sections[0],{owner:'Other team',action:'Other note',due:'2028-02-29'});
  Object.assign(other.sections[1],{owner:'Finance',action:'Send <b>receipt</b>',due:'2028-03-02'});
  other.sections[1].items[0].checked = true;
  other.sections[2].owner = 'Skip team';
  other.sections[3].action = '  ';
  get('#meeting-start').click();
  await openDraft(p,JSON.stringify(other));
  assert.equal(get('#draft-follow-ups').hidden,false);
  assert.equal(get('#draft-follow-ups').open,false);
  assert.match(get('#draft-follow-ups-title').textContent,/private, 4 available/);
  assert.doesNotMatch(get('#draft-fields').textContent,/Other|2028-03-02|Different contact/);
  assert.match(get('#draft-fields').textContent,/Send <b>receipt<\/b>/);
  assert.equal(get('#draft-fields b'),null);
  get('#draft-follow-ups summary').click();
  const fields = [...w.document.querySelectorAll('#draft-fields input')];
  assert.deepEqual(fields.map(box => box.value),['0-due','1-owner','1-action','2-owner']);
  assert.ok(fields.every(box => !box.checked));
  for (const box of fields.slice(0,3)) box.click();
  get('#draft-choices input').click();
  assert.equal(get('#draft-add').textContent,'Add 1 selected check and 3 selected fields');
  assertUnsaved(p,false);
  assert.equal(get('#progress').value,3);
  get('#draft-add').click();
  assertUnsaved(p,true);
  assert.equal(get('#draft-fields').childElementCount,0);
  assert.equal(get('#progress').value,4);
  assert.equal(get('#work-owner').value,'owner:Design');
  assert.match(get('#dates').textContent,/2028-02-29/);
  assert.match(get('#meeting-report').textContent,/Added owner[\s\S]*Added open items/);
  for (const id of ['meeting-report','update','draft-status']) {
    assert.doesNotMatch(get('#'+id).textContent,/Finance|receipt|Skip team/);
  }
  get('#draft-save').click();
  local.sections[0].due = '2028-02-29';
  local.sections[1].owner = 'Finance';
  local.sections[1].action = 'Send <b>receipt</b>';
  local.sections[1].items[0].checked = true;
  assert.deepEqual(JSON.parse(await files[1].text),local);
});

test('recap and replacement preview show opposite section changes with all checks confirmed', async t => {
  const p = page(t);
  const {get,w,fill,enter} = p;
  const files = captureDownloads(w);
  fill();
  for (const box of w.document.querySelectorAll('#groups input[type=checkbox]')) box.click();
  enter('owner','Private team');
  enter('due','2028-03-01');
  enter('action','Private file');
  get('#draft-save').click();
  const earlier = await files[0].text;
  enter('action','');
  await openDraft(p,earlier);
  assert.equal(get('#draft-impact').textContent,'1 section would reopen.');
  assert.equal(get('#draft-list p').textContent,'Repository & asset transfer · Would reopen');
  get('#draft-track').click();
  const report = get('#meeting-report');
  assert.equal(report.textContent,[
    'Handoff changes','Checks · 0 newly confirmed · 0 reopened','Sections · 1 closed · 0 reopened',
    '','Repository & asset transfer · Closed','- Cleared open items',
  ].join('\n'));
  enter('action','Private file');
  assert.equal(report.textContent,'Handoff changes\nNo changes');
  enter('action','Private renewal',1);
  assert.match(report.textContent,/Sections · 0 closed · 1 reopened\n\nDNS, hosting & billing ownership · Reopened/);
  assert.doesNotMatch(report.textContent,/Private/);
  await openDraft(p,earlier);
  assert.equal(get('#draft-list p').textContent,'DNS, hosting & billing ownership · Would close');
  assert.equal(get('#progress').value,12);
});

test('follow-ups alone can reopen completed work and are discarded on cancellation or edits', async t => {
  const p = page(t);
  const {get,w,fill,enter} = p;
  const files = captureDownloads(w);
  fill();
  for (const box of w.document.querySelectorAll('#groups input[type=checkbox]')) box.click();
  enter('due','2028-03-01');
  enter('action','Send logo');
  get('#draft-save').click();
  const text = await files[0].text;
  enter('action','');
  for (const interrupt of [() => get('#draft-cancel').click(), () => enter('contact','Desk')]) {
    await openDraft(p,text);
    assert.equal(get('#draft-additions').hidden,true);
    assert.equal(get('#draft-options').hidden,false);
    assert.equal(get('#draft-follow-ups').open,false);
    get('#draft-follow-ups summary').click();
    const choice = get('#draft-fields input');
    choice.click();
    assert.equal(get('#draft-replace').disabled,true);
    assert.equal(get('#draft-track').disabled,true);
    choice.click();
    assert.equal(get('#draft-track').disabled,false);
    assert.equal(get('#draft-replace').disabled,false);
    choice.click();
    interrupt();
    assert.equal(get('#draft-fields').textContent,'');
    assert.equal(get('#draft-add').disabled,true);
    assert.equal(get('[name=action]').value,'');
  }
  await openDraft(p,text);
  get('#draft-fields input').click();
  get('#draft-add').click();
  assert.equal(get('#progress').value,12);
  assert.match(get('#work').textContent,/Send logo/);
  assert.match(get('#dates').textContent,/2028-03-01/);
  await openDraft(p,text);
  assert.equal(get('#draft-options').hidden,true);
});

test('a field populated during review blocks the whole selection, even without an input event', async t => {
  const p = page(t);
  const {get,w,fill,enter} = p;
  const files = captureDownloads(w);
  fill();
  enter('owner','Design');
  enter('due','2028-02-29');
  get('#draft-save').click();
  enter('owner','');
  enter('due','10000-01-01');
  await openDraft(p,await files[0].text);
  assert.equal(get('#draft-fields [value="0-due"]'),null);
  assert.equal(get('#draft-conflicts').hidden,true);
  enter('due','');
  await openDraft(p,await files[0].text);
  get('#draft-fields [value="0-owner"]').click();
  get('#draft-fields [value="0-due"]').click();
  get('[name=due]').value = '2028-03-01';
  get('#draft-add').click();
  assert.match(get('#draft-status').textContent,/field changed/);
  assert.equal(get('[name=owner]').value,'');
  assert.equal(get('[name=due]').value,'2028-03-01');
  assert.equal(get('#draft-review').hidden,true);
});

for (const note of ['', 'Local note']) {
  test(`oversized ${note ? 'replacement' : 'addition'} blocks the whole selection until narrowed`, async t => {
    const p = page(t);
    const {get,w,fill,enter} = p;
    const files = captureDownloads(w);
    fill();
    enter('contact','x'.repeat(550000));
    enter('action',note);
    get('#draft-save').click();
    const other = JSON.parse(await files[0].text);
    other.details.contact = '';
    other.sections[0].action = 'é'.repeat(260000);
    other.sections[0].owner = 'Design';
    other.sections[0].items[0].checked = true;
    await openDraft(p,JSON.stringify(other));
    get('#draft-choices input').click();
    get('#draft-fields [value="0-owner"]').click();
    if (note) await toggleComparison(p);
    const action = get(note ? '#draft-pairs [value="0-action"]' : '#draft-fields [value="0-action"]');
    action.click();
    get('#draft-add').click();
    assert.match(get('#draft-status').textContent,/exceed 1 MiB/);
    assert.equal(get('#progress').value,0);
    assert.equal(get('[name=owner]').value,'');
    assertUnsaved(p,false);
    if (note) await toggleComparison(p);
    else action.click();
    assert.equal(get('#draft-add').textContent,'Add 1 selected check and 1 selected field');
    get('#draft-add').click();
    assert.equal(get('#progress').value,1);
    assert.equal(get('[name=owner]').value,'Design');
    assert.equal(get('[name=action]').value,note);
  });
}

test('adding checks or follow-ups requires matching project details and checklist type', async t => {
  const p = page(t);
  const {get,fill,enter,w} = p;
  const files = captureDownloads(w);
  fill();
  get('#groups input').click();
  enter('owner','Design');
  get('#draft-save').click();
  enter('owner','');
  const text = await files[0].text;
  get('#groups input').click();
  for (const [name,value] of [['client','Other'],['project','site refresh'],['agency','Other'],['project','  '],['client','']]) {
    fill();
    const other = JSON.parse(text);
    other.details[name] = value;
    if (!value.trim()) enter(name,value);
    await openDraft(p,JSON.stringify(other));
    assert.equal(get('#draft-recap').hidden,true);
    assert.equal(get('#draft-additions').hidden,true);
    assert.equal(get('#draft-choices input'),null);
    assert.equal(get('#draft-match').hidden,false);
    assert.equal(get('#draft-fields input'),null);
    assert.equal(get('#draft-options').hidden,true);
    assert.equal(get('#draft-replace').disabled,false);
  }
  fill();
  enter('preset','webapp');
  await openDraft(p,text);
  assert.equal(get('#draft-recap').hidden,true);
  assert.equal(get('#draft-additions').hidden,true);
  assert.equal(get('#draft-choices input'),null);
  assert.equal(get('#draft-add').disabled,true);
  assert.equal(get('#draft-fields input'),null);
  assert.equal(get('#progress').value,0);
});

test('selections are discarded on cancel, edits or new files and never change checks by themselves', async t => {
  const p = page(t);
  const {get,fill,enter,w} = p;
  const files = captureDownloads(w);
  fill();
  get('#groups input').click();
  get('#draft-save').click();
  const text = await files[0].text;
  get('#groups input').click();
  for (const interrupt of [() => get('#draft-cancel').click(), () => enter('owner','Team'), () => openDraft(p,'bad')]) {
    await openDraft(p,text);
    const choice = get('#draft-choices input');
    assert.equal(choice.checked,false);
    choice.click();
    assert.equal(get('#draft-add').disabled,false);
    assert.equal(get('#draft-track').disabled,true);
    choice.click();
    assert.equal(get('#draft-track').disabled,false);
    assert.equal(get('#draft-replace').disabled,false);
    choice.click();
    await interrupt();
    assert.equal(get('#draft-review').hidden,true);
    assert.equal(get('#draft-add').disabled,true);
    assert.equal(get('#draft-choices input'),null);
    get('#draft-add').click();
    assert.equal(get('#progress').value,0);
  }
});

test('changing only the project type or losing an invalid date never reports an identical draft', async t => {
  const p = page(t);
  const {get,enter,w} = p;
  const files = captureDownloads(w);
  get('#draft-save').click();
  const text = await files[0].text;
  enter('preset','retainer');
  await openDraft(p,text);
  assert.match(get('#draft-impact').textContent,/Retainer → Website.*entire checklist/);
  assert.equal(get('#draft-changes').hidden,true);
  enter('preset','website');
  enter('due','10000-01-01');
  await openDraft(p,text);
  assert.equal(get('#draft-impact').textContent,'1 field would be cleared.');
  assert.match(get('#draft-list').textContent,/Invalid date → None/);
});

test('incomplete drafts can be cancelled and reopened over the same project type', async t => {
  const p = page(t);
  const {get,enter,fill,w} = p;
  const files = captureDownloads(w);
  enter('preset','retainer');
  enter('action','  Send report  ',3);
  get('#draft-save').click();
  const text = await files[0].text;
  fill();
  get('#groups input').click();
  enter('owner','Other owner');
  const before = get('#markdown').textContent;
  await openDraft(p,text);
  assert.match(get('#draft-summary').textContent,/Unnamed client · Untitled project · Retainer/);
  get('#draft-cancel').click();
  get('#draft-replace').click();
  assert.equal(get('#markdown').textContent,before);
  await openDraft(p,text);
  get('#draft-replace').click();
  assert.equal(get('#progress').value,0);
  assert.equal(get('[name=owner]').value,'');
  assert.equal(get('[name=project]').value,'');
  assert.equal(get('#group-3').parentElement.querySelector('[name=action]').value,'  Send report  ');
  assert.equal(get('#download').disabled,true);
  assert.equal(get('#markdown').textContent,'');
  assert.match(get('#work').textContent,/Send report/);
});

test('invalid or incompatible drafts discard the pending replacement and preserve the entire handoff', async t => {
  const p = page(t);
  const {get,enter,fill,w} = p;
  const files = captureDownloads(w);
  get('#draft-save').click();
  const text = await files[0].text;
  const changed = mutate => {
    const draft = JSON.parse(text);
    mutate(draft);
    return JSON.stringify(draft);
  };
  fill();
  enter('preset','webapp');
  enter('owner','Current team',3);
  get('[value="1-2"]').click();
  const before = get('#markdown').textContent;
  await openDraft(p,text);
  assert.equal(get('#draft-replace').disabled,false);
  for (const invalid of [
    '{', 'null', changed(d => d.format = 'offboardfirst-v2'), changed(d => d.preset = 'retainer'),
    changed(d => d.preset = 'unknown'), changed(d => delete d.details.client),
    changed(d => d.details.contact = []), changed(d => d.details.extra = 'unexpected'),
    changed(d => d.sections.pop()), changed(d => d.sections.reverse()),
    changed(d => d.sections[0].items.pop()), changed(d => d.sections[0].items[0].text = 'Different task'),
    changed(d => d.sections[1].items[0].checked = 'false'), changed(d => d.sections[3].owner = null),
    changed(d => d.sections[3].action = 'one\ntwo'), changed(d => d.sections[3].due = '2027-02-29'),
    text + ' '.repeat(1024 * 1024),
  ]) {
    await openDraft(p,invalid);
    assert.match(get('#draft-status').textContent,/Current work is unchanged/);
    assert.equal(get('#draft-review').hidden,true);
    assert.equal(get('#draft-list').textContent,'');
    assert.equal(get('#draft-impact').textContent,'');
    assert.equal(get('#draft-replace').disabled,true);
    assert.equal(get('#markdown').textContent,before);
    assert.equal(get('#progress').value,1);
  }
});

test('new edits, resets and newer selections invalidate pending and in-flight drafts', async t => {
  const p = page(t);
  const {get,enter,w} = p;
  const files = captureDownloads(w);
  get('#draft-save').click();
  const text = await files[0].text;
  await openDraft(p,text);
  enter('action','Keep this change');
  assert.equal(get('#draft-replace').disabled,true);
  assert.equal(get('#draft-summary').textContent,'');
  assert.equal(get('#draft-impact').textContent,'');
  assert.equal(get('#draft-list').textContent,'');
  for (const interrupt of [() => get('#clear').click(), () => enter('client','Edited'), () => openDraft(p,'bad')]) {
    const reading = openDraft(p,text);
    await interrupt();
    await reading;
    assert.equal(get('#draft-replace').disabled,true);
    assert.equal(get('#draft-review').hidden,true);
  }
  assert.equal(get('[name=client]').value,'Edited');
});

function assertUnsaved({w,get}, expected) {
  const event = new w.Event('beforeunload',{cancelable:true});
  w.dispatchEvent(event);
  assert.equal(event.defaultPrevented,expected);
  assert.equal(get('#draft-unsaved').hidden,!expected);
  assert.equal(get('#draft-edits').hidden,!expected);
  assert.equal(Boolean(get('#draft-edit-list').textContent),expected);
}

test('unsaved review shows changes outside the owner filter and keeps its own starting point', t => {
  const editor = page(t);
  const {get,enter,fill,filterWork,w} = editor;
  const files = captureDownloads(w);
  fill();
  enter('owner','Design');
  enter('owner','Billing',1);
  enter('due','2028-02-29',1);
  get('#groups input').click();
  get('#draft-save').click();
  filterWork('Owner · Design');
  enter('due','2028-03-01',1);
  get('#meeting-start').click();
  get('#groups input').click();
  enter('owner','Finance',1);
  enter('action','Check invoice',1);
  enter('contact','Private desk');
  get('#draft-edits summary').click();
  const list = get('#draft-edit-list');
  assert.match(list.textContent,/Project details\n- Added support contact/);
  assert.match(list.textContent,/Reopened · Hand over the CMS/);
  assert.match(list.textContent,/DNS, hosting & billing ownership\n- Changed owner\n- Added open items/);
  assert.match(list.textContent,/Due date · 2028-02-29 → 2028-03-01/);
  assert.doesNotMatch(list.textContent,/Acme|Design|Billing|Finance|invoice|Private desk/);
  assert.doesNotMatch(get('#meeting-report').textContent,/Due date/);
  enter('due','10000-01-01',1);
  get('#draft-save').click();
  assert.equal(files.length,1);
  assert.match(list.textContent,/Due date · 2028-02-29 → Invalid date/);
  enter('due','2028-02-29',1);
  assert.doesNotMatch(list.textContent,/Due date/);
  assert.ok(get('#draft-edits').open);
  get('#draft-save').click();
  assertUnsaved(editor,false);
  assert.equal(get('#draft-edits').open,false);
  assert.match(get('#meeting-report').textContent,/Due date · 2028-03-01 → 2028-02-29/);
});

test('unsaved review compares counts across types and resumes task comparison on switching back', t => {
  const editor = page(t);
  const {get,enter,w} = editor;
  captureDownloads(w);
  get('#groups input').click();
  enter('action','Send logo');
  get('#draft-save').click();
  enter('preset','webapp');
  const list = get('#draft-edit-list');
  assert.match(list.textContent,/Website \(1 confirmed\) → Web app \(0 confirmed\)/);
  assert.match(list.textContent,/Cleared open items/);
  get('#groups input').click();
  assert.match(list.textContent,/Web app \(1 confirmed\)/);
  assert.doesNotMatch(list.textContent,/CMS|deployment runbook|Send logo/);
  enter('preset','website');
  assert.match(list.textContent,/Reopened · Hand over the CMS/);
  assert.doesNotMatch(list.textContent,/Project type/);
  get('#groups input').click();
  enter('action','Send logo');
  assertUnsaved(editor,false);
});

test('leaving warns only for changes to the editable draft, including hidden follow-ups', async t => {
  const editor = page(t);
  const {get,enter,fill,filterWork,w} = editor;
  const files = captureDownloads(w);
  assertUnsaved(editor,false);
  enter('preset','webapp');
  assertUnsaved(editor,true);
  enter('preset','website');
  assertUnsaved(editor,false);
  fill();
  assertUnsaved(editor,true);
  get('#download').click();
  get('#handout').click();
  assertUnsaved(editor,true);
  enter('owner','Design');
  get('#draft-save').click();
  assertUnsaved(editor,false);
  filterWork('Owner · Design');
  get('#meeting-start').click();
  await agendaPicker(editor)(await files[2].text);
  assertUnsaved(editor,false);
  for (const [field,value] of [['owner','Billing'],['due','2028-02-29'],['action','Send logo']]) {
    enter(field,value,3);
    assertUnsaved(editor,true);
    enter(field,'',3);
    assertUnsaved(editor,false);
  }
  get('#groups input').click();
  assertUnsaved(editor,true);
  w.confirm = () => false;
  get('#clear').click();
  assertUnsaved(editor,true);
  w.confirm = () => true;
  get('#clear').click();
  assertUnsaved(editor,false);
  enter('client','New project');
  assertUnsaved(editor,true);
});

test('only full replacement adopts the incoming draft as the saved version', async t => {
  const editor = page(t);
  const {get,enter,fill,w} = editor;
  const files = captureDownloads(w);
  fill();
  get('#draft-save').click();
  const other = JSON.parse(await files[0].text);
  other.sections[0].items[0].checked = true;
  other.details = Object.fromEntries(Object.entries(other.details).reverse());
  other.details.warranty = 'One month';
  const incoming = JSON.stringify(other);
  await openDraft(editor,incoming);
  get('#draft-choices input').click();
  assertUnsaved(editor,false);
  get('#draft-add').click();
  assertUnsaved(editor,true);
  get('#groups input').click();
  assertUnsaved(editor,false);
  enter('project','Local change');
  await openDraft(editor,incoming);
  assertUnsaved(editor,true);
  get('#draft-replace').click();
  assertUnsaved(editor,false);
  enter('warranty','');
  assertUnsaved(editor,true);
  assert.equal(get('#draft-edit-list').textContent,'Project details\n- Cleared support or warranty');
  enter('warranty','One month');
  assertUnsaved(editor,false);
});

test('save refuses dates and file sizes that could not be reopened', t => {
  const {get,enter,w} = page(t);
  const files = captureDownloads(w);
  enter('due','10000-01-01');
  get('#draft-save').click();
  assert.match(get('#draft-status').textContent,/invalid due dates/);
  assertUnsaved({get,w},true);
  enter('due','');
  assertUnsaved({get,w},false);
  enter('client','é'.repeat(524288));
  get('#draft-save').click();
  assert.match(get('#draft-status').textContent,/exceeds 1 MiB/);
  assertUnsaved({get,w},true);
  assert.equal(files.length,0);
});

// jsdom lacks File.arrayBuffer and TextDecoder. Supply the same bytes a browser would read.
function agendaPicker({get,w}, selector = '#agenda-files') {
  w.TextDecoder = TextDecoder;
  const picker = get(selector);
  assert.equal(picker.multiple,selector !== '#agenda-revision');
  return (...files) => {
    Object.defineProperty(picker,'files',{configurable:true,value:files.map((data,i) => {
      if (typeof data !== 'string') return data;
      const bytes = new TextEncoder().encode(data);
      return {name:`private-<b>${i}</b>.json`,size:bytes.length,arrayBuffer:async () => bytes.buffer};
    })});
    return picker.onchange();
  };
}

test('offline meeting agenda matches the CLI and keeps the filename key out of both copy paths', async t => {
  const editor = page(t);
  const {get,w,enter,fill,filterWork} = editor;
  const choose = agendaPicker(editor);
  const downloads = captureDownloads(w);
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  fill();
  for (const box of w.document.querySelectorAll('#groups input[type=checkbox]')) box.click();
  enter('action','Private note');
  enter('owner','Private team');
  enter('due','2028-02-29');
  get('#draft-save').click();
  enter('preset','retainer');
  enter('due','2028-02-28',1);
  enter('owner','Private group',1);
  filterWork('Owner · Private group');
  get('#draft-save').click();
  const drafts = await Promise.all(downloads.map(file => file.text));
  const args = drafts.flatMap((text,i) => {
    const path = join(dir,`draft-${i}.json`);
    writeFileSync(path,text);
    return ['--draft',path];
  });
  const original = get('#markdown').textContent;
  await openDraft(editor,drafts[0]);
  const date = get('#agenda-date'), preview = get('#agenda-preview'), copy = get('#copy-agenda');
  assert.equal(date.value,createKit().reportDate());
  assert.equal(copy.disabled,true);
  await choose(...drafts);
  assert.equal(get('#agenda-key').open,false);
  assert.equal(get('#agenda-names li label').textContent,'Draft 1 · private-<b>0</b>.json');
  assert.equal(get('#agenda-names b'),null);
  get('#agenda-key').open = true;
  for (const day of ['2028-02-29','2028-03-01']) {
    date.value = day;
    date.dispatchEvent(new w.Event('input',{bubbles:true}));
    const result = spawnSync(process.execPath,['dist/cli.js','agenda',...args,'--as-of',day],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    assert.equal(preview.textContent + '\n',result.stdout);
    assert.doesNotMatch(preview.textContent,/Private|Acme|Northwind|Site refresh|licensed media|final report/i);
    const csv = spawnSync(process.execPath,['dist/cli.js','agenda',...args,'--as-of',day,'--format','csv'],{encoding:'utf8'});
    assert.equal(csv.status,0,csv.stderr);
    get('#agenda-csv').click();
    const file = downloads.at(-1);
    assert.equal(file.name,'handoff-agenda.csv');
    assert.equal(file.type,'text/csv;charset=utf-8');
    assert.equal(await file.text,csv.stdout);
    assert.doesNotMatch(csv.stdout,/Private|Acme|Northwind|Site refresh|licensed media|final report/i);
  }
  assert.match(preview.textContent,/2 overdue.*\n- Draft 2 .*\n- Draft 1 .*Open items/);
  copy.click();
  assert.equal(w.getSelection().toString(),preview.textContent);
  const copied = [];
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text => copied.push(text)}});
  await copy.onclick();
  assert.deepEqual(copied,[preview.textContent]);
  assert.equal(get('#agenda-status').textContent,'Agenda copied.');
  date.value = '';
  date.dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.equal(preview.textContent,'');
  assert.equal(copy.disabled,true);
  date.value = '2028-02-29';
  date.dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.match(preview.textContent,/1 overdue · 1 due today/);
  assert.equal(get('#draft-replace').disabled,false);
  assert.equal(get('#markdown').textContent,original);
  assert.equal(get('#work-owner').value,'owner:Private group');
  get('#clear').click();
  assert.equal(get('#agenda-names').textContent,'');
  assert.equal(preview.textContent,'');
  assert.equal(copy.disabled,true);
});

test('agenda CSV follows draft exclusions and undated filters without changing calendar history', async t => {
  const editor = page(t);
  const {enter,get,w} = editor;
  const files = captureDownloads(w);
  const csv = get('#agenda-csv');
  assert.equal(csv.disabled,true);
  enter('due','2028-02-29');
  enter('owner','Private team',1);
  get('#draft-save').click();
  const saved = await files[0].text;
  const loading = agendaPicker(editor)(saved,saved);
  assert.equal(csv.disabled,true);
  await loading;
  get('#agenda-calendar').click();
  get('#agenda-names input').click();
  const owner = get('#agenda-owner');
  owner.value = '1';
  owner.dispatchEvent(new w.Event('change'));
  assert.equal(get('#agenda-calendar').disabled,true);
  const changes = get('#agenda-changes').textContent;
  assert.match(changes,/Left view/);
  csv.click();
  const rows = (await files.at(-1).text).split('\r\n');
  assert.deepEqual(rows.slice(1),[
    `${get('#agenda-date').value},2,"DNS, hosting & billing ownership",,Needs date,3,No,No,`,'',
  ]);
  assert.equal(get('#agenda-changes').textContent,changes);
  const focus = get('#agenda-focus');
  focus.value = 'due';
  focus.dispatchEvent(new w.Event('change'));
  csv.click();
  assert.equal(await files.at(-1).text,rows[0] + '\r\n');
  get('#agenda-names input:checked').click();
  assert.equal(csv.disabled,true);
  get('#agenda-restore').click();
  assert.equal(csv.disabled,false);
  assert.equal(owner.value,'');
  assert.equal(focus.value,'all');
  get('#agenda-clear').click();
  assert.equal(csv.disabled,true);
});

test('agenda calendars use only selected drafts and keep event IDs until the selection changes', async t => {
  const editor = page(t);
  const {get,w,enter,fill} = editor;
  const choose = agendaPicker(editor);
  const files = captureDownloads(w);
  const button = get('#agenda-calendar');
  assert.equal(button.disabled,true);
  fill();
  get('#draft-save').click();
  const undated = await files[0].text;
  enter('due','2028-02-29');
  enter('owner','Private team');
  enter('action','Private note');
  get('#draft-save').click();
  const dated = await files[1].text;
  enter('due','2028-03-15');
  await choose(undated);
  assert.equal(button.disabled,true);
  assert.match(get('#agenda-status').textContent,/No open sections have due dates/);
  await choose(undated,dated);
  assert.match(get('#agenda-status').textContent,/Calendar includes 1 event\./);
  get('#agenda-key').open = true;
  assert.equal(button.disabled,false);
  assert.equal(files.length,2);
  button.click();
  assert.equal(files[2].name,'handoff-agenda.ics');
  assert.equal(files[2].type,'text/calendar;charset=utf-8');
  const text = await files[2].text;
  assert.deepEqual(text.match(/^SUMMARY:.+$/gm),['SUMMARY:Draft 2: Repository & asset transfer']);
  assert.deepEqual(text.match(/^DTSTART.+$/gm),['DTSTART;VALUE=DATE:20280229']);
  assert.doesNotMatch(text,/private|Acme|Northwind|Site refresh|licensed media/i);
  const uid = text.match(/^UID:.+$/m)[0];
  const date = get('#agenda-date');
  date.value = '';
  date.dispatchEvent(new w.Event('input'));
  assert.equal(button.disabled,true);
  date.value = '2028-03-01';
  date.dispatchEvent(new w.Event('input'));
  button.click();
  assert.ok((await files[3].text).includes(uid));
  await choose(dated);
  button.click();
  assert.ok(!(await files[4].text).includes(uid));
  get('#agenda-clear').click();
  assert.equal(button.disabled,true);
  assert.equal(get('#download-dates').disabled,false);
});

test('agenda filters update copy and calendar together without renumbering matching events', async t => {
  const editor = page(t);
  const {get,w,enter} = editor;
  const files = captureDownloads(w);
  const choose = agendaPicker(editor);
  const focus = get('#agenda-focus'), date = get('#agenda-date'), calendar = get('#agenda-calendar');
  const preview = get('#agenda-preview');
  const change = (field,value) => {
    field.value = value;
    field.dispatchEvent(new w.Event('change'));
  };
  enter('owner','Private team');
  enter('due','2028-02-28');
  enter('due','2028-02-29',1);
  enter('owner','Private group',2);
  get('#draft-save').click();
  const saved = await files[0].text;
  await choose(saved);
  assert.equal(focus.value,'all');
  calendar.click();
  const ids = (await files[1].text).match(/^UID:.+$/gm);
  assert.equal(ids.length,2);
  change(focus,'gaps');
  assert.match(preview.textContent,/Showing 3 of 4 open sections .*2 undated/);
  assert.doesNotMatch(preview.textContent,/Private|Repository/);
  get('#copy-agenda').click();
  assert.equal(w.getSelection().toString(),preview.textContent);
  calendar.click();
  assert.deepEqual((await files[2].text).match(/^UID:.+$/gm),[ids[1]]);
  change(date,'2028-02-28');
  change(focus,'due');
  assert.match(preview.textContent,/Showing 1 of 4 open sections .*1 due today/);
  calendar.click();
  assert.deepEqual((await files[3].text).match(/^UID:.+$/gm),[ids[0]]);
  change(date,'2028-02-27');
  assert.match(preview.textContent,/No matching open sections/);
  assert.equal(calendar.disabled,true);
  calendar.click();
  assert.equal(files.length,4);
  change(date,'2028-02-29');
  assert.match(preview.textContent,/Showing 2 of 4 open sections .*1 overdue · 1 due today/);
  assert.equal(calendar.disabled,false);
  get('#agenda-clear').click();
  assert.equal(focus.value,'all');
  assert.equal(preview.textContent,'');
});

test('section selection follows the agenda, CSV and calendar and restores with the last download', async t => {
  const editor = page(t);
  const {get,w,enter} = editor;
  const files = captureDownloads(w);
  enter('due','2028-03-01',0);
  enter('due','2028-03-02',3);
  get('#draft-save').click();
  await agendaPicker(editor)(await files[0].text);
  const section = get('#agenda-section'), preview = get('#agenda-preview');
  const calendar = get('#agenda-calendar');
  const select = value => {
    section.value = value;
    section.dispatchEvent(new w.Event('change'));
  };
  assert.deepEqual([...section.options].map(o => o.value),['','transfer','billing','access','support']);
  calendar.click();
  const ids = (await files[1].text).match(/^UID:.+$/gm);
  select('support');
  assert.match(preview.textContent,/Showing 1 of 4 open sections/);
  assert.doesNotMatch(preview.textContent,/Repository|DNS|Agency access/);
  get('#copy-agenda').click();
  assert.equal(w.getSelection().toString(),preview.textContent);
  get('#agenda-csv').click();
  const rows = (await files[2].text).trim().split('\r\n');
  assert.equal(rows.length,2);
  assert.match(rows[1],/Post-launch support & warranty/);
  calendar.click();
  assert.deepEqual((await files[3].text).match(/^UID:.+$/gm),[ids[1]]);
  select('access');
  assert.match(preview.textContent,/Needs date · Agency access/);
  assert.equal(calendar.disabled,true);
  assert.match(get('#agenda-changes').textContent,/Left view.*Post-launch/);
  get('#agenda-restore').click();
  assert.equal(section.value,'support');
  assert.equal(get('#agenda-changes').textContent,'No calendar changes');
  assert.equal(calendar.disabled,false);
  get('#agenda-clear').click();
  assert.equal(section.value,'');
});

test('last-section agenda keeps draft numbers and excludes work hidden by owner or draft selection', async t => {
  const editor = page(t,'file:///handoff.html#example');
  const {get,w,enter} = editor;
  const files = captureDownloads(w);
  get('#draft-save').click();
  enter('action','Private second item',1);
  get('#draft-save').click();
  await agendaPicker(editor)(await files[1].text,await files[0].text);
  const focus = get('#agenda-focus'), owner = get('#agenda-owner');
  const preview = get('#agenda-preview'), calendar = get('#agenda-calendar');
  owner.value = '1';
  owner.dispatchEvent(new w.Event('change'));
  assert.match(preview.textContent,/Showing 2 of 3 open sections/);
  focus.value = 'last-section';
  focus.dispatchEvent(new w.Event('change'));
  assert.match(preview.textContent,/Showing 1 of 3 open sections .*\n- Draft 2 .*Repository & asset transfer/);
  assert.doesNotMatch(preview.textContent,/Private|logo|Design team|Example Bakery/i);
  get('#copy-agenda').click();
  assert.equal(w.getSelection().toString(),preview.textContent);
  calendar.click();
  assert.deepEqual((await files[2].text).match(/^SUMMARY:.+$/gm),['SUMMARY:Draft 2: Repository & asset transfer']);
  get('#agenda-names input[value="2"]').click();
  assert.match(preview.textContent,/No matching open sections/);
  assert.equal(calendar.disabled,true);
});

test('items-only agenda finds sections kept open solely by notes and respects the owner filter', async t => {
  const editor = page(t,'file:///handoff.html#example');
  const {get,w,enter} = editor;
  const files = captureDownloads(w);
  enter('action','Private undated item',1);
  enter('action','Private item with an unchecked task',2);
  enter('due','2028-03-01',2);
  get('#groups section:nth-of-type(3) input[type=checkbox]').click();
  get('#draft-save').click();
  await agendaPicker(editor)(await files[0].text);
  const preview = get('#agenda-preview'), calendar = get('#agenda-calendar');
  const focus = get('#agenda-focus');
  focus.value = 'items-only';
  focus.dispatchEvent(new w.Event('change'));
  assert.match(preview.textContent,/Showing 2 of 3 open sections .*1 undated/);
  assert.match(preview.textContent,/Repository & asset transfer · Open items/);
  assert.match(preview.textContent,/Needs date · DNS, hosting & billing ownership · Open items/);
  assert.doesNotMatch(preview.textContent,/unchecked|Private|logo|Design team|Example Bakery/i);
  get('#copy-agenda').click();
  assert.equal(w.getSelection().toString(),preview.textContent);
  calendar.click();
  const events = await files[1].text;
  assert.deepEqual(events.match(/^SUMMARY:.+$/gm),['SUMMARY:Draft 1: Repository & asset transfer']);
  assert.doesNotMatch(events,/Private|logo|Design team|Example Bakery/i);
  const owner = get('#agenda-owner');
  owner.value = '0';
  owner.dispatchEvent(new w.Event('change'));
  assert.match(preview.textContent,/Showing 1 of 3 open sections .*1 undated/);
  assert.equal(calendar.disabled,true);
});

test('meeting ranges allow a single day and clear stale exports when dates become invalid', async t => {
  const editor = page(t);
  const {get,w,enter} = editor;
  const files = captureDownloads(w);
  const focus = get('#agenda-focus'), start = get('#agenda-date'), end = get('#agenda-through');
  const preview = get('#agenda-preview'), copy = get('#copy-agenda'), calendar = get('#agenda-calendar');
  const change = (field,value) => {
    field.value = value;
    field.dispatchEvent(new w.Event(field === focus ? 'change' : 'input'));
  };
  enter('due','2028-02-28');
  enter('due','2028-02-29',1);
  enter('due','2028-03-01',2);
  get('#draft-save').click();
  await agendaPicker(editor)(await files[0].text);
  change(start,'2028-02-29');
  calendar.click();
  const ids = (await files[1].text).match(/^UID:.+$/gm);
  change(focus,'range');
  assert.equal(get('#agenda-range').hidden,false);
  assert.equal(end.min,start.value);
  function blocked() {
    assert.match(get('#agenda-status').textContent,/end date on or after/);
    assert.equal(preview.textContent,'');
    assert.equal(copy.disabled,true);
    assert.equal(calendar.disabled,true);
  }
  blocked();
  change(end,start.value);
  assert.match(preview.textContent,/Showing 1 of 4 open sections\n- Draft 1 · Due 2028-02-29 · DNS/);
  copy.click();
  assert.equal(w.getSelection().toString(),preview.textContent);
  calendar.click();
  assert.deepEqual((await files[2].text).match(/^UID:.+$/gm),[ids[1]]);
  change(start,'2028-03-01');
  blocked();
  change(end,'2028-03-04');
  assert.match(preview.textContent,/Draft 1 · Due 2028-03-01/);
  change(end,'');
  blocked();
  change(focus,'all');
  assert.equal(get('#agenda-range').hidden,true);
  assert.equal(calendar.disabled,false);
  change(focus,'range');
  change(end,'2028-03-04');
  get('#agenda-clear').click();
  assert.equal(end.value,'');
  assert.equal(get('#agenda-range').hidden,true);
});

test('shared dates require open work in distinct drafts and retain every matching calendar event', async t => {
  const editor = page(t);
  const {get,w,enter} = editor;
  const files = captureDownloads(w);
  const choose = agendaPicker(editor);
  const focus = get('#agenda-focus'), calendar = get('#agenda-calendar');
  const preview = get('#agenda-preview');
  get('#agenda-date').value = '2028-02-29';
  enter('due','2028-03-01');
  enter('due','2028-03-01',1);
  enter('owner','Private team',1);
  get('#draft-save').click();
  const first = await files[0].text;
  const second = JSON.parse(first);
  second.sections[0].items.forEach(item => item.checked = true);
  second.sections[1].due = '2028-02-28';
  await choose(first,JSON.stringify(second));
  focus.value = 'shared';
  focus.dispatchEvent(new w.Event('change'));
  assert.match(preview.textContent,/Showing 0 of 7 open sections .*\nNo matching open sections$/);
  assert.equal(calendar.disabled,true);

  // A follow-up reopens the matching section, even with all its checks confirmed.
  second.sections[0].action = 'Private note';
  await choose(first,JSON.stringify(second));
  assert.match(preview.textContent,/Showing 3 of 8 open sections .*0 undated/);
  assert.deepEqual(preview.textContent.match(/^- Draft \d/gm),['- Draft 1','- Draft 1','- Draft 2']);
  assert.doesNotMatch(preview.textContent,/private|2028-02-28/i);
  get('#copy-agenda').click();
  assert.equal(w.getSelection().toString(),preview.textContent);
  calendar.click();
  const shared = await files[1].text;
  assert.deepEqual(shared.match(/^DTSTART.+$/gm),Array(3).fill('DTSTART;VALUE=DATE:20280301'));
  assert.doesNotMatch(shared,/private/i);
  focus.value = 'all';
  focus.dispatchEvent(new w.Event('change'));
  calendar.click();
  const allIds = (await files[2].text).match(/^UID:.+$/gm);
  assert.deepEqual(shared.match(/^UID:.+$/gm),allIds.slice(1));
});

test('overlaps need distinct included drafts and keep calendar IDs when the selection changes', async t => {
  const editor = page(t);
  const {get,w,enter} = editor;
  const files = captureDownloads(w);
  const choose = agendaPicker(editor);
  const focus = get('#agenda-focus'), calendar = get('#agenda-calendar');
  const preview = get('#agenda-preview');
  for (const i of [0,1,2]) {
    enter('owner',i === 0 ? 'Private team A' : 'Private team B',i);
    enter('due','2028-03-01',i);
  }
  get('#draft-save').click();
  const first = await files[0].text;
  const second = JSON.parse(first);
  second.sections[0].owner = 'Private team C';
  second.sections[2].due = '';
  await choose(first,JSON.stringify(second));
  calendar.click();
  const ids = (await files[1].text).match(/^UID:.+$/gm);
  focus.value = 'overlaps';
  focus.dispatchEvent(new w.Event('change'));
  assert.equal(get('#agenda-overlaps').hidden,false);
  assert.match(preview.textContent,/Showing 3 of 8 open sections/);
  assert.deepEqual(preview.textContent.match(/Overlap \d/g),Array(3).fill('Overlap 1'));
  assert.doesNotMatch(preview.textContent,/private|Repository/i);
  get('#copy-agenda').click();
  assert.equal(w.getSelection().toString(),preview.textContent);
  calendar.click();
  const expected = [ids[1],ids[2],ids[4]];
  assert.deepEqual((await files[2].text).match(/^UID:.+$/gm),expected);
  const other = get('#agenda-names li:last-child input');
  other.click();
  assert.match(preview.textContent,/Showing 0 of 4 open sections .*\nNo matching open sections$/);
  assert.equal(calendar.disabled,true);
  other.click();
  calendar.click();
  assert.deepEqual((await files[3].text).match(/^UID:.+$/gm),expected);
  get('#agenda-clear').click();
  assert.equal(get('#agenda-overlaps').hidden,true);
});

test('invalid agenda files never leave a partial or previous report available to copy or download', async t => {
  const editor = page(t);
  const {get,w} = editor;
  const choose = agendaPicker(editor);
  const files = captureDownloads(w);
  editor.enter('due','2028-02-29');
  get('#draft-save').click();
  const good = await files[0].text;
  const malformed = new TextEncoder().encode(good.replace('"client": ""','"client": "~"'));
  malformed[malformed.indexOf(126)] = 255;
  let readOversize = false;
  for (const bad of ['Private note',good.replace('Hand over','Private edit'),
    {size:malformed.length,arrayBuffer:async () => malformed.buffer},
    {size:1048577,arrayBuffer:() => { readOversize = true; }},
    {size:10,arrayBuffer:async () => { throw new Error('Private path'); }}]) {
    await choose(good);
    assert.equal(get('#copy-agenda').disabled,false);
    assert.equal(get('#agenda-calendar').disabled,false);
    await choose(good,bad);
    assert.match(get('#agenda-status').textContent,/Could not read Draft 2/);
    assert.doesNotMatch(get('#agenda').textContent,/Private note|Private path|private-</);
    assert.equal(get('#agenda-preview').textContent,'');
    assert.equal(get('#agenda-key').hidden,true);
    assert.equal(get('#copy-agenda').disabled,true);
    assert.equal(get('#agenda-csv').disabled,true);
    assert.equal(get('#agenda-calendar').disabled,true);
  }
  assert.equal(readOversize,false);
});

test('late agenda reads cannot undo clear, reset or a newer selection', async t => {
  const editor = page(t);
  const {get,w} = editor;
  const choose = agendaPicker(editor);
  const files = captureDownloads(w);
  get('#draft-save').click();
  const good = await files[0].text;
  for (const reset of ['#agenda-clear','#clear',null]) {
    let finish;
    const pending = choose({name:'old.json',size:good.length,arrayBuffer:() => new Promise(resolve => finish = resolve)});
    if (reset) get(reset).click();
    else await choose(good,good);
    finish(new TextEncoder().encode(good).buffer);
    await pending;
    assert.doesNotMatch(get('#agenda-names').textContent,/old.json/);
    assert.equal(get('#copy-agenda').disabled,Boolean(reset));
    if (reset) assert.equal(get('#agenda-preview').textContent,'');
    else assert.match(get('#agenda-preview').textContent,/2 drafts/);
  }
});

test('snapshot warning survives filtering and copying, then clears on reselection, error or reset', async t => {
  const editor = page(t);
  const {w,get,enter,fill} = editor;
  const files = captureDownloads(w);
  const choose = agendaPicker(editor);
  fill();
  enter('due','2028-02-29');
  get('#draft-save').click();
  const first = await files[0].text;
  const closed = JSON.parse(first);
  for (const section of closed.sections) section.items.forEach(item => item.checked = true);
  const pair = [first,JSON.stringify(closed)];
  await choose(...pair);
  const warning = get('#agenda-warning');
  assert.match(warning.textContent,/Drafts 1 and 2 may belong to the same project/);
  assert.doesNotMatch(warning.textContent,/Acme|Northwind|refresh|private/i);
  const focus = get('#agenda-focus');
  focus.value = 'shared';
  focus.dispatchEvent(new w.Event('change'));
  assert.match(get('#agenda-preview').textContent,/No matching open sections/);
  get('#copy-agenda').click();
  assert.doesNotMatch(w.getSelection().toString(),/same project/);
  assert.match(warning.textContent,/Drafts 1 and 2/);
  await choose(first);
  assert.equal(warning.textContent,'');
  await choose(...pair,'invalid');
  assert.equal(warning.textContent,'');
  for (const button of ['#agenda-clear','#clear']) {
    await choose(...pair);
    assert.match(warning.textContent,/Drafts 1 and 2/);
    get(button).click();
    assert.equal(warning.textContent,'');
  }
});

test('excluding a snapshot updates warnings, shared dates and exports without changing draft or event IDs', async t => {
  const editor = page(t);
  const {get,w,enter,fill} = editor;
  const files = captureDownloads(w);
  const choose = agendaPicker(editor);
  const preview = get('#agenda-preview'), calendar = get('#agenda-calendar');
  const warning = get('#agenda-warning'), focus = get('#agenda-focus');
  fill();
  enter('due','2028-02-29');
  enter('action','Private note');
  get('#draft-save').click();
  const first = await files[0].text;
  const newer = JSON.parse(first);
  newer.sections[0].due = '2028-03-01';
  const current = get('#markdown').textContent;
  await choose(first,JSON.stringify(newer),first);
  const original = preview.textContent;
  assert.match(warning.textContent,/Drafts 1, 2, and 3/);
  calendar.click();
  const ids = (await files[1].text).match(/^UID:.+$/gm);
  assert.equal(ids.length,3);

  get('#agenda-key').open = true;
  const [one,two,three] = get('#agenda-names').querySelectorAll('input');
  two.click();
  assert.match(warning.textContent,/Drafts 1 and 3/);
  assert.match(get('#agenda-count').textContent,/2 of 3 included/);
  focus.value = 'shared';
  focus.dispatchEvent(new w.Event('change'));
  assert.match(preview.textContent,/2 drafts · Showing 2 of 8 open sections/);
  get('#copy-agenda').click();
  const copied = w.getSelection().toString();
  assert.deepEqual(copied.match(/^- Draft \d/gm),['- Draft 1','- Draft 3']);
  assert.doesNotMatch(copied,/private|Acme|Northwind|refresh|2028-03-01|same project/i);
  calendar.click();
  const selected = await files[2].text;
  assert.deepEqual(selected.match(/^UID:.+$/gm),ids.slice(0,2));
  assert.match(selected,/SUMMARY:Draft 3:/);
  assert.doesNotMatch(selected,/Draft 2|DTSTART;VALUE=DATE:20280301|private|Acme|Northwind|refresh/i);

  one.click();
  assert.equal(warning.textContent,'');
  assert.match(preview.textContent,/1 draft · Showing 0 of 4 open sections/);
  assert.equal(calendar.disabled,true);
  three.click();
  assert.equal(preview.textContent,'');
  assert.equal(get('#copy-agenda').disabled,true);
  assert.equal(calendar.disabled,true);
  assert.match(get('#agenda-status').textContent,/Include at least one draft/);
  focus.value = 'all';
  focus.dispatchEvent(new w.Event('change'));
  assert.equal(preview.textContent,'');
  three.click();
  assert.equal(get('#copy-agenda').disabled,false);
  calendar.click();
  assert.deepEqual((await files[3].text).match(/^UID:.+$/gm),[ids[1]]);
  two.click();
  one.click();
  assert.equal(preview.textContent,original);
  assert.equal(get('#markdown').textContent,current);

  one.click();
  await choose(first);
  assert.equal(get('#agenda-names input').checked,true);
  assert.match(get('#agenda-count').textContent,/1 of 1 included/);
  get('#agenda-clear').click();
  assert.equal(get('#agenda-count').textContent,'');
  assert.equal(get('#agenda-names input'),null);
});

test('private workload counts distinct drafts and open sections without changing exports', async t => {
  const editor = page(t);
  const {get,w,enter,fill} = editor;
  const files = captureDownloads(w);
  fill();
  enter('owner','Private <b>team</b>');
  enter('due','2028-02-28');
  enter('owner','  Private <b>team</b>  ',1);
  enter('due','2028-02-29',1);
  get('#draft-save').click();
  const first = JSON.parse(await files[0].text);
  first.sections[1].items.forEach(item => item.checked = true);
  first.sections[1].action = 'Private reminder';
  const second = structuredClone(first);
  second.details.project = 'Second project';
  second.sections[0].due = '2028-03-01';
  second.sections[1].action = '';
  second.sections[2].owner = 'Private <b>Team</b>';
  const date = get('#agenda-date');
  date.value = '2028-02-29';
  await agendaPicker(editor)(JSON.stringify(first),JSON.stringify(second));
  const table = get('#agenda-workload');
  const rows = () => Array.from(table.querySelectorAll('tbody tr'), row =>
    Array.from(row.cells, cell => cell.textContent));
  assert.equal(get('#agenda-owners').open,false);
  get('#agenda-owners').open = true;
  assert.equal(table.hidden,false);
  assert.equal(table.querySelector('b'),null);
  assert.deepEqual(rows(),[
    ['Owner · Private <b>team</b>','2','3','1','1','1','0'],
    ['Unassigned','2','3','0','0','0','3'],
    ['Owner · Private <b>Team</b>','1','1','0','0','0','1'],
  ]);
  get('#copy-agenda').click();
  get('#agenda-csv').click();
  get('#agenda-calendar').click();
  const copied = w.getSelection().toString();
  assert.match(copied,/7 open sections/);
  for (const text of [copied,await files[1].text,await files[2].text]) {
    assert.doesNotMatch(text,/Private|Unassigned|Open sections by owner/);
  }
  date.value = '2028-03-01';
  date.dispatchEvent(new w.Event('input'));
  assert.deepEqual(rows()[0].slice(1),['2','3','2','1','0','0']);
  get('#agenda-names input').click();
  const section = get('#agenda-section');
  section.value = 'transfer';
  section.dispatchEvent(new w.Event('change'));
  assert.deepEqual(rows(),[['Owner · Private <b>team</b>','1','1','0','1','0','0']]);
  get('#agenda-clear').click();
  assert.equal(table.hidden,true);
  assert.deepEqual(rows(),[]);
});

test('workload follows shared dates across different owners, refresh and undo', async t => {
  const editor = page(t);
  const {get,w,enter,fill} = editor;
  const files = captureDownloads(w);
  fill();
  enter('owner','Design');
  enter('due','2028-02-29');
  get('#draft-save').click();
  const first = await files[0].text;
  const other = JSON.parse(first);
  other.details.project = 'Second project';
  other.sections[0].owner = 'Billing';
  get('#agenda-focus').value = 'shared';
  await agendaPicker(editor)(first,JSON.stringify(other));
  const table = get('#agenda-workload');
  const owners = () => Array.from(table.querySelectorAll('tbody th'), cell => cell.textContent);
  assert.deepEqual(owners(),['Owner · Design','Owner · Billing']);
  const select = get('#agenda-owner');
  select.selectedIndex = 2;
  select.dispatchEvent(new w.Event('change'));
  assert.equal(table.hidden,true);
  assert.deepEqual(owners(),[]);
  get('[aria-label="Refresh Draft 2"]').click();
  other.sections[0].owner = 'Design';
  const pending = agendaPicker(editor,'#agenda-revision')(JSON.stringify(other));
  assert.equal(table.hidden,true);
  await pending;
  assert.deepEqual(owners(),['Owner · Design']);
  assert.equal(table.querySelector('tbody td').textContent,'2');
  get('#agenda-undo').click();
  assert.deepEqual(owners(),[]);
  assert.equal(table.hidden,true);
});

test('private owner selection follows draft exclusions, preserves event IDs and clears on new files', async t => {
  const editor = page(t);
  const {get,w,enter} = editor;
  const files = captureDownloads(w);
  const choose = agendaPicker(editor);
  const key = get('#agenda-owners'), select = get('#agenda-owner');
  const preview = get('#agenda-preview'), calendar = get('#agenda-calendar');
  enter('owner','Private <b>team</b>');
  enter('due','2028-03-01');
  enter('due','2028-02-29',1);
  get('#draft-save').click();
  const first = await files[0].text;
  const second = JSON.parse(first);
  second.sections[1].owner = 'Private other';
  await choose(first,JSON.stringify(second));
  assert.equal(key.open,false);
  assert.equal(key.hidden,false);
  assert.equal(get('#agenda-owner b'),null);
  assert.deepEqual([...select.options].map(o => o.text),['All sections','Unassigned','Owner · Private <b>team</b>','Owner · Private other']);
  calendar.click();
  const ids = (await files[1].text).match(/^UID:.+$/gm);
  key.open = true;
  select.selectedIndex = 2;
  select.dispatchEvent(new w.Event('change'));
  assert.match(preview.textContent,/Showing 2 of 8/);
  assert.doesNotMatch(preview.textContent,/private|billing/i);
  get('#copy-agenda').click();
  assert.equal(w.getSelection().toString(),preview.textContent);
  calendar.click();
  const events = await files[2].text;
  assert.doesNotMatch(events,/private|billing/i);
  assert.deepEqual(events.match(/^UID:.+$/gm),ids.slice(2));
  select.selectedIndex = 1;
  select.dispatchEvent(new w.Event('change'));
  assert.match(preview.textContent,/Unassigned\n.*Showing 5 of 8/);
  get('#agenda-names input').click();
  assert.equal(calendar.disabled,true);
  assert.match(preview.textContent,/Showing 2 of 4/);
  await choose(first);
  assert.equal(key.open,false);
  assert.equal(select.value,'');
  assert.doesNotMatch(key.textContent,/Private other/);
  await choose(first,'invalid');
  assert.equal(key.hidden,true);
  assert.equal(select.options.length,0);
  assert.equal(get('#agenda-owner-status').textContent,'');
});

test('adding drafts keeps filters, exclusions and event IDs even when a new deadline sorts first', async t => {
  const editor = page(t);
  const {get,w,enter,fill} = editor;
  const files = captureDownloads(w);
  const choose = agendaPicker(editor), add = agendaPicker(editor,'#agenda-more');
  const owner = get('#agenda-owner'), focus = get('#agenda-focus');
  const preview = get('#agenda-preview'), calendar = get('#agenda-calendar');
  assert.equal(get('#agenda-add').hidden,true);
  fill();
  enter('owner','Private team');
  enter('action','Private note');
  enter('due','2028-03-01');
  get('#draft-save').click();
  const first = await files[0].text;
  const earlier = JSON.parse(first);
  earlier.details.project = 'Other project';
  earlier.sections[0].due = '2028-02-29';
  earlier.sections[1].owner = 'Private second';
  await choose(first,first);
  assert.equal(get('#agenda-add').hidden,false);
  assert.equal(get('#agenda-open').textContent,'Replace drafts…');
  get('#agenda-names input').click();
  owner.selectedIndex = 2;
  owner.dispatchEvent(new w.Event('change'));
  get('#agenda-date').value = '2028-03-01';
  focus.value = 'due';
  focus.dispatchEvent(new w.Event('change'));
  calendar.click();
  const uid = (await files[1].text).match(/^UID:.+$/m)[0];

  await add(JSON.stringify(earlier),first);
  assert.equal(get('#agenda-names input').checked,false);
  assert.match(get('#agenda-count').textContent,/3 of 4 included/);
  assert.match(get('#agenda-warning').textContent,/Drafts 2 and 4/);
  assert.equal(owner.selectedIndex,2);
  assert.equal(owner.options.length,4);
  assert.equal(owner.options[3].text,'Owner · Private second');
  assert.match(preview.textContent,/Overdue or due today · Selected owner/);
  assert.deepEqual(preview.textContent.match(/^- Draft \d/gm),['- Draft 3','- Draft 2','- Draft 4']);
  get('#copy-agenda').click();
  assert.equal(w.getSelection().toString(),preview.textContent);
  calendar.click();
  const events = await files[2].text;
  const ids = events.match(/^UID:.+$/gm);
  assert.equal(new Set(ids).size,3);
  assert.equal(ids[1],uid);
  assert.doesNotMatch(events + preview.textContent,/private|Acme|Northwind|refresh|Other project|Draft 1/i);
  focus.value = 'overlaps';
  focus.dispatchEvent(new w.Event('change'));
  assert.deepEqual(preview.textContent.match(/^- Draft \d/gm),['- Draft 2','- Draft 4']);
  await choose(first);
  assert.equal(get('#agenda-warning').textContent,'');
  assert.equal(owner.value,'');
  assert.equal(owner.options.length,3);
  assert.match(get('#agenda-count').textContent,/1 of 1 included/);
});

test('a failed addition leaves no partial rows, owner options or project matches', async t => {
  const editor = page(t);
  const {get,w,enter,fill} = editor;
  const files = captureDownloads(w);
  const add = agendaPicker(editor,'#agenda-more');
  fill();
  enter('due','2028-02-29');
  get('#draft-save').click();
  const first = await files[0].text;
  await agendaPicker(editor)(first);
  const preview = get('#agenda-preview').textContent;
  const extra = JSON.parse(first);
  extra.sections[0].owner = 'Discarded team';
  await add(JSON.stringify(extra),'Private error');
  assert.match(get('#agenda-status').textContent,/Could not read Draft 3\. No drafts added/);
  assert.equal(get('#agenda-preview').textContent,preview);
  assert.equal(get('#agenda-warning').textContent,'');
  assert.equal(get('#agenda-owner').options.length,2);
  assert.equal(get('#agenda-names').children.length,1);
  assert.equal(get('#copy-agenda').disabled,false);
  assert.equal(get('#agenda-calendar').disabled,false);
  await add(first);
  assert.match(get('#agenda-warning').textContent,/Drafts 1 and 2 may/);
  assert.doesNotMatch(get('#agenda').textContent,/Discarded team|Private error/);
});

test('clear, reset and replacement take precedence over an unfinished addition', async t => {
  const editor = page(t);
  const {get,w,enter} = editor;
  const files = captureDownloads(w);
  const choose = agendaPicker(editor), add = agendaPicker(editor,'#agenda-more');
  enter('due','2028-02-29');
  get('#draft-save').click();
  const first = await files[0].text;
  for (const reset of ['#agenda-clear','#clear',null]) {
    await choose(first);
    let finish;
    const pending = add({name:'late.json',size:first.length,arrayBuffer:() => new Promise(resolve => finish = resolve)});
    get('#agenda-date').dispatchEvent(new w.Event('change'));
    assert.equal(get('#copy-agenda').disabled,true);
    assert.equal(get('#agenda-calendar').disabled,true);
    if (reset) get(reset).click();
    else await choose(first);
    finish(new TextEncoder().encode(first).buffer);
    await pending;
    assert.doesNotMatch(get('#agenda-names').textContent,/late.json/);
    assert.equal(get('#agenda-add').hidden,Boolean(reset));
    assert.equal(get('#agenda-add').disabled,false);
    assert.equal(get('#agenda-calendar').disabled,Boolean(reset));
    assert.equal(get('#agenda-names').children.length,reset ? 0 : 1);
  }
});

test('refreshing one draft preserves filters, unchecked drafts and IDs across closures and date changes', async t => {
  const editor = page(t);
  const {get,w,fill,enter} = editor;
  const files = captureDownloads(w);
  fill();
  enter('owner','Private team');
  enter('due','2028-03-01');
  enter('owner','Private team',1);
  enter('due','2028-03-02',1);
  get('#draft-save').click();
  const first = await files[0].text;
  const other = JSON.parse(first);
  other.details.project = 'Other project';
  other.sections[1].due = '';
  await agendaPicker(editor)(first,JSON.stringify(other),first);
  const revision = agendaPicker(editor,'#agenda-revision');
  const calendar = get('#agenda-calendar'), preview = get('#agenda-preview');
  const owner = get('#agenda-owner'), focus = get('#agenda-focus');
  get('#agenda-names input[value="3"]').click();
  owner.selectedIndex = 2;
  get('#agenda-date').value = '2028-03-03';
  focus.value = 'due';
  focus.dispatchEvent(new w.Event('change'));
  calendar.click();
  const ids = (await files[1].text).match(/^UID:.+$/gm);
  assert.equal(ids.length,3);
  const updated = JSON.parse(first);
  updated.sections[0].items.forEach(item => item.checked = true);
  updated.sections[1].due = '2028-03-03';
  updated.sections[1].action = 'Private note';
  const bytes = new TextEncoder().encode(JSON.stringify(updated));
  const button = get('[aria-label="Refresh Draft 1"]');
  button.click();
  await revision({name:'revised-<b>.json',size:bytes.length,arrayBuffer:async () => bytes.buffer});
  assert.match(get('#agenda-status').textContent,/Draft 1 refreshed/);
  assert.equal(get('#agenda-names bdi').textContent,'revised-<b>.json');
  assert.equal(get('#agenda-names b'),null);
  assert.equal(get('#agenda-names input[value="3"]').checked,false);
  assert.equal(get('#agenda-warning').textContent,'');
  assert.match(preview.textContent,/Overdue or due today · Selected owner/);
  assert.deepEqual(preview.textContent.match(/^- Draft \d/gm),['- Draft 2','- Draft 1']);
  assert.match(preview.textContent,/Draft 1 · Due today · DNS/);
  get('#copy-agenda').click();
  assert.equal(w.getSelection().toString(),preview.textContent);
  calendar.click();
  const events = await files[2].text;
  assert.deepEqual(events.match(/^UID:.+$/gm),[ids[1],ids[2]]);
  assert.match(events,/DTSTART;VALUE=DATE:20280303/);
  assert.doesNotMatch(events + preview.textContent,/private|revised|Acme|Northwind|refresh|Other project|Draft 3/i);
  button.click();
  await revision(first);
  calendar.click();
  assert.deepEqual((await files[3].text).match(/^UID:.+$/gm),ids);
});

test('refresh review catches hidden work and swapped checks without including private text or changing exports', async t => {
  const editor = page(t);
  const {get,w,fill} = editor;
  const files = captureDownloads(w);
  fill();
  get('#draft-save').click();
  const draft = JSON.parse(await files[0].text);
  const [transfer,billing,access,support] = draft.sections;
  transfer.due = '2028-03-01';
  billing.items[0].checked = true;
  billing.owner = 'Private team';
  access.action = 'Private note';
  support.items.forEach(item => item.checked = true);
  const first = JSON.stringify(draft);
  await agendaPicker(editor)(first,first);
  const review = get('#agenda-refresh-review'), report = get('#agenda-refresh-changes');
  assert.equal(review.hidden,true);
  get('#agenda-key').open = true;
  get('#agenda-names input[value="2"]').click();
  const preview = get('#agenda-preview').textContent;
  get('#agenda-calendar').click();
  transfer.items.forEach(item => item.checked = true);
  billing.items[0].checked = false;
  billing.items[1].checked = true;
  billing.owner = 'Other team';
  Object.assign(access,{action:'',owner:'Private team',due:'2028-03-02'});
  support.action = 'Private follow-up';
  const revision = agendaPicker(editor,'#agenda-revision');
  get('[aria-label="Refresh Draft 2"]').click();
  await revision(JSON.stringify(draft));
  assert.equal(review.hidden,false);
  assert.equal(get('#agenda-refresh-summary').textContent,'Draft 2 refresh · 4 sections changed');
  review.open = true;
  assert.equal(report.textContent,[
    'Closed · Repository & asset transfer · Was due 2028-03-01',
    'DNS, hosting & billing ownership · 1 newly confirmed · 1 reopened · Owner changed',
    'Agency access & credential rotation · Open items cleared · Owner assigned · No date → 2028-03-02',
    'Reopened · Post-launch support & warranty · Open items · Needs owner · Needs date',
  ].join('\n'));
  assert.equal(get('#agenda-changes').textContent,'No calendar changes');
  get('#copy-agenda').click();
  assert.equal(w.getSelection().toString(),preview);
  get('#agenda-calendar').click();
  assert.doesNotMatch(await files[2].text,/Draft 2|Private|Reopened|Closed|Other team|20280302/i);
  Object.assign(access,{owner:'',due:'',action:'Private edit'});
  get('[aria-label="Refresh Draft 2"]').click();
  await revision(JSON.stringify(draft));
  assert.equal(report.textContent,'Agency access & credential rotation · Open items added · Owner removed · 2028-03-02 → No date');
  billing.owner = ' Other team ';
  support.action = 'Reworded note';
  get('[aria-label="Refresh Draft 2"]').click();
  await revision(JSON.stringify(draft));
  assert.equal(report.textContent,'No changes to agenda details');
  get('#agenda-undo').click();
  assert.equal(review.hidden,true);
  assert.equal(review.open,false);
  assert.equal(report.textContent,'');
});

test('undo refresh restores one agenda file and its event IDs while keeping later additions and filters', async t => {
  const editor = page(t);
  const {get,w,fill,enter} = editor;
  const files = captureDownloads(w);
  fill();
  enter('due','2028-03-01');
  enter('owner','Original team');
  get('#draft-save').click();
  const first = await files[0].text;
  await agendaPicker(editor)(first);
  const undo = get('#agenda-undo'), calendar = get('#agenda-calendar');
  assert.equal(undo.hidden,true);
  calendar.click();
  const uid = (await files[1].text).match(/^UID:.+$/gm);
  assert.equal(uid.length,1);
  const revised = JSON.parse(first);
  revised.sections[0].due = '2028-03-03';
  const bytes = new TextEncoder().encode(JSON.stringify(revised));
  get('#agenda-names button').click();
  await agendaPicker(editor,'#agenda-revision')({name:'revision.json',size:bytes.length,arrayBuffer:async () => bytes.buffer});
  assert.equal(undo.hidden,false);
  assert.equal(undo.textContent,'Undo refresh of Draft 1');
  assert.equal(get('#agenda-names bdi').textContent,'revision.json');
  await agendaPicker(editor,'#agenda-more')(first);
  const added = get('#agenda-names input[value="2"]');
  added.click();
  get('#agenda-date').value = '2028-03-04';
  get('#agenda-focus').value = 'due';
  const owner = get('#agenda-owner');
  owner.selectedIndex = 2;
  owner.dispatchEvent(new w.Event('change'));
  assert.match(get('#agenda-changes').textContent,/Moved · 2028-03-01 → 2028-03-03/);
  undo.click();
  assert.equal(undo.hidden,true);
  assert.equal(get('#agenda-names bdi').textContent,'private-<b>0</b>.json');
  assert.equal(get('#agenda-names b'),null);
  assert.equal(get('#agenda-names').children.length,2);
  assert.equal(added.checked,false);
  assert.equal(get('#agenda-changes').textContent,'No calendar changes');
  const report = get('#agenda-preview').textContent;
  assert.match(report,/Overdue or due today · Selected owner/);
  assert.match(report,/Draft 1 · Overdue \(2028-03-01\)/);
  calendar.click();
  const restored = await files[2].text;
  assert.deepEqual(restored.match(/^UID:.+$/gm),uid);
  assert.match(restored,/DTSTART;VALUE=DATE:20280301/);
  assert.doesNotMatch(restored + report,/Draft 2|Original team|private-|revision.json|Acme/i);
});

test('only the last successful refresh can be undone and a removed owner stays selected', async t => {
  const editor = page(t);
  const {get,w,fill,enter} = editor;
  const files = captureDownloads(w);
  fill();
  enter('due','2028-03-01');
  get('#draft-save').click();
  const first = await files[0].text;
  const choose = agendaPicker(editor), revision = agendaPicker(editor,'#agenda-revision');
  const undo = get('#agenda-undo'), owner = get('#agenda-owner');
  const changed = JSON.parse(first);
  changed.sections[0].due = '2028-03-02';
  get('#agenda-date').value = '2028-03-04';
  await choose(first,first);
  get('[aria-label="Refresh Draft 1"]').click();
  await revision(JSON.stringify(changed));
  changed.sections[0].owner = 'Incoming team';
  get('[aria-label="Refresh Draft 2"]').click();
  await revision(JSON.stringify(changed));
  owner.selectedIndex = 2;
  owner.dispatchEvent(new w.Event('change'));
  get('[aria-label="Refresh Draft 1"]').click();
  const pending = revision('bad JSON');
  assert.equal(undo.disabled,true);
  await pending;
  assert.equal(undo.textContent,'Undo refresh of Draft 2');
  assert.equal(get('#agenda-refresh-summary').textContent,'Draft 2 refresh · 1 section changed');
  assert.match(get('#agenda-refresh-changes').textContent,/Owner assigned · 2028-03-01 → 2028-03-02/);
  undo.click();
  assert.equal(owner.selectedOptions[0].text,'Owner · Incoming team');
  assert.match(get('#agenda-preview').textContent,/No matching open sections/);
  assert.equal(get('#agenda-calendar').disabled,true);
  owner.value = '';
  owner.dispatchEvent(new w.Event('change'));
  assert.match(get('#agenda-preview').textContent,/Draft 2 .*2028-03-01.*\n- Draft 1 .*2028-03-02/);
  assert.equal(undo.hidden,true);
  for (const reset of ['#agenda-clear','#clear',null]) {
    await choose(first);
    get('#agenda-names button').click();
    await revision(JSON.stringify(changed));
    assert.equal(undo.hidden,false);
    if (reset) get(reset).click();
    else await choose(first);
    assert.equal(undo.hidden,true);
    assert.equal(undo.textContent,'');
    assert.equal(get('#agenda-refresh-review').hidden,true);
    assert.equal(get('#agenda-refresh-changes').textContent,'');
  }
});

test('agenda compares dates by draft and section across refreshes without exporting the history', async t => {
  const editor = page(t);
  const {get,w,fill,enter} = editor;
  const files = captureDownloads(w);
  fill();
  enter('due','2028-02-29');
  enter('due','2028-03-01',1);
  enter('owner','Private team',1);
  enter('action','Private note',1);
  get('#draft-save').click();
  const first = await files[0].text;
  await agendaPicker(editor)(first,first);
  const panel = get('#agenda-comparison'), report = get('#agenda-changes');
  const calendar = get('#agenda-calendar');
  assert.equal(panel.hidden,true);
  calendar.click();
  assert.equal(panel.hidden,false);
  assert.equal(panel.open,false);
  assert.equal(report.textContent,'No calendar changes');
  panel.open = true;
  const updated = JSON.parse(first);
  updated.sections[0].items.forEach(item => item.checked = true);
  updated.sections[1].due = '2028-02-28';
  updated.sections[3].due = '2028-02-29';
  get('[aria-label="Refresh Draft 2"]').click();
  await agendaPicker(editor,'#agenda-revision')(JSON.stringify(updated));
  assert.equal(report.textContent,[
    '- Left view · 2028-02-29 · Draft 2: Repository & asset transfer',
    '- Moved · 2028-03-01 → 2028-02-28 · Draft 2: DNS, hosting & billing ownership',
    '- Entered view · 2028-02-29 · Draft 2: Post-launch support & warranty',
  ].join('\n'));
  assert.equal(get('#agenda-change-count').textContent,' · 3');
  get('#copy-agenda').click();
  assert.equal(w.getSelection().toString(),get('#agenda-preview').textContent);
  calendar.click();
  assert.doesNotMatch(await files[2].text,/Draft 2: Repository|Left view|Moved|Entered view|Private/i);
  assert.equal(report.textContent,'No calendar changes');
  get('[aria-label="Refresh Draft 2"]').click();
  await agendaPicker(editor,'#agenda-revision')(first);
  assert.match(report.textContent,/Moved · 2028-02-28 → 2028-03-01/);
});

test('restore calendar filters isolates revised deadlines while keeping later drafts available', async t => {
  const editor = page(t);
  const {get,w,fill,enter} = editor;
  const files = captureDownloads(w);
  fill();
  enter('due','2028-02-29');
  enter('owner','Private team');
  enter('due','2028-03-01',1);
  get('#draft-save').click();
  const first = await files[0].text;
  await agendaPicker(editor)(first,first);
  const calendar = get('#agenda-calendar'), restore = get('#agenda-restore');
  const focus = get('#agenda-focus'), owner = get('#agenda-owner');
  const date = get('#agenda-date'), through = get('#agenda-through');
  const box = n => get(`#agenda-names input[value="${n}"]`);
  assert.equal(restore.hidden,true);
  date.value = '2028-02-28';
  through.value = '2028-03-01';
  focus.value = 'range';
  owner.selectedIndex = 2;
  box(1).click();
  calendar.click();
  assert.equal(restore.hidden,false);
  const uid = (await files[1].text).match(/^UID:.+$/gm);
  assert.equal(uid.length,1);

  date.value = '2028-04-01';
  through.value = '';
  focus.value = 'all';
  owner.value = '';
  box(1).click();
  await agendaPicker(editor,'#agenda-more')(first);
  const updated = JSON.parse(first);
  updated.sections[0].due = '2028-03-01';
  get('[aria-label="Refresh Draft 2"]').click();
  const pending = agendaPicker(editor,'#agenda-revision')(JSON.stringify(updated));
  assert.equal(restore.disabled,true);
  await pending;
  for (const n of [1,2,3]) box(n).click();
  assert.equal(get('#agenda-comparison').hidden,true);
  restore.click();
  assert.deepEqual([date.value,through.value,focus.value,owner.selectedIndex],['2028-02-28','2028-03-01','range',2]);
  assert.deepEqual([1,2,3].map(n => box(n).checked),[false,true,false]);
  assert.equal(get('#agenda-warning').textContent,'');
  assert.equal(get('#agenda-changes').textContent,'- Moved · 2028-02-29 → 2028-03-01 · Draft 2: Repository & asset transfer');
  assert.equal(files.length,2);
  calendar.click();
  const revised = await files[2].text;
  assert.deepEqual(revised.match(/^UID:.+$/gm),uid);
  assert.match(revised,/DTSTART;VALUE=DATE:20280301/);
  assert.doesNotMatch(revised + get('#agenda-preview').textContent,/Private|Draft [13]|DNS|Acme/i);
});

test('restoring an inactive owner cannot expose another team’s work and a new download replaces the filters', async t => {
  const editor = page(t);
  const {get,w,fill,enter} = editor;
  const files = captureDownloads(w);
  fill();
  enter('owner','Former team');
  enter('due','2028-03-01');
  get('#draft-save').click();
  const first = await files[0].text;
  await agendaPicker(editor)(first);
  const owner = get('#agenda-owner'), restore = get('#agenda-restore');
  owner.selectedIndex = 2;
  owner.dispatchEvent(new w.Event('change'));
  get('#agenda-calendar').click();
  owner.value = '';
  const updated = JSON.parse(first);
  updated.sections[0].owner = 'Incoming team';
  get('#agenda-names button').click();
  await agendaPicker(editor,'#agenda-revision')(JSON.stringify(updated));
  assert.doesNotMatch(owner.textContent,/Former team/);
  restore.click();
  assert.equal(owner.selectedOptions[0].text,'Owner · Former team');
  assert.match(get('#agenda-preview').textContent,/No matching open sections/);
  assert.match(get('#agenda-changes').textContent,/Left view/);
  assert.equal(get('#agenda-calendar').disabled,true);
  owner.value = '';
  owner.dispatchEvent(new w.Event('change'));
  get('#agenda-calendar').click();
  owner.value = '0';
  owner.dispatchEvent(new w.Event('change'));
  restore.click();
  assert.equal(owner.value,'');
  assert.equal(get('#agenda-changes').textContent,'No calendar changes');
  get('#agenda-clear').click();
  assert.equal(restore.hidden,true);
});

test('agenda comparison distinguishes an empty view from invalid input and forgets replaced files', async t => {
  const editor = page(t);
  const {get,w,enter} = editor;
  const files = captureDownloads(w);
  enter('due','2028-02-29');
  get('#draft-save').click();
  const first = await files[0].text;
  const choose = agendaPicker(editor), add = agendaPicker(editor,'#agenda-more');
  await choose(first);
  const panel = get('#agenda-comparison'), report = get('#agenda-changes');
  const calendar = get('#agenda-calendar'), focus = get('#agenda-focus');
  calendar.click();
  await add(first);
  assert.match(report.textContent,/Entered view .*Draft 2/);
  get('#agenda-names input').click();
  assert.match(report.textContent,/Left view .*Draft 1/);
  focus.value = 'shared';
  focus.dispatchEvent(new w.Event('change'));
  assert.equal(calendar.disabled,true);
  const empty = '- Left view · 2028-02-29 · Draft 1: Repository & asset transfer';
  assert.equal(report.textContent,empty);
  const second = get('#agenda-names input[value="2"]');
  second.click();
  assert.equal(panel.hidden,true);
  assert.equal(report.textContent,'');
  second.click();
  assert.equal(report.textContent,empty);
  const pending = add('invalid');
  assert.equal(panel.hidden,true);
  await pending;
  assert.equal(report.textContent,empty);
  panel.open = true;
  await choose(first);
  assert.equal(get('#agenda-restore').hidden,true);
  assert.equal(panel.hidden,true);
  assert.equal(panel.open,false);
  assert.equal(report.textContent,'');
});

test('refresh never widens a selected owner filter when work changes hands', async t => {
  const editor = page(t);
  const {get,w,fill,enter} = editor;
  const files = captureDownloads(w);
  fill();
  enter('owner','Former team');
  enter('due','2028-03-01');
  get('#draft-save').click();
  const first = await files[0].text;
  await agendaPicker(editor)(first);
  const owner = get('#agenda-owner');
  owner.selectedIndex = 2;
  const updated = JSON.parse(first);
  updated.sections[0].owner = 'Incoming team';
  get('#agenda-names button').click();
  await agendaPicker(editor,'#agenda-revision')(JSON.stringify(updated));
  assert.equal(owner.options[owner.selectedIndex].text,'Owner · Former team');
  assert.match(get('#agenda-preview').textContent,/No matching open sections/);
  assert.equal(get('#agenda-calendar').disabled,true);
  owner.selectedIndex = 3;
  owner.dispatchEvent(new w.Event('change'));
  assert.equal(owner.options[owner.selectedIndex].text,'Owner · Incoming team');
  assert.equal(get('#agenda-calendar').disabled,false);
  assert.match(get('#agenda-preview').textContent,/Draft 1 .*Repository/);
});

test('only matching revisions can replace a named draft and pending reads cannot undo a reset', async t => {
  const editor = page(t);
  const {get,w,fill,enter} = editor;
  const files = captureDownloads(w);
  fill();
  enter('due','2028-02-29');
  get('#draft-save').click();
  const first = await files[0].text;
  const choose = agendaPicker(editor), revision = agendaPicker(editor,'#agenda-revision');
  const other = JSON.parse(first);
  other.details.project = 'Other project';
  other.sections[0].owner = 'Other team';
  const unnamed = JSON.parse(first);
  unnamed.details.project = ' ';
  await choose(JSON.stringify(unnamed),first,JSON.stringify(other));
  assert.equal(get('#agenda-names li:first-child button'),null);
  const button = get('[aria-label="Refresh Draft 2"]');
  const state = () => ['#agenda-names','#agenda-preview','#agenda-warning','#agenda-owner','#markdown']
    .map(selector => get(selector).textContent);
  const original = state();
  for (const bad of [JSON.stringify(other),JSON.stringify(unnamed),'bad JSON',{size:1048577}]) {
    button.click();
    await revision(bad);
    assert.match(get('#agenda-status').textContent,/Draft 2 unchanged/);
    assert.deepEqual(state(),original);
    assert.equal(get('#copy-agenda').disabled,false);
    assert.equal(get('#agenda-calendar').disabled,false);
  }
  for (const reset of ['#agenda-clear','#clear',null]) {
    await choose(first);
    get('#agenda-names button').click();
    let finish;
    const pending = revision({name:'late.json',size:first.length,arrayBuffer:() => new Promise(resolve => finish = resolve)});
    assert.equal(get('#agenda-add').disabled,true);
    assert.equal(get('#agenda-names button').disabled,true);
    assert.equal(get('#copy-agenda').disabled,true);
    assert.equal(get('#agenda-calendar').disabled,true);
    if (reset) get(reset).click();
    else await choose(first,first);
    finish(new TextEncoder().encode(first).buffer);
    await pending;
    assert.doesNotMatch(get('#agenda-names').textContent,/late.json/);
    assert.equal(get('#agenda-names').children.length,reset ? 0 : 2);
  }
});

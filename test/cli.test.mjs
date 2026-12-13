import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, linkSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createKit} from '../dist/core.js';

const base = ['--client','Acme Bakery','--agency','Northwind Studio'];
const run = (...args) => spawnSync(process.execPath, ['dist/cli.js', ...args], {encoding:'utf8'});

function draft(preset) {
  const kit = createKit();
  return {
    format:'offboardfirst-v1', preset,
    details:Object.fromEntries(kit.draftFields.map(name => [name,'Private'])),
    sections:kit.sections(preset).map(({title,items}) => ({
      title, owner:'', due:'', action:'', items:items.map(text => ({text,checked:false})),
    })),
  };
}

for (const [preset, detail] of [['website', 'licensed media'], ['webapp', 'deployment runbook'], ['retainer', 'final report']]) {
  test(`${preset} bundle contains editable tasks and client message`, () => {
    const result = run('bundle','--preset',preset,...base);
    assert.equal(result.status,0,result.stderr);
    assert.ok(result.stdout.includes(detail));
    assert.equal(result.stdout.match(/^- \[ \]/gm).length,12);
    assert.match(result.stdout,/not a legal contract or legal advice/);
    assert.match(result.stdout,/Hi Acme Bakery,/);
    assert.match(result.stdout,/Northwind Studio/);
    assert.match(result.stdout,/\[Confirm contact\]/);
    assert.doesNotMatch(result.stdout,/\\\[/);
  });
}
test('draft bundles require a new output file and reject conflicting or incomplete input', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'snapshot.json'), out = join(dir,'handoff.md');
  const saved = draft('website');
  const original = JSON.stringify(saved);
  writeFileSync(path,original);
  function reject(reason,...args) {
    const result = run('bundle','--draft',path,...args);
    assert.equal(result.status,2);
    assert.equal(result.stdout,'');
    assert.match(result.stderr,reason);
    assert.doesNotMatch(result.stderr,/Private/);
    assert.equal(existsSync(out),false);
  }
  reject(/--out is required/);
  reject(/EEXIST/,'--out',path);
  assert.equal(readFileSync(path,'utf8'),original);
  for (const flag of ['preset','client','agency','project','warranty','contact']) {
    reject(/cannot combine/i,'--out',out,'--'+flag,'Private');
  }
  for (const name of ['agency','client']) {
    writeFileSync(path,JSON.stringify({...saved,details:{...saved.details,[name]:'   '}}));
    reject(/client and agency/i,'--out',out);
  }
  saved.sections[0].items[0].text = 'Private edit';
  writeFileSync(path,JSON.stringify(saved));
  reject(/Could not read draft/,'--out',out);
});
test('work rejects ambiguous filters, empty results and invalid drafts without exposing tasks', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'draft.json'), out = join(dir,'tasks.txt');
  const saved = draft('webapp');
  saved.sections[0].owner = 'Private team';
  saved.sections[0].action = 'Private note';
  const original = JSON.stringify(saved);
  writeFileSync(path,original);
  function reject(reason,...args) {
    const result = run('work','--draft',path,...args);
    assert.equal(result.status,2);
    assert.equal(result.stdout,'');
    assert.match(result.stderr,reason);
    assert.doesNotMatch(result.stderr,/private|deployment runbook/i);
    assert.equal(existsSync(out),false);
  }
  reject(/--out is required/);
  reject(/EEXIST/,'--out',path);
  assert.equal(readFileSync(path,'utf8'),original);
  reject(/either --owner or --unassigned/,'--owner','Private team','--unassigned','--out',out);
  reject(/Duplicate option/,'--unassigned','--out',out,'--unassigned');
  reject(/Duplicate option/,'--omit-owners-and-notes','--out',out,'--omit-owners-and-notes');
  reject(/either --due-by or --undated/,'--undated','--due-by','2028-02-29','--out',out);
  reject(/either --due-from or --undated/,'--undated','--due-from','2028-02-29','--out',out);
  reject(/--due-from must be on or before --due-by/,'--due-from','2028-03-01','--due-by','2028-02-29','--out',out);
  reject(/Missing value/,'--due-from','--out',out);
  reject(/Duplicate option/,'--due-from','2028-02-29','--due-from','2028-03-01','--out',out);
  reject(/Duplicate option/,'--undated','--out',out,'--undated');
  reject(/No open work/,'--since',path,'--out',out);
  reject(/--include-reassigned requires --since/,'--include-reassigned','--out',out);
  reject(/Duplicate option/,'--include-reassigned','--include-reassigned','--out',out);
  const earlier = join(dir,'earlier.json');
  reject(/Could not read --since draft/,'--since',earlier,'--out',out);
  for (const other of [draft('retainer'), {...saved,details:{...saved.details,client:'Private other'}}]) {
    writeFileSync(earlier,JSON.stringify(other));
    reject(/matching drafts/,'--since',earlier,'--out',out);
  }
  reject(/Missing value/,'--due-by','--out',out);
  for (const date of ['2027-02-29','2028-2-1','Private']) {
    reject(/--due-by YYYY-MM-DD/,'--due-by',date,'--out',out);
    reject(/--due-from YYYY-MM-DD/,'--due-from',date,'--out',out);
  }
  reject(/No open work/,'--out',out,'--due-from','2028-02-29');
  reject(/No open work/,'--out',out,'--due-by','2028-02-29');
  reject(/No open work/,'--out',out,'--owner','Other team','--omit-owners-and-notes');
  reject(/Missing value/,'--out',out,'--owner','  ');
  reject(/Choose --format/,'--out',out,'--format','pdf');
  reject(/--out is required/,'--format','html');
  reject(/No open work/,'--out',out,'--format','html','--owner','Other team');
  reject(/No open work/,'--out',out,'--owner','private team');
  for (const section of saved.sections) {
    section.items.forEach(item => item.checked = true);
    section.action = ' ';
  }
  writeFileSync(path,JSON.stringify(saved));
  reject(/No open work/,'--out',out);
  saved.sections[0].due = '2028-02-31';
  writeFileSync(path,JSON.stringify(saved));
  reject(/Could not read draft/,'--out',out);
  reject(/Could not read draft/,'--out',out,'--omit-owners-and-notes');
});
test('handouts require a valid named draft and a new output file', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'snapshot.json'), out = join(dir,'handoff.html');
  const saved = draft('retainer');
  const original = JSON.stringify(saved);
  writeFileSync(path,original);
  function reject(reason,...args) {
    const result = run('handout',...args);
    assert.equal(result.status,2);
    assert.equal(result.stdout,'');
    assert.match(result.stderr,reason);
    assert.doesNotMatch(result.stderr,/Private/);
    assert.equal(existsSync(out),false);
  }
  reject(/--out is required/,'--draft',path);
  reject(/--draft is required/,'--out',out);
  reject(/EEXIST/,'--draft',path,'--out',path);
  assert.equal(readFileSync(path,'utf8'),original);
  reject(/Unsupported option/,'--draft',path,'--out',out,'--client','Private');
  saved.details.agency = '   ';
  writeFileSync(path,JSON.stringify(saved));
  reject(/client and agency/i,'--draft',path,'--out',out);
  saved.sections[0].due = '2028-02-31';
  writeFileSync(path,JSON.stringify(saved));
  reject(/Could not read draft/,'--draft',path,'--out',out);
});
test('audit lists ownership and support checks', () => {
  const result = run('audit');
  assert.equal(result.status,0);
  assert.match(result.stdout,/Day-one offboarding audit/);
  assert.match(result.stdout,/domain, hosting, billing/);
  assert.match(result.stdout,/Support dates/);
});
test('unknown preset exits 2 and emits no bundle', () => {
  for (const preset of ['unknown','constructor']) {
    const result = run('bundle','--preset',preset,...base);
    assert.equal(result.status,2);
    assert.match(result.stderr,/Unknown preset/);
    assert.equal(result.stdout,'');
  }
});
test('status rejects unreadable and malformed drafts without printing input or creating a report', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'sample-client.json');
  const out = join(dir,'status.txt');
  assert.equal(run('status').status,2);
  for (const text of [null,'sample-client data','{"client":"sample-client"}']) {
    if (text !== null) writeFileSync(path,text);
    const result = run('status','--draft',path,'--out',out);
    assert.equal(result.status,2);
    assert.equal(result.stdout,'');
    assert.match(result.stderr,/Could not read draft/);
    assert.doesNotMatch(result.stderr,/sample-client/);
    assert.equal(existsSync(out),false);
  }
});
test('overlaps distinguish teams on one date and omit unrelated work from agenda exports', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const first = draft('website'), second = draft('webapp'), third = draft('retainer');
  const day = '2028-02-29';
  for (const file of [first,second,third]) {
    for (const section of file.sections) section.due = day;
  }
  first.sections[0].owner = ' Private Design ';
  first.sections[1].owner = 'Private Billing';
  second.sections[0].owner = 'Private Billing';
  second.sections[1].owner = 'Private Design';
  second.sections[1].items.forEach(item => item.checked = true);
  second.sections[1].action = 'Private note';
  third.sections[0].owner = 'private design';
  Object.assign(third.sections[1],{owner:'Private Design',due:'2028-03-01'});
  third.sections[2].owner = 'Private Billing';
  third.sections[2].items.forEach(item => item.checked = true);
  for (const file of [first,second]) Object.assign(file.sections[3],{owner:'Private Design',due:''});

  const input = createKit().agendaInput();
  const args = [first,second,third].flatMap((file,i) => {
    input.add(file);
    const path = join(dir,`private-${i}.json`);
    writeFileSync(path,JSON.stringify(file));
    return ['--draft',path];
  });
  assert.doesNotMatch(JSON.stringify(input.groups),/private/i);
  args.push('--focus','overlaps');
  const report = run('agenda',...args,'--as-of',day);
  assert.equal(report.status,0,report.stderr);
  assert.equal(report.stdout,[
    'Handoff agenda · 2028-02-29 · Same owner and date across drafts',
    '3 drafts · Showing 4 of 11 open sections · 0 overdue · 4 due today · 0 undated',
    '- Draft 1 · Due today · Overlap 1 · Repository & asset transfer · 3 unchecked',
    '- Draft 1 · Due today · Overlap 2 · DNS, hosting & billing ownership · 3 unchecked',
    '- Draft 2 · Due today · Overlap 2 · Repository & asset transfer · 3 unchecked',
    '- Draft 2 · Due today · Overlap 1 · DNS, hosting & billing ownership · Open items',
    '',
  ].join('\n'));
  const csv = run('agenda',...args,'--as-of',day,'--format','csv');
  assert.equal(csv.status,0,csv.stderr);
  assert.deepEqual(csv.stdout.trimEnd().split('\r\n').slice(1),[
    '2028-02-29,1,"Repository & asset transfer",2028-02-29,Due today,3,No,No,1',
    '2028-02-29,1,"DNS, hosting & billing ownership",2028-02-29,Due today,3,No,No,2',
    '2028-02-29,2,"Repository & asset transfer",2028-02-29,Due today,3,No,No,2',
    '2028-02-29,2,"DNS, hosting & billing ownership",2028-02-29,Due today,0,Yes,No,1',
  ]);
  const out = join(dir,'matches.ics');
  const result = run('calendar',...args,'--out',out);
  assert.equal(result.status,0,result.stderr);
  const events = readFileSync(out,'utf8');
  assert.doesNotMatch(events,/private|Draft 3|Overlap|20280301/i);
  assert.deepEqual(events.match(/^DTSTART.+$/gm),Array(4).fill('DTSTART;VALUE=DATE:20280229'));
});

test('agenda merges open sections by date and keeps input order for ties without revealing free text', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const first = draft('website'), second = draft('retainer'), third = draft('webapp');
  for (const file of [first,second,third]) {
    for (const section of file.sections) section.items.forEach(item => item.checked = true);
  }
  Object.assign(first.sections[0],{owner:'Private team',action:'Private note',due:'2028-02-29'});
  first.sections[1].items[0].checked = false;
  first.sections[2].due = '2028-01-01'; // No open work in this section.
  first.sections[3].items[1].checked = false;
  first.sections[3].due = '2028-03-01';
  third.sections[0].items[0].checked = false;
  third.sections[0].due = '2028-02-28';
  third.sections[3].items[2].checked = false;
  third.sections[3].due = '2028-02-29';
  const args = [first,second,third].flatMap((file,i) => {
    const path = join(dir,`private-${i}.json`);
    writeFileSync(path,JSON.stringify(file));
    return ['--draft',path];
  });
  const agenda = (...extra) => run('agenda','--as-of','2028-02-29',...extra);
  const expected = [
    'Handoff agenda · 2028-02-29',
    '3 drafts · 5 open sections · 1 overdue · 2 due today · 1 undated',
    '- Draft 3 · Overdue (2028-02-28) · Repository & asset transfer · 1 unchecked · Needs owner',
    '- Draft 1 · Due today · Repository & asset transfer · Open items',
    '- Draft 3 · Due today · Post-launch support & warranty · 1 unchecked · Needs owner',
    '- Draft 1 · Due 2028-03-01 · Post-launch support & warranty · 1 unchecked · Needs owner',
    '- Draft 1 · Needs date · DNS, hosting & billing ownership · 1 unchecked · Needs owner',
    '',
  ].join('\n');
  const result = agenda(...args);
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stdout,expected);
  assert.equal(result.stderr,'');
  assert.equal(agenda(...args,'--focus','all').stdout,expected);
  const rows = expected.split('\n').slice(2,-1);
  assert.equal(agenda(...args,'--focus','due').stdout,[
    'Handoff agenda · 2028-02-29 · Overdue or due today',
    '3 drafts · Showing 3 of 5 open sections · 1 overdue · 2 due today · 0 undated',
    ...rows.slice(0,3),'',
  ].join('\n'));
  assert.equal(agenda(...args,'--focus','gaps').stdout,[
    'Handoff agenda · 2028-02-29 · Missing owner or date',
    '3 drafts · Showing 4 of 5 open sections · 1 overdue · 1 due today · 1 undated',
    rows[0],...rows.slice(2),'',
  ].join('\n'));
  assert.equal(agenda(...args,'--focus','items-only').stdout,[
    'Handoff agenda · 2028-02-29 · All checks confirmed, items still open',
    '3 drafts · Showing 1 of 5 open sections · 0 overdue · 1 due today · 0 undated',
    rows[1],'',
  ].join('\n'));
  assert.equal(agenda(...args,'--focus','shared').stdout,[
    'Handoff agenda · 2028-02-29 · Dates shared across drafts',
    '3 drafts · Showing 2 of 5 open sections · 0 overdue · 2 due today · 0 undated',
    rows[1],rows[2],'',
  ].join('\n'));
  const none = run('agenda',...args,'--focus','due','--as-of','2028-02-27');
  assert.match(none.stdout,/Showing 0 of 5 open sections .*\nNo matching open sections\n$/);
  const out = join(dir,'agenda.txt');
  assert.equal(agenda(...args,'--out',out).status,0);
  assert.equal(agenda(...args.slice(2,4),'--out',out).status,2);
  assert.equal(readFileSync(out,'utf8'),expected);
  assert.match(agenda(...args.slice(2,4)).stdout,/1 draft · 0 open sections .*\nNo open work\n$/);
});

test('agenda CSV keeps undated and note-only work, omits private fields and respects empty filters', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'private.json'), out = join(dir,'agenda.csv');
  const saved = draft('website');
  Object.assign(saved.sections[0],{owner:'Private team',action:'=Private note',due:'2028-02-29'});
  saved.sections[0].items.forEach(item => item.checked = true);
  saved.sections[2].due = '2028-03-01';
  saved.sections[3].due = '2028-02-28';
  writeFileSync(path,JSON.stringify(saved));
  const args = ['--draft',path,'--as-of','2028-02-29'];
  const csv = (...extra) => run('agenda',...args,'--format','csv',...extra);
  const header = 'Meeting date,Draft,Section,Due date,Timing,Unchecked,Open items,Needs owner,Overlap\r\n';
  const rows = [
    '2028-02-29,1,"Post-launch support & warranty",2028-02-28,Overdue,3,No,Yes,',
    '2028-02-29,1,"Repository & asset transfer",2028-02-29,Due today,0,Yes,No,',
    '2028-02-29,1,"Agency access & credential rotation",2028-03-01,Upcoming,3,No,Yes,',
    '2028-02-29,1,"DNS, hosting & billing ownership",,Needs date,3,No,Yes,',
  ];
  assert.equal(csv().stdout,header + rows.join('\r\n') + '\r\n');
  assert.equal(csv('--owner','Private team').stdout,header + rows[1] + '\r\n');
  assert.equal(csv('--focus','shared').stdout,header);
  assert.equal(run('agenda',...args,'--format','html','--out',out).status,2);
  assert.equal(existsSync(out),false);
  assert.equal(csv('--focus','items-only','--out',out).status,0);
  assert.equal(csv('--out',out).status,2);
  assert.equal(readFileSync(out,'utf8'),header + rows[1] + '\r\n');
});

test('agenda section filter narrows shared dates across project types and validates both commands', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const day = '2028-02-29';
  const args = ['website','webapp','retainer'].flatMap((preset,i) => {
    const saved = draft(preset);
    Object.assign(saved.sections[1],{owner:'Private team',due:i === 1 ? '' : day});
    Object.assign(saved.sections[0],{owner:'Private team',due:day});
    const path = join(dir,preset + '.json');
    writeFileSync(path,JSON.stringify(saved));
    return ['--draft',path];
  });
  const billing = [...args,'--section','billing','--owner','Private team'];
  const report = run('agenda',...billing,'--as-of',day);
  assert.equal(report.status,0,report.stderr);
  assert.match(report.stdout,/DNS, hosting & billing ownership · Selected owner\n3 drafts · Showing 3 of 12 open sections/);
  assert.match(report.stdout,/- Draft 2 · Needs date · DNS/);
  assert.doesNotMatch(report.stdout,/Private|Repository/);
  const csv = run('agenda',...billing,'--focus','overlaps','--format','csv','--as-of',day);
  assert.equal(csv.status,0,csv.stderr);
  assert.deepEqual(csv.stdout.trim().split('\r\n').slice(1),[1,3].map(n =>
    `${day},${n},"DNS, hosting & billing ownership",${day},Due today,3,No,No,1`));
  const out = join(dir,'billing.ics');
  for (const command of ['agenda','calendar']) {
    const bad = run(command,...args,'--section','Private typo','--out',out);
    assert.equal(bad.status,2);
    assert.match(bad.stderr,/--section/);
    assert.doesNotMatch(bad.stderr,/Private/);
    assert.equal(existsSync(out),false);
  }
  const calendar = run('calendar',...billing,'--focus','shared','--out',out);
  assert.equal(calendar.status,0,calendar.stderr);
  assert.deepEqual(readFileSync(out,'utf8').match(/^SUMMARY:.+$/gm),
    [1,3].map(n => `SUMMARY:Draft ${n}: DNS\\, hosting & billing ownership`));
  for (const focus of ['shared','overlaps','last-section']) {
    const result = run('agenda',...args.slice(0,4),'--section','billing','--focus',focus);
    assert.match(result.stdout,/No matching open sections/);
  }
});

test('last-section counts the entire draft even when an owner or calendar hides other work', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const busy = draft('website'), notes = draft('webapp'), checks = draft('retainer');
  const closed = draft('website');
  closed.details.project = 'Finished';
  const drafts = [busy,closed,notes,checks];
  for (const file of drafts) {
    for (const section of file.sections) section.items.forEach(item => item.checked = true);
  }
  const transfer = {owner:'Private team',action:'Private note',due:'2028-02-29'};
  Object.assign(busy.sections[0],transfer);
  busy.sections[1].items[0].checked = false;
  Object.assign(notes.sections[0],transfer);
  notes.sections[1].due = '2028-02-28';
  checks.sections[1].items[0].checked = checks.sections[1].items[1].checked = false;
  const args = drafts.flatMap((file,i) => {
    const path = join(dir,`private-${i}.json`);
    writeFileSync(path,JSON.stringify(file));
    return ['--draft',path];
  });
  args.push('--focus','last-section');
  const report = run('agenda',...args,'--as-of','2028-02-29');
  assert.equal(report.status,0,report.stderr);
  assert.equal(report.stdout,[
    'Handoff agenda · 2028-02-29 · Drafts with one open section',
    '4 drafts · Showing 2 of 4 open sections · 0 overdue · 1 due today · 1 undated',
    '- Draft 3 · Due today · Repository & asset transfer · Open items',
    '- Draft 4 · Needs date · DNS, hosting & billing ownership · 2 unchecked · Needs owner',
    '',
  ].join('\n'));
  const out = join(dir,'last.ics');
  assert.equal(run('calendar',...args,'--unassigned','--out',out).status,2);
  assert.equal(existsSync(out),false);
  const calendar = run('calendar',...args,'--owner',transfer.owner,'--out',out);
  assert.equal(calendar.status,0,calendar.stderr);
  const events = readFileSync(out,'utf8');
  assert.deepEqual(events.match(/^SUMMARY:.+$/gm),['SUMMARY:Draft 3: Repository & asset transfer']);
  assert.doesNotMatch(events,/private/i);
});

test('agenda and calendar include both endpoints of a planning range across drafts', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const first = draft('website'), second = draft('webapp');
  first.sections[0].due = '2028-02-27';
  first.sections[1].due = '2028-03-01';
  first.sections[2].due = '2028-03-02';
  second.sections[0].due = '2028-02-28';
  Object.assign(second.sections[1],{due:'2028-02-29',owner:'Private team',action:'Private note'});
  second.sections[1].items.forEach(item => item.checked = true);
  second.sections[2].due = '2028-02-29';
  second.sections[2].items.forEach(item => item.checked = true);
  const args = [first,second].flatMap((file,i) => {
    const path = join(dir,`private-${i}.json`);
    writeFileSync(path,JSON.stringify(file));
    return ['--draft',path];
  });
  args.push('--focus','range','--as-of','2028-02-28','--through','2028-03-01');
  const report = run('agenda',...args);
  assert.equal(report.status,0,report.stderr);
  assert.equal(report.stdout,[
    'Handoff agenda · Due 2028-02-28 through 2028-03-01',
    '2 drafts · Showing 3 of 7 open sections',
    '- Draft 2 · Due 2028-02-28 · Repository & asset transfer · 3 unchecked · Needs owner',
    '- Draft 2 · Due 2028-02-29 · DNS, hosting & billing ownership · Open items',
    '- Draft 1 · Due 2028-03-01 · DNS, hosting & billing ownership · 3 unchecked · Needs owner',
    '',
  ].join('\n'));
  const out = join(dir,'dates.ics');
  const result = run('calendar',...args,'--out',out);
  assert.equal(result.status,0,result.stderr);
  const events = readFileSync(out,'utf8');
  assert.doesNotMatch(events,/private/i);
  assert.deepEqual(events.match(/^DTSTART.+$/gm),['20280228','20280229','20280301'].map(day => 'DTSTART;VALUE=DATE:' + day));
});

test('agenda rejects repeated files, invalid dates and bad later drafts without a partial report', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'private.json'), alias = join(dir,'private-copy.json');
  const bad = join(dir,'private-bad.json'), out = join(dir,'agenda.txt');
  writeFileSync(path,JSON.stringify(draft('retainer')));
  linkSync(path,alias);
  writeFileSync(bad,'Private text');
  const input = ['--draft',path];
  function reject(reason,...args) {
    const result = run('agenda',...args,'--out',out);
    assert.equal(result.status,2);
    assert.equal(result.stdout,'');
    assert.match(result.stderr,reason);
    assert.doesNotMatch(result.stderr,/private/i);
    assert.equal(existsSync(out),false);
  }
  reject(/--draft is required/);
  reject(/Repeated file for Draft 2/,...input,...input);
  reject(/Repeated file for Draft 2/,...input,'--draft',alias);
  reject(/Could not read Draft 2/,...input,'--draft',bad);
  reject(/YYYY-MM-DD/,...input,'--as-of','2027-02-29');
  reject(/--through/,...input,'--focus','range');
  reject(/--focus range/,...input,'--focus','due','--through','2028-02-29');
  reject(/YYYY-MM-DD/,...input,'--focus','range','--through','2027-02-29');
  reject(/--focus/,...input,'--focus','private-invalid');
  reject(/Duplicate option/,...input,'--focus','due','--focus','gaps');
  reject(/Duplicate option/,...input,'--as-of','2028-01-01','--as-of','2028-01-02');
  assert.equal(run('status',...input,...input).status,2);
});

test('calendar keeps matching deadlines distinct and omits undated, completed and private content', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const first = draft('website'), second = draft('webapp');
  for (const section of first.sections) section.items.forEach(item => item.checked = true);
  first.sections[0].due = '2028-01-01';
  Object.assign(first.sections[1],{owner:'Private team',action:'Private note',due:'2028-02-29'});
  second.sections[0].due = '2028-02-28';
  second.sections[0].action = 'Private note alongside unchecked tasks';
  second.sections[1].due = '2028-02-29';
  const a = join(dir,'private-site.json'), b = join(dir,'private-app.json'), out = join(dir,'dates.ics');
  writeFileSync(a,JSON.stringify(first));
  writeFileSync(b,JSON.stringify(second));
  const save = () => run('calendar','--draft',a,'--draft',b,'--out',out);
  const result = save();
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stdout,'Wrote ' + out + '\n');
  const text = readFileSync(out,'utf8');
  assert.doesNotMatch(text,/private|licensed media|deployment runbook|ATTENDEE|ORGANIZER/i);
  const lines = text.split('\r\n');
  assert.ok(lines.every(line => !/[\r\n]/.test(line) && Buffer.byteLength(line) <= 75));
  assert.equal(new Set(lines.filter(line => line.startsWith('UID:'))).size,3);
  assert.deepEqual(lines.filter(line => /^(DTSTART|SUMMARY)/.test(line)),[
    'DTSTART;VALUE=DATE:20280228','SUMMARY:Draft 2: Repository & asset transfer',
    'DTSTART;VALUE=DATE:20280229','SUMMARY:Draft 1: DNS\\, hosting & billing ownership',
    'DTSTART;VALUE=DATE:20280229','SUMMARY:Draft 2: DNS\\, hosting & billing ownership',
  ]);
  assert.equal(save().status,2);
  assert.equal(readFileSync(out,'utf8'),text);
  for (const [focus,extra,expected] of [
    ['due',['--as-of','2028-02-28'],['Draft 2: Repository & asset transfer']],
    ['gaps',[],['Draft 2: Repository & asset transfer','Draft 2: DNS\\, hosting & billing ownership']],
    ['items-only',[],['Draft 1: DNS\\, hosting & billing ownership']],
    ['shared',[],['Draft 1: DNS\\, hosting & billing ownership','Draft 2: DNS\\, hosting & billing ownership']],
  ]) {
    const output = join(dir,focus + '.ics');
    const filtered = run('calendar','--draft',a,'--draft',b,'--focus',focus,...extra,'--out',output);
    assert.equal(filtered.status,0,filtered.stderr);
    const summaries = readFileSync(output,'utf8').split('\r\n').filter(line => line.startsWith('SUMMARY:'));
    assert.deepEqual(summaries,expected.map(title => 'SUMMARY:' + title));
  }
});

test('calendar requires a new output and a complete, valid selection with dated work', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const a = join(dir,'private.json'), b = join(dir,'private-bad.json'), out = join(dir,'dates.ics');
  const file = draft('retainer');
  writeFileSync(a,JSON.stringify(file));
  const input = ['--draft',a], output = ['--out',out];
  function reject(reason,...args) {
    const result = run('calendar',...args);
    assert.equal(result.status,2);
    assert.equal(result.stdout,'');
    assert.match(result.stderr,reason);
    assert.doesNotMatch(result.stderr,/private/i);
    assert.equal(existsSync(out),false);
  }
  reject(/--draft is required/,...output);
  reject(/--out is required/,...input);
  reject(/No open sections with due dates/,...input,...output);
  file.sections[0].due = '2028-02-29';
  writeFileSync(a,JSON.stringify(file));
  writeFileSync(b,'Private text');
  reject(/Repeated file for Draft 2/,...input,...input,...output);
  reject(/Could not read Draft 2/,...input,'--draft',b,...output);
  reject(/only with --focus due/,...input,'--as-of','2028-03-01',...output);
  reject(/earlier/,...input,'--focus','range','--as-of','2028-03-01','--through','2028-02-29',...output);
  reject(/No open sections/,...input,'--focus','range','--as-of','2028-03-01','--through','2028-03-01',...output);
  reject(/--focus/,...input,'--focus','private-invalid',...output);
  reject(/YYYY-MM-DD/,...input,'--focus','due','--as-of','2028-02-30',...output);
  reject(/No open sections with due dates/,...input,'--focus','due','--as-of','2028-02-28',...output);
});

test('compare distinguishes section changes from check counts and private follow-ups', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const before = join(dir,'before.json'), after = join(dir,'after.json');
  const draftA = draft('retainer');
  for (const section of draftA.sections) section.items.forEach(item => item.checked = true);
  const [transfer,billing,access,support] = draftA.sections;
  transfer.action = 'Private delivery';
  access.items[0].checked = false;
  support.items[0].checked = false;
  support.action = 'Private request';
  const draftB = structuredClone(draftA);
  draftB.sections[0].action = '   ';
  draftB.sections[1].action = 'Private renewal';
  draftB.sections[2].items[0].checked = true;
  draftB.sections[3].items[0].checked = true;
  writeFileSync(before,JSON.stringify(draftA));
  writeFileSync(after,JSON.stringify(draftB));
  const compare = (a,b) => run('compare','--before',a,'--after',b);
  const result = compare(before,after);
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stdout,[
    'Handoff changes',
    'Checks · 2 newly confirmed · 0 reopened',
    'Sections · 2 closed · 1 reopened',
    '',transfer.title + ' · Closed','- Cleared open items',
    '',billing.title + ' · Reopened','- Added open items',
    '',access.title + ' · Closed','- Confirmed · ' + access.items[0].text,
    '',support.title,'- Confirmed · ' + support.items[0].text,'',
  ].join('\n'));
  const reverse = compare(after,before);
  assert.match(reverse.stdout,/Checks · 0 newly confirmed · 2 reopened\nSections · 1 closed · 2 reopened/);
  assert.doesNotMatch(reverse.stdout,/Private/);
});

test('calendar changes follow exported events even when sections swap on the same day', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const before = join(dir,'before.json'), after = join(dir,'after.json'), out = join(dir,'changes.txt');
  const first = draft('webapp');
  for (const section of first.sections) section.due = '2028-02-29';
  for (const section of first.sections.slice(0,2)) section.items.forEach(item => item.checked = true);
  first.sections[0].action = 'Private asset';
  const last = structuredClone(first);
  const [transfer,billing,access,support] = last.sections;
  transfer.action = '';
  billing.action = 'Private invoice';
  access.due = '2028-03-01';
  support.owner = 'Private team';
  support.items[0].checked = true;
  writeFileSync(before,JSON.stringify(first));
  writeFileSync(after,JSON.stringify(last));
  const compare = (a,b,...args) => run('compare','--calendar-changes','--before',a,'--after',b,...args);
  const result = compare(before,after);
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stdout,[
    'Handoff calendar changes',
    '- Remove · 2028-02-29 · Handoff: ' + transfer.title,
    '- Move · 2028-02-29 → 2028-03-01 · Handoff: ' + access.title,
    '- Add · 2028-02-29 · Handoff: ' + billing.title,'',
  ].join('\n'));
  assert.match(compare(after,before).stdout,/Move · 2028-03-01 → 2028-02-29/);
  assert.equal(compare(before,before).stdout,'Handoff calendar changes\nNo calendar changes\n');
  for (const project of ['Private other',' ']) {
    last.details.project = project;
    writeFileSync(after,JSON.stringify(last));
    const rejected = compare(before,after,'--out',out);
    assert.equal(rejected.status,2);
    assert.match(rejected.stderr,/matching drafts/);
    assert.doesNotMatch(rejected.stderr,/Private/);
    assert.equal(existsSync(out),false);
  }
});

test('compare rejects missing, incompatible and altered drafts before writing a report', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const before = join(dir,'private-before.json'), after = join(dir,'private-after.json');
  const out = join(dir,'changes.txt');
  const first = draft('website');
  writeFileSync(before,JSON.stringify(first));
  const compare = (...args) => run('compare',...args,'--out',out);
  for (const flag of ['--before','--after']) assert.equal(compare(flag,before).status,2);
  function rejected(a,b,reason) {
    const result = compare('--before',a,'--after',b);
    assert.equal(result.status,2);
    assert.equal(result.stdout,'');
    assert.match(result.stderr,reason);
    assert.doesNotMatch(result.stderr,/private/i);
    assert.equal(existsSync(out),false);
  }
  rejected(after,before,/--before draft/);
  writeFileSync(after,JSON.stringify(draft('webapp')));
  rejected(before,after,/same project type/);
  first.sections[0].items[0].text = 'Private task';
  writeFileSync(after,JSON.stringify(first));
  rejected(before,after,/--after draft/);
});
test('blank, duplicate, missing and unsupported flags fail', () => {
  for (const args of [['message',...base],['audit','--out','x'],['ui'],['bundle','--preset','website',...base,'--client','two'],['message',...base,'--project',' ']]) {
    assert.equal(run(...args).status,2);
  }
});
test('client message includes agreed support only when supplied', () => {
  const args = ['message',...base,'--project','Website redesign'];
  const result = run(...args,'--warranty','30 days','--contact','Service desk');
  assert.equal(result.status,0);
  assert.match(result.stdout,/Website redesign/);
  assert.match(result.stdout,/30 days/);
  assert.match(result.stdout,/Service desk/);
  assert.match(run(...args).stdout,/confirm any remaining support/);
});
test('explicit exports create a new file and never overwrite it', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'handoff.md');
  const args = ['bundle','--preset','website',...base];
  assert.equal(run(...args,'--out',path).status,0);
  const expected = run(...args).stdout;
  assert.equal(run('ui','--out',path).status,2);
  assert.equal(readFileSync(path,'utf8'),expected);
  const html = join(dir,'builder.html');
  assert.equal(run('ui','--out',html).status,0);
  assert.match(readFileSync(html,'utf8'),/<!doctype html>/);
});
test('Markdown escapes supplied markup and keeps line breaks out of fields', () => {
  const result = run('bundle','--preset','webapp',...base,'--project','<b>Project</b>\n# test [link](example)');
  assert.equal(result.status,0);
  assert.match(result.stdout,/&lt;b&gt;/);
  assert.doesNotMatch(result.stdout,/<b>|\n# test|\[link\]\(example\)/);
});

test('agenda and calendar warn by draft number without changing reports or dropping snapshots', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const args = ['--focus','shared'];
  for (const [i,project] of ['Private','Other',' Private ','Other','Private'].entries()) {
    const saved = draft('website');
    saved.details.project = project;
    saved.details.agency = '';
    saved.sections[0].due = '2028-02-29';
    saved.sections[0].items[0].checked = i > 1;
    const path = join(dir,`private-${i}.json`);
    writeFileSync(path,JSON.stringify(saved));
    args.push('--draft',path);
  }
  const agenda = run('agenda',...args);
  assert.equal(agenda.status,0,agenda.stderr);
  assert.match(agenda.stderr,/Drafts 1, 3, and 5 may belong to the same project\. Drafts 2 and 4 /);
  assert.doesNotMatch(agenda.stderr,/private|other|json/i);
  assert.match(agenda.stdout,/5 drafts · Showing 5 of 20 open sections/);
  assert.doesNotMatch(agenda.stdout,/same project|private|other/i);
  const out = join(dir,'dates.ics');
  const calendar = run('calendar',...args,'--out',out);
  assert.equal(calendar.status,0,calendar.stderr);
  assert.equal(calendar.stderr,agenda.stderr);
  const ics = readFileSync(out,'utf8');
  assert.equal(ics.match(/BEGIN:VEVENT/g).length,5);
  assert.doesNotMatch(ics,/same project|private|other/i);
  const invalid = run('agenda',...args,'--draft',join(dir,'missing.json'));
  assert.equal(invalid.status,2);
  assert.doesNotMatch(invalid.stderr,/same project/);
  assert.equal(invalid.stdout,'');
});

test('agenda matching requires named projects and keeps distinct identities separate', () => {
  const kit = createKit();
  const input = kit.agendaInput();
  for (const [client,project,agency] of [
    ['','Site','Team'],[' ','Site','Team'],['A',' ','Team'],['A','','Team'],
    ['A','Site','Team'],['A','site','Team'],['A','Site',''],['B','Site','Team'],
    ['A|B','Site','Team'],['A','B|Site','Team'],
  ]) {
    const saved = draft('website');
    Object.assign(saved.details,{client,project,agency});
    input.add(saved);
  }
  assert.equal(kit.agendaWarning(input.matches()),'');
});

test('owner filters narrow agendas before date matching and never export the name', t => {
  const dir = mkdtempSync(join(tmpdir(),'offboardfirst-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const first = draft('website'), second = draft('webapp');
  const day = '2028-02-29';
  Object.assign(first.sections[0],{owner:' Private team ',due:day});
  first.sections[1].owner = 'Private team';
  Object.assign(second.sections[0],{owner:'private team',due:day});
  Object.assign(second.sections[1],{owner:'Private team',due:'2028-03-01',action:'Private note'});
  second.sections[1].items.forEach(item => item.checked = true);
  Object.assign(second.sections[2],{owner:'   ',due:day});
  const args = [first,second].flatMap((file,i) => {
    const path = join(dir,`draft-${i}.json`);
    writeFileSync(path,JSON.stringify(file));
    return ['--draft',path];
  });
  const owner = ['--owner','  Private team '];
  function report(...flags) {
    const result = run('agenda',...args,'--as-of',day,...flags);
    assert.equal(result.status,0,result.stderr);
    assert.doesNotMatch(result.stdout + result.stderr,/private/i);
    return result.stdout;
  }
  assert.match(report(...owner),/Selected owner\n2 drafts · Showing 3 of 8 open sections · 0 overdue · 1 due today · 1 undated/);
  assert.match(report(...owner,'--focus','range','--through','2028-03-01'),/Selected owner\n.*Showing 2 of 8.*\n- Draft 1 .*\n- Draft 2 .*Open items/);
  assert.match(report(...owner,'--focus','shared'),/No matching open sections/);
  assert.match(report('--unassigned'),/Unassigned\n.*Showing 4 of 8.*\n- Draft 2 · Due today .*Needs owner/);
  assert.match(report('--owner','Private unknown'),/No matching open sections/);
  const out = join(dir,'team.ics');
  for (const flags of [['--owner','Private unknown'],[...owner,'--unassigned'],['--owner','  ']]) {
    const result = run('calendar',...args,...flags,'--out',out);
    assert.equal(result.status,2);
    assert.doesNotMatch(result.stderr,/private/i);
    assert.equal(existsSync(out),false);
  }
  const result = run('calendar',...args,...owner,'--out',out);
  assert.equal(result.status,0,result.stderr);
  const events = readFileSync(out,'utf8');
  assert.doesNotMatch(events,/private/i);
  assert.deepEqual(events.match(/^DTSTART.+$/gm),['DTSTART;VALUE=DATE:20280229','DTSTART;VALUE=DATE:20280301']);
});

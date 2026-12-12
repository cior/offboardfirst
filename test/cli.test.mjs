import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const base = ['--client','Acme Bakery','--agency','Northwind Studio'];
const run = (...args) => spawnSync(process.execPath, ['dist/cli.js', ...args], {encoding:'utf8'});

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

import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {buildUi} from '../dist/ui.js';
import {createKit} from '../dist/core.js';

function page(t) {
  const html = buildUi();
  const dom = new JSDOM(html,{runScripts:'dangerously',url:'https://offline.invalid/'});
  const w = dom.window;
  t.after(() => w.close());
  const get = selector => w.document.querySelector(selector);
  const enter = (field,value) => {
    const input = get(`[name="${field}"]`);
    input.value = value;
    input.dispatchEvent(new w.Event('input',{bubbles:true}));
  };
  function fill() {
    enter('client','Acme Bakery');
    enter('agency','Northwind Studio');
    enter('project','Site refresh');
  }
  return {get,enter,fill,w,html};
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
test('download is click-only and includes current checklist state', async t => {
  const {get,fill,w} = page(t);
  let file, name;
  w.URL.createObjectURL = blob => {file=blob; return 'blob:local';};
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function() {name=this.download;};
  fill();
  get('#groups input').click();
  assert.equal(file,undefined);
  get('#download').click();
  assert.equal(name,'project-handoff.md');
  const text = await new Promise((resolve,reject) => {
    const reader = new w.FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsText(file);
  });
  assert.equal(text,get('#markdown').textContent);
  assert.match(text,/- \[x\]/);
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

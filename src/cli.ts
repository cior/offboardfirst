#!/usr/bin/env node
import {readFileSync, statSync, writeFileSync} from 'node:fs';
import {createKit, type Draft} from './core.js';
import {buildUi} from './ui.js';

const help = `offboardfirst — offline project handoffs

  offboardfirst ui --out handoff.html
  offboardfirst status --draft FILE [--as-of YYYY-MM-DD] [--out FILE]
  offboardfirst agenda --draft FILE [--draft FILE ...] [--as-of YYYY-MM-DD] [--out FILE]
  offboardfirst compare --before FILE --after FILE [--out FILE]
  offboardfirst bundle --preset website|webapp|retainer --client NAME --agency NAME
    [--project NAME] [--warranty TEXT] [--contact TEXT] [--out FILE]
  offboardfirst message --client NAME --agency NAME --project NAME
    [--warranty TEXT] [--contact TEXT]
  offboardfirst audit

Status summarizes a saved draft as of today or a chosen date.
Agenda numbers drafts in input order and lists open sections by deadline.
Compare shows changes between two drafts of the same project type.
All three reports omit names and notes. Omit --out to print a report or bundle.
Output files must be new.`;

const options = {
  ui: ['out'],
  status: ['draft', 'as-of', 'out'],
  agenda: ['draft', 'as-of', 'out'],
  compare: ['before', 'after', 'out'],
  bundle: ['preset', 'client', 'agency', 'project', 'warranty', 'contact', 'out'],
  message: ['client', 'agency', 'project', 'warranty', 'contact'],
  audit: [],
};

class RepeatedDraft extends Error {}

function readDraft(path: string, kit: ReturnType<typeof createKit>, label = 'draft', seen?: Set<string>) {
  try {
    const info = statSync(path, {bigint:true});
    if (!info.isFile() || info.size > kit.draftLimit) throw new Error();
    if (seen) {
      const id = `${info.dev}:${info.ino}`;
      if (seen.has(id)) throw new RepeatedDraft(`Repeated file for ${label}.`);
      seen.add(id);
    }
    const bytes = readFileSync(path);
    if (bytes.length > kit.draftLimit) throw new Error();
    return kit.parseDraft(new TextDecoder('utf-8', {fatal:true}).decode(bytes));
  } catch (error) {
    if (error instanceof RepeatedDraft) throw error;
    // Parser and filesystem errors can contain draft text or a client name.
    throw new Error(`Could not read ${label}. Use a matching Offboardfirst JSON file of 1 MiB or less.`);
  }
}

function checkedItems(draft: Draft) {
  const checked = new Set<string>();
  draft.sections.forEach(({items},i) => items.forEach((item,j) => {
    if (item.checked) checked.add(`${i}-${j}`);
  }));
  return checked;
}

function agenda(paths: string[], kit: ReturnType<typeof createKit>, asOf?: string) {
  const today = kit.reportDate(asOf);
  const seen = new Set<string>();
  const rows = paths.flatMap((path,i) => {
    const label = `Draft ${i + 1}`;
    const draft = readDraft(path, kit, label, seen);
    return kit.statusRows(draft.preset, checkedItems(draft), draft.sections, today)
      .map(({date,text}) => ({date, text:`- ${label} · ${text}`}));
  }).sort(kit.byDeadline);
  const overdue = rows.filter(row => row.date && row.date < today).length;
  const dueToday = rows.filter(row => row.date === today).length;
  const undated = rows.filter(row => !row.date).length;
  const lines = [
    `Handoff agenda · ${today}`,
    `${paths.length} draft${paths.length === 1 ? '' : 's'} · ${rows.length} open section${rows.length === 1 ? '' : 's'}` +
      ` · ${overdue} overdue · ${dueToday} due today · ${undated} undated`,
  ];
  if (!rows.length) lines.push('No open work');
  return [...lines, ...rows.map(row => row.text)].join('\n') + '\n';
}

function main([command, ...args]: string[]) {
  if (!command || command === '--help' || command === '-h') return console.log(help);
  if (!Object.hasOwn(options, command)) throw new Error('Unknown command. See --help.');
  const allowed: string[] = options[command as keyof typeof options];
  const flags = new Map<string, string>();
  const drafts: string[] = [];
  for (let i=0; i<args.length; i+=2) {
    const arg = args[i]!;
    const name = arg.slice(2);
    if (!arg.startsWith('--') || !allowed.includes(name)) throw new Error(`Unsupported option for ${command}. See --help.`);
    if (flags.has(name)) throw new Error(`Duplicate option --${name}.`);
    const value = args[i+1];
    if (!value?.trim() || value.startsWith('--')) throw new Error(`Missing value for --${name}.`);
    if (command === 'agenda' && name === 'draft') drafts.push(value);
    else flags.set(name, value);
  }
  function required(name: string) {
    const value = flags.get(name);
    if (!value) throw new Error(`--${name} is required.`);
    return value;
  }
  function output(text: string) {
    if (!flags.has('out')) return void process.stdout.write(text);
    const path = required('out');
    writeFileSync(path, text, {flag: 'wx', mode: 0o600});
    console.log(`Wrote ${path}`);
  }
  const kit = createKit();
  if (command === 'audit') return output(kit.audit());
  if (command === 'agenda') {
    if (!drafts.length) throw new Error('--draft is required.');
    return output(agenda(drafts, kit, flags.get('as-of')));
  }
  if (command === 'compare') {
    const before = required('before'), after = required('after');
    const {groups,confirmed,reopened} = kit.draftChanges(
      readDraft(before,kit,'--before draft'), readDraft(after,kit,'--after draft'), 'report');
    const lines = ['Handoff changes'];
    if (!groups.length) lines.push('No changes');
    else lines.push(`${confirmed} newly confirmed · ${reopened} reopened`);
    for (const {title,rows} of groups) lines.push('',title,...rows.map(row => '- ' + row));
    return output(lines.join('\n') + '\n');
  }
  if (command === 'status') {
    const draft = readDraft(required('draft'), kit);
    return output(kit.statusUpdate(draft.preset, checkedItems(draft), draft.sections, flags.get('as-of')) + '\n');
  }
  if (command === 'ui') {
    required('out');
    return output(buildUi());
  }
  const key = command === 'bundle' ? kit.preset(required('preset')) : undefined;
  const details = {
    client: required('client'), agency: required('agency'),
    project: key ? flags.get('project') ?? kit.presets[key].title : required('project'),
    warranty: flags.get('warranty'), contact: flags.get('contact'),
  };
  output(key ? kit.bundle(key, details) : kit.message(details) + '\n');
}

try {
  main(process.argv.slice(2));
} catch (error) {
  const reason = error instanceof Error ? error.message : 'Unexpected failure';
  console.error('offboardfirst:', reason);
  process.exitCode = 2;
}

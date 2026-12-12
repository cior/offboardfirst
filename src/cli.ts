#!/usr/bin/env node
import {readFileSync, statSync, writeFileSync} from 'node:fs';
import {createKit} from './core.js';
import {buildUi} from './ui.js';

const help = `offboardfirst — offline project handoffs

  offboardfirst ui --out handoff.html
  offboardfirst status --draft FILE [--as-of YYYY-MM-DD] [--out FILE]
  offboardfirst agenda --draft FILE [--draft FILE ...] [--focus all|due|gaps] [--as-of YYYY-MM-DD] [--out FILE]
  offboardfirst calendar --draft FILE [--draft FILE ...] [--focus all|due|gaps] --out deadlines.ics
  offboardfirst compare --before FILE --after FILE [--out FILE]
  offboardfirst handout --draft FILE --out handoff.html
  offboardfirst bundle --draft FILE --out FILE
  offboardfirst bundle --preset website|webapp|retainer --client NAME --agency NAME
    [--project NAME] [--warranty TEXT] [--contact TEXT] [--out FILE]
  offboardfirst message --client NAME --agency NAME --project NAME
    [--warranty TEXT] [--contact TEXT]
  offboardfirst audit

Status summarizes a saved draft as of today or a chosen date.
Agenda numbers drafts in input order and lists open sections by deadline.
Calendar saves dated open sections as all-day events numbered by draft.
For both commands, --focus due includes overdue work and work due today.
Use --as-of YYYY-MM-DD to set that cutoff. Calendar accepts it only with --focus due.
Use --focus gaps for sections missing an owner or date. Calendars omit undated work.
Compare shows changes between two drafts of the same project type.
These reports omit names and notes. Omit --out to print a text report or preset bundle.
Handout saves a printable HTML checklist without the cover message.
Handouts and draft bundles include names and notes and require --out.
Output files must be new.`;

const options = {
  ui: ['out'],
  status: ['draft', 'as-of', 'out'],
  agenda: ['draft', 'as-of', 'focus', 'out'],
  calendar: ['draft', 'as-of', 'focus', 'out'],
  compare: ['before', 'after', 'out'],
  handout: ['draft', 'out'],
  bundle: ['draft', 'preset', 'client', 'agency', 'project', 'warranty', 'contact', 'out'],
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

function main([command, ...args]: string[]) {
  if (!command || command === '--help' || command === '-h') return console.log(help);
  if (!Object.hasOwn(options, command)) throw new Error('Unknown command. See --help.');
  const allowed: string[] = options[command as keyof typeof options];
  const flags = new Map<string, string>();
  const drafts: string[] = [];
  const multiple = command === 'agenda' || command === 'calendar';
  for (let i=0; i<args.length; i+=2) {
    const arg = args[i]!;
    const name = arg.slice(2);
    if (!arg.startsWith('--') || !allowed.includes(name)) throw new Error(`Unsupported option for ${command}. See --help.`);
    if (flags.has(name)) throw new Error(`Duplicate option --${name}.`);
    const value = args[i+1];
    if (!value?.trim() || value.startsWith('--')) throw new Error(`Missing value for --${name}.`);
    if (multiple && name === 'draft') drafts.push(value);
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
  if (multiple) {
    if (!drafts.length) throw new Error('--draft is required.');
    const focus = flags.get('focus');
    if (command === 'calendar') {
      required('out');
      if (flags.has('as-of') && focus !== 'due') throw new Error('Calendar accepts --as-of only with --focus due.');
    }
    const seen = new Set<string>();
    const groups = drafts.map((path,i) => kit.draftRows(readDraft(path, kit, `Draft ${i + 1}`, seen)));
    const {text,events} = kit.agenda(groups, kit.reportDate(flags.get('as-of')), focus);
    if (command === 'calendar') {
      if (!events.length) throw new Error('No open sections with due dates in this view.');
      return output(kit.calendar(events, kit.calendarId()));
    }
    return output(text + '\n');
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
    return output(kit.statusUpdate(draft.preset, kit.checkedItems(draft), draft.sections, flags.get('as-of')) + '\n');
  }
  if (command === 'ui') {
    required('out');
    return output(buildUi());
  }
  if (command === 'handout' || (command === 'bundle' && flags.has('draft'))) {
    required('out');
    const path = required('draft');
    if (flags.size !== 2) throw new Error('Cannot combine --draft with a preset or project details.');
    const draft = readDraft(path, kit);
    const {client,agency,project,warranty,contact} = draft.details;
    if (!client?.trim() || !agency?.trim()) throw new Error('Add client and agency names to the draft first.');
    const details = {client, agency, project:project?.trim() || kit.presets[draft.preset].title, warranty, contact};
    // Match the page's treatment of whitespace-only follow-ups as empty sections.
    const followUps = draft.sections.map(({owner,due,action}) => ({owner:owner.trim(), due, action:action.trim()}));
    const render = command === 'handout' ? kit.handout : kit.bundle;
    return output(render(draft.preset, details, kit.checkedItems(draft), followUps));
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

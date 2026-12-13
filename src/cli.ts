#!/usr/bin/env node
import {readFileSync, statSync, writeFileSync} from 'node:fs';
import {createKit, type Draft} from './core.js';
import {buildUi} from './ui.js';

const help = `offboardfirst — offline project handoffs

  offboardfirst ui --out handoff.html
  offboardfirst status --draft FILE [--as-of YYYY-MM-DD] [--out FILE]
  offboardfirst work --draft FILE [--since EARLIER_FILE [--include-reassigned]]
    [--owner NAME | --unassigned]
    [--undated | [--due-from YYYY-MM-DD] [--due-by YYYY-MM-DD]]
    [--omit-owners-and-notes] [--format text|markdown|html] --out FILE
  offboardfirst agenda --draft FILE [--draft FILE ...] [--owner NAME | --unassigned] [--section NAME] [--focus MODE] [--as-of YYYY-MM-DD] [--through YYYY-MM-DD] [--format text|csv] [--out FILE]
  offboardfirst calendar --draft FILE [--draft FILE ...] [--owner NAME | --unassigned] [--section NAME] [--focus MODE] [--as-of YYYY-MM-DD] [--through YYYY-MM-DD] --out deadlines.ics
  offboardfirst compare --before FILE --after FILE [--calendar-changes] [--out FILE]
  offboardfirst handout --draft FILE --out handoff.html
  offboardfirst bundle --draft FILE --out FILE
  offboardfirst bundle --preset website|webapp|retainer --client NAME --agency NAME
    [--project NAME] [--warranty TEXT] [--contact TEXT] [--out FILE]
  offboardfirst message --client NAME --agency NAME --project NAME
    [--warranty TEXT] [--contact TEXT]
  offboardfirst audit

Status summarizes a saved draft as of today or a chosen date.
Agenda numbers drafts in input order and lists open sections by deadline.
Use agenda --format csv for one row per matching section, including undated work.
Calendar saves dated open sections as all-day events numbered by draft.
Both commands warn on stderr when multiple files appear to describe one project.
Both accept --owner NAME or --unassigned to narrow the results.
Use --section transfer|billing|access|support to review one section across drafts.
Both default to --focus all. Use --focus due for work due on or before the meeting date.
Use --focus range --through YYYY-MM-DD for deadlines from the meeting date through that day, inclusive.
Use --as-of YYYY-MM-DD to set the meeting date (default today). Calendar accepts it only for due or range.
Use --focus gaps for sections missing an owner or date. Calendars omit undated work.
Use --focus items-only for sections with all checks confirmed but open items remaining.
Use --focus last-section for drafts with exactly one open section across all owners.
Use --focus shared for dates with open work due in at least two drafts.
Use --focus overlaps for the same owner and due date in at least two drafts.
Compare shows changes between two drafts of the same project type.
Use --calendar-changes with matching project drafts to list events to remove, move or add manually.
These reports omit names and notes. Omit --out to print a text or CSV report or preset bundle.
Work saves all open tasks and follow-ups as plain text by default.
Use --since with an earlier draft of the same project for reopened checks and new or revised open items only.
Add --include-reassigned to include all open work where the owner was added, changed or cleared.
Use --owner for an exact case-sensitive match or --unassigned for sections without an owner.
Use --due-from and --due-by together or separately for inclusive deadline limits (YYYY-MM-DD).
Use --undated alone as the deadline filter for sections without a date.
Use --format markdown for a ticket checklist or --format html for a printable list of the selected work.
Use --omit-owners-and-notes to keep tasks and dates with a reminder for each section with notes.
Handout saves a printable HTML checklist without the cover message.
Work lists, handouts and draft bundles include names and notes by default and require --out.
Output files must be new.`;

const options = {
  ui: ['out'],
  status: ['draft', 'as-of', 'out'],
  work: ['draft', 'since', 'include-reassigned', 'owner', 'unassigned', 'due-from', 'due-by', 'undated', 'omit-owners-and-notes', 'format', 'out'],
  agenda: ['draft', 'as-of', 'through', 'focus', 'section', 'owner', 'unassigned', 'format', 'out'],
  calendar: ['draft', 'as-of', 'through', 'focus', 'section', 'owner', 'unassigned', 'out'],
  compare: ['before', 'after', 'calendar-changes', 'out'],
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
  for (let i=0; i<args.length; i++) {
    const arg = args[i]!;
    const name = arg.slice(2);
    if (!arg.startsWith('--') || !allowed.includes(name)) throw new Error(`Unsupported option for ${command}. See --help.`);
    if (flags.has(name)) throw new Error(`Duplicate option --${name}.`);
    if (['unassigned','undated','omit-owners-and-notes','include-reassigned','calendar-changes'].includes(name)) {
      flags.set(name, 'true');
      continue;
    }
    const value = args[++i];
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
  if (flags.has('owner') && flags.has('unassigned')) throw new Error('Choose either --owner or --unassigned.');
  const owner = flags.has('unassigned') ? '' : flags.get('owner')?.trim();
  const kit = createKit();
  if (command === 'audit') return output(kit.audit());
  if (multiple) {
    if (!drafts.length) throw new Error('--draft is required.');
    const format = flags.get('format') ?? 'text';
    if (format !== 'text' && format !== 'csv') throw new Error('Choose --format text or csv for agenda.');
    const focus = flags.get('focus');
    if (flags.has('through') && focus !== 'range') throw new Error('Use --through only with --focus range.');
    if (command === 'calendar') {
      required('out');
      if (flags.has('as-of') && focus !== 'due' && focus !== 'range') {
        throw new Error('Calendar accepts --as-of only with --focus due or --focus range.');
      }
    }
    const seen = new Set<string>();
    const input = kit.agendaInput();
    drafts.forEach((path,i) => input.add(readDraft(path, kit, `Draft ${i + 1}`, seen)));
    const meetingDate = kit.reportDate(flags.get('as-of'));
    // Unknown names must match nothing, not fall back to all owners.
    const ownerId = owner === undefined ? undefined : owner === '' ? 0 : input.owners.get(owner) ?? -1;
    const {text,events,csv} = kit.agenda(input.groups, meetingDate, {
      focus, through:flags.get('through'), ownerId, section:flags.get('section'),
    });
    const warning = kit.agendaWarning(input.matches());
    if (warning) console.warn(warning);
    if (command === 'calendar') {
      if (!events.length) throw new Error('No open sections with due dates in this view.');
      return output(kit.calendar(events, kit.calendarId()));
    }
    return output(format === 'csv' ? csv() : text + '\n');
  }
  function requireMatchingProject(a: Draft, b: Draft) {
    if (!kit.sameProject(a,b)) {
      throw new Error('Use matching drafts with the same project type, client, project name and agency. Client and project names are required.');
    }
  }
  if (command === 'compare') {
    const before = required('before'), after = required('after');
    const first = readDraft(before,kit,'--before draft'), last = readDraft(after,kit,'--after draft');
    if (flags.has('calendar-changes')) {
      requireMatchingProject(first,last);
      return output(kit.calendarChanges(first,last) + '\n');
    }
    return output(kit.changeReport(first,last) + '\n');
  }
  if (command === 'status') {
    const draft = readDraft(required('draft'), kit);
    return output(kit.statusUpdate(draft.preset, kit.checkedItems(draft), draft.sections, flags.get('as-of')) + '\n');
  }
  if (command === 'work') {
    required('out');
    const format = flags.get('format') ?? 'text';
    if (format !== 'text' && format !== 'markdown' && format !== 'html') {
      throw new Error('Choose --format text, markdown or html.');
    }
    const dueFrom = flags.get('due-from'), dueBy = flags.get('due-by');
    if (dueFrom && flags.has('undated')) throw new Error('Choose either --due-from or --undated.');
    if (dueBy && flags.has('undated')) throw new Error('Choose either --due-by or --undated.');
    if (dueFrom && !kit.validDate(dueFrom)) throw new Error('Use --due-from YYYY-MM-DD with a valid date.');
    if (dueBy && !kit.validDate(dueBy)) throw new Error('Use --due-by YYYY-MM-DD with a valid date.');
    if (dueFrom && dueBy && dueFrom > dueBy) throw new Error('--due-from must be on or before --due-by.');
    const includeReassigned = flags.has('include-reassigned');
    if (includeReassigned && !flags.has('since')) throw new Error('--include-reassigned requires --since.');
    const draft = readDraft(required('draft'), kit);
    const since = flags.has('since') ? readDraft(required('since'), kit, '--since draft') : undefined;
    if (since) requireMatchingProject(draft,since);
    const work = kit.openWork(draft.preset, kit.checkedItems(draft), draft.sections, {
      owner, format, since, includeReassigned, omitOwnersAndNotes: flags.has('omit-owners-and-notes'),
      deadline: dueFrom || dueBy ? {dueFrom, dueBy} : flags.has('undated') ? 'undated' : undefined,
    });
    if (!work) throw new Error('No open work for this selection.');
    return output(format === 'html' ? work : work + '\n');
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

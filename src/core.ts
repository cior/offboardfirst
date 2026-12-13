export interface Details {
  client: string;
  agency: string;
  project: string;
  warranty?: string;
  contact?: string;
}

export type Preset = 'website' | 'webapp' | 'retainer';

interface FollowUp {
  owner: string;
  due: string;
  action: string;
}

export interface Draft {
  format: 'offboardfirst-v1';
  preset: Preset;
  details: Record<string, string>;
  sections: (FollowUp & {title: string; items: {text: string; checked: boolean}[]})[];
}

// The offline page embeds this same self-contained factory. Keep it free of imports.
export function createKit() {
  const disclaimer = 'Editable project offboarding checklist and summary. This is not a legal contract or legal advice.';
  const presets = {
    website: {
      title: 'Website',
      transfer: 'Hand over the CMS, theme source, licensed media and a current site export.',
      ownership: 'Verify the client controls the domain renewal and hosting plan. Test the contact form with them.',
      support: 'List outstanding content changes, plugin renewals and who handles future updates.',
    },
    webapp: {
      title: 'Web app',
      transfer: 'Share the repository, release notes, deployment runbook and backup restore procedure.',
      ownership: 'Verify client ownership of cloud, database and monitoring accounts. Confirm billing alerts.',
      support: 'Record known issues, release rollback contacts and the incident escalation path.',
    },
    retainer: {
      title: 'Retainer',
      transfer: 'Deliver the final report, editable work files and a list of open requests with owners.',
      ownership: 'Review recurring subscriptions, scheduled work and the final billing period with the client.',
      support: 'Agree who handles open tickets after the final service date and close recurring meetings.',
    },
  };
  function preset(value: string): Preset {
    if (!Object.hasOwn(presets, value)) throw new Error('Unknown preset. Choose website, webapp or retainer.');
    return value as Preset;
  }
  function clean(value = '') {
    return value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim();
  }
  function htmlText(value: string) {
    return clean(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function markdown(value: string) {
    return htmlText(value).replace(/[\\`*_[\]|~]/g, '\\$&');
  }
  function sections(key: Preset) {
    const choice = presets[key];
    return [
      {id: 'transfer', title: 'Repository & asset transfer', items: [
        choice.transfer,
        'Ask the client to open the files and confirm they can use or export them independently.',
        'Record missing assets, restrictions and the person responsible for each follow-up.',
      ]},
      {id: 'billing', title: 'DNS, hosting & billing ownership', items: [
        'Confirm the client can manage DNS and reach the registrar and host without agency assistance.',
        choice.ownership,
        'Confirm renewal dates, payment ownership and where invoices and service alerts go.',
      ]},
      {id: 'access', title: 'Agency access & credential rotation', items: [
        'Confirm a client administrator has independent access and recovery details before any removal.',
        'Have the client review agency access and remove unneeded users, invitations and integrations.',
        'Agree who will rotate shared credentials and verify service continuity. Keep secrets out of this document.',
      ]},
      {id: 'support', title: 'Post-launch support & warranty', items: [
        choice.support,
        'Confirm the agreed coverage, exclusions, support contact and end date in writing.',
        'Ask for receipt of the handoff and document unresolved items with owners and dates.',
      ]},
    ];
  }
  function openSections(key: Preset, checked: ReadonlySet<string>, followUps: readonly FollowUp[],
                        since?: Draft, includeReassigned = false) {
    const groups = [];
    for (const [i, group] of sections(key).entries()) {
      const followUp = followUps[i];
      const previous = since?.sections[i];
      // A new owner needs the full outstanding list, including unchanged notes.
      const reassigned = previous && previous.owner.trim() !== (followUp?.owner ?? '').trim();
      const earlier = includeReassigned && reassigned ? undefined : previous;
      // Keep positions so the agenda can detect swapped checks without retaining task wording.
      const unchecked = [...group.items.keys()].filter(j => !checked.has(`${i}-${j}`) &&
        (!earlier || earlier.items[j]!.checked));
      const remaining = unchecked.map(j => group.items[j]!);
      const note = clean(followUp?.action);
      const action = earlier && clean(earlier.action) === note ? '' : note;
      if (!remaining.length && !action) continue;
      groups.push({index:i, title:group.title, remaining, unchecked, action, owner:clean(followUp?.owner), due:clean(followUp?.due)});
    }
    return groups;
  }
  function openWork(key: Preset, checked: ReadonlySet<string>, followUps: readonly FollowUp[], options: {
    owner?: string; deadline?: 'undated' | {dueFrom?: string; dueBy?: string}; since?: Draft; includeReassigned?: boolean;
    format?: 'text' | 'markdown' | 'html'; omitOwnersAndNotes?: boolean;
  } = {}) {
    const {owner: selectedOwner, deadline, format, omitOwnersAndNotes} = options;
    const groups = openSections(key, checked, followUps, options.since, options.includeReassigned);
    const visible = groups.filter(({index, due}) => {
      // An empty owner means unassigned. Only an omitted owner includes every team.
      if (selectedOwner !== undefined && (followUps[index]?.owner ?? '').trim() !== selectedOwner) return false;
      if (deadline === 'undated') return !due;
      if (!deadline) return true;
      return validDate(due) && (deadline.dueFrom === undefined || due >= deadline.dueFrom) &&
        (deadline.dueBy === undefined || due <= deadline.dueBy);
    }).map(group => {
      // Apply privacy choices after filtering, before rendering any format.
      if (!omitOwnersAndNotes) return group;
      return {...group, owner:'', action:group.action ? 'Review open items privately' : ''};
    });
    if (!visible.length) return '';
    if (format === 'html') {
      const filtered = selectedOwner !== undefined || deadline || options.since;
      return workSheet(visible, Boolean(filtered));
    }
    // Keep pasted names and notes from becoming literal @mentions or #references.
    const ticketText = (value: string) => markdown(value).replace(/[@#]/g, char => char === '@' ? '&#64;' : '&#35;');
    return visible.map(({title, remaining, action, owner, due}) => {
      if (format === 'markdown') {
        const lines = [`### ${title}`, ''];
        const details = [];
        if (owner) details.push(`**Owner:** ${ticketText(owner)}`);
        if (due) details.push(`**Due:** ${due}`);
        if (details.length) lines.push(details.join(' · '), '');
        lines.push(...remaining.map(item => `- [ ] ${item}`));
        if (action) lines.push(`- [ ] Follow-up: ${ticketText(action)}`);
        return lines.join('\n');
      }
      const lines = [title, ...remaining.map(item => `- ${item}`)];
      if (action) lines.push(`- ${action}`);
      if (owner) lines.push(`Owner: ${owner}`);
      if (due) lines.push(`Due: ${due}`);
      return lines.join('\n');
    }).join('\n\n');
  }
  function validDate(due: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || due.startsWith('0000')) return false;
    const date = new Date(due);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === due;
  }
  const draftLimit = 1024 * 1024;
  const draftFields = ['client','agency','project','warranty','contact'] as const;
  function parseDraft(text: string): Draft {
    const draft: Draft = JSON.parse(text);
    const exact = (obj: object, keys: readonly string[]) => obj && typeof obj === 'object' &&
      !Array.isArray(obj) && Object.keys(obj).length === keys.length && keys.every(key => Object.hasOwn(obj,key));
    const line = (value: unknown) => typeof value === 'string' && !/[\r\n]/.test(value);
    if (!exact(draft,['format','preset','details','sections']) || draft.format !== 'offboardfirst-v1' ||
        typeof draft.preset !== 'string' || !exact(draft.details,draftFields) ||
        !draftFields.every(name => line(draft.details[name]))) throw new Error('Invalid draft');
    // Match the actual task wording so a check cannot silently migrate to a revised checklist.
    const groups = sections(preset(draft.preset));
    if (!Array.isArray(draft.sections) || draft.sections.length !== groups.length) throw new Error('Invalid sections');
    for (const [i, group] of groups.entries()) {
      const saved = draft.sections[i]!;
      if (!exact(saved,['title','items','owner','due','action']) || saved.title !== group.title ||
          !line(saved.owner) || !line(saved.action) || !line(saved.due) || (saved.due && !validDate(saved.due)) ||
          !Array.isArray(saved.items) || saved.items.length !== group.items.length ||
          !saved.items.every((item,j) => exact(item,['text','checked']) &&
            item.text === group.items[j] && typeof item.checked === 'boolean')) throw new Error('Invalid checklist');
    }
    return draft;
  }

  // The page previews a replacement. A report describes the same changes after the fact.
  function draftChanges(before: Draft, after: Draft, mode: 'preview' | 'report' | 'unsaved') {
    const sameType = before.preset === after.preset;
    if (!sameType && mode === 'report') throw new Error('Choose two drafts of the same project type.');
    const verbs = mode === 'preview'
      ? {add:'Add', clear:'Clear', change:'Change', confirm:'Confirm', reopen:'Reopen'}
      : {add:'Added', clear:'Cleared', change:'Changed', confirm:'Confirmed', reopen:'Reopened'};
    const groups: {title:string; rows:string[]}[] = [];
    if (!sameType && mode === 'unsaved') {
      const progress = (draft: Draft) => `${presets[draft.preset].title} (${checkedItems(draft).size} confirmed)`;
      groups.push({title:'Project type',rows:[
        `${progress(before)} → ${progress(after)}`,
        'Individual checks differ across project types and are not compared.',
      ]});
    }
    let confirmed = 0, reopened = 0, cleared = 0;
    let closedSections = 0, reopenedSections = 0;
    // Use the same definition as the open work list, including note-only sections.
    function openIndices(draft: Draft) {
      return new Set(openSections(draft.preset,checkedItems(draft),draft.sections).map(group => group.index));
    }
    const wasOpen = openIndices(before), nowOpen = openIndices(after);

    // Describe edits without repeating names, contact details or open item text.
    function describe(rows: string[], label: string, from: string, to: string) {
      if (from === to) return;
      const hadValue = Boolean(from.trim());
      const hasValue = Boolean(to.trim());
      const change = hadValue === hasValue ? 'change' : hasValue ? 'add' : 'clear';
      if (change === 'clear') cleared++;
      rows.push(`${verbs[change]} ${label}`);
    }
    const labels = {
      client:'client', agency:'agency', project:'project name',
      warranty:'support or warranty', contact:'support contact',
    };
    const details: string[] = [];
    for (const name of draftFields) describe(details,labels[name],before.details[name]!,after.details[name]!);
    if (details.length) groups.push({title:'Project details',rows:details});

    sections(after.preset).forEach(({title,items},i) => {
      const prev = before.sections[i]!, next = after.sections[i]!;
      const rows: string[] = [];
      // A checkbox at the same position can represent a different task across types.
      if (sameType) items.forEach((text,j) => {
        const checked = next.items[j]!.checked;
        if (checked === prev.items[j]!.checked) return;
        if (checked) confirmed++;
        else reopened++;
        rows.push(`${checked ? verbs.confirm : verbs.reopen} · ${text}`);
      });
      describe(rows,'owner',prev.owner,next.owner);
      describe(rows,'open items',prev.action,next.action);
      if (prev.due !== next.due) {
        if (!next.due) cleared++;
        rows.push(`Due date · ${prev.due || 'None'} → ${next.due || 'None'}`);
      }
      if (sameType && wasOpen.has(i) !== nowOpen.has(i)) {
        if (nowOpen.has(i)) {
          reopenedSections++;
          title += mode === 'preview' ? ' · Would reopen' : ' · Reopened';
        } else {
          closedSections++;
          title += mode === 'preview' ? ' · Would close' : ' · Closed';
        }
      }
      if (rows.length) groups.push({title,rows});
    });
    return {groups,confirmed,reopened,cleared,closedSections,reopenedSections};
  }

  function changeReport(before: Draft, after: Draft) {
    const {groups,confirmed,reopened,closedSections,reopenedSections} = draftChanges(before, after, 'report');
    const lines = ['Handoff changes'];
    if (!groups.length) lines.push('No changes');
    else lines.push(`Checks · ${confirmed} newly confirmed · ${reopened} reopened`);
    if (closedSections || reopenedSections) {
      lines.push(`Sections · ${closedSections} closed · ${reopenedSections} reopened`);
    }
    for (const {title,rows} of groups) lines.push('',title,...rows.map(row => '- ' + row));
    return lines.join('\n');
  }

  function reportDate(now: Date | string = new Date()) {
    // Due dates are local calendar days. UTC can be a day ahead or behind.
    const today = typeof now === 'string' ? now : [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((part,i) => String(part).padStart(i ? 2 : 4,'0')).join('-');
    if (!validDate(today)) throw new Error('Expected a valid date in YYYY-MM-DD format.');
    return today;
  }
  function checkedItems(draft: Draft) {
    const checked = new Set<string>();
    draft.sections.forEach(({items},i) => items.forEach((item,j) => {
      if (item.checked) checked.add(`${i}-${j}`);
    }));
    return checked;
  }

  function statusRows(key: Preset, checked: ReadonlySet<string>, followUps: readonly FollowUp[],
                      owners?: Map<string, number>) {
    // Only fixed labels, counts and valid dates belong in the shared update.
    return openSections(key, checked, followUps).map(({index, title, unchecked, owner, action, due}) => {
      const date = validDate(due) ? due : '';
      const parts = [title];
      if (unchecked.length) parts.push(`${unchecked.length} unchecked`);
      if (action) parts.push('Open items');
      if (!owner) parts.push('Needs owner');
      // Keep exact trimmed names in the private selector, never in report rows.
      let ownerId = 0;
      if (owners && owner) {
        const name = followUps[index]!.owner.trim();
        ownerId = owners.get(name) ?? owners.size + 1;
        owners.set(name, ownerId);
      }
      return {index, date, title, needsOwner: !owner, ownerId, unchecked, hasItems:Boolean(action), text: parts.join(' · ')};
    });
  }
  function timing(date: string, today: string) {
    return !date ? 'Needs date' : date < today ? `Overdue (${date})` :
      date === today ? 'Due today' : `Due ${date}`;
  }
  function byDeadline(a: {date:string}, b: {date:string}) {
    return Number(!a.date) - Number(!b.date) || a.date.localeCompare(b.date);
  }
  function statusUpdate(key: Preset, checked: ReadonlySet<string>, followUps: readonly FollowUp[], now?: Date | string) {
    const today = reportDate(now);
    const total = sections(key).reduce((sum, group) => sum + group.items.length, 0);
    const lines = [`Handoff status · ${today}`, `${checked.size} of ${total} checks confirmed`];
    const rows = statusRows(key, checked, followUps).sort(byDeadline);
    if (!rows.length) lines.push('No open work');
    return [...lines, ...rows.map(row => `- ${timing(row.date, today)} · ${row.text}`)].join('\n');
  }
  function projectKey({preset,details}: Draft) {
    const client = details.client!.trim(), project = details.project!.trim();
    if (!client || !project) return undefined;
    return JSON.stringify([preset, client, project, details.agency!.trim()]);
  }
  function sameProject(current: Draft, draft: Draft) {
    const key = projectKey(current);
    return key !== undefined && key === projectKey(draft);
  }

  // Keep project matching keys and owner names separate from report rows.
  function agendaInput(groups: ReturnType<typeof statusRows>[] = [],
                       projects = new Map<string, number[]>(), owners = new Map<string, number>()) {
    function add(draft: Draft) {
      const number = groups.push(statusRows(draft.preset, checkedItems(draft), draft.sections, owners));
      const key = projectKey(draft);
      if (!key) return false;
      const numbers = projects.get(key) ?? [];
      numbers.push(number);
      projects.set(key,numbers);
      return true;
    }
    function refresh(number: number, draft: Draft) {
      const key = projectKey(draft);
      if (!key || !projects.get(key)?.includes(number)) return false;
      groups[number - 1] = statusRows(draft.preset, checkedItems(draft), draft.sections, owners);
      return true;
    }
    function matches() {
      return [...projects.values()].filter(numbers => numbers.length > 1);
    }
    // Stage extra files together. A failed read must leave even the duplicate warnings intact.
    function fork() {
      const keys = new Map<string, number[]>();
      for (const [key, numbers] of projects) keys.set(key, numbers.slice());
      return agendaInput(groups.slice(), keys, new Map(owners));
    }
    return {add, refresh, groups, matches, owners, fork};
  }
  function agendaWarning(matches: number[][], excluded: ReadonlySet<number> = new Set()) {
    const active = matches.map(numbers => numbers.filter(n => !excluded.has(n))).filter(numbers => numbers.length > 1);
    if (!active.length) return '';
    const list = new Intl.ListFormat('en');
    return active.map(numbers => `Drafts ${list.format(numbers.map(String))} may belong to the same project.`).join(' ') +
      ' Each draft counts separately. Check that you selected only the latest file per project.';
  }
  // All project types share section IDs, titles and positions. Only task wording varies.
  const agendaSections = sections('website').map(({id,title},index) => ({id,title,index}));
  function agenda(groups: ReturnType<typeof statusRows>[], today: string, options: {
    focus?: string; excluded?: ReadonlySet<number>; through?: string; ownerId?: number; section?: string;
  } = {}) {
    const {focus = 'all', excluded = new Set<number>(), through, ownerId} = options;
    const section = agendaSections.find(item => item.id === options.section);
    if (options.section !== undefined && !section) throw new Error('Choose transfer, billing, access or support for --section.');
    const count = groups.length - excluded.size;
    const all = groups.flatMap((group,i) => group.map(row => ({...row, draft:i + 1, overlap:0})))
      .filter(row => !excluded.has(row.draft)).sort(byDeadline);
    // Hidden sections and owners cannot create shared dates or overlaps.
    const pool = all.filter(row => (!section || row.index === section.index) &&
      (ownerId === undefined || row.ownerId === ownerId));
    const sectionLabel = section ? ` · ${section.title}` : '';
    const ownerLabel = ownerId === undefined ? '' : ownerId === 0 ? ' · Unassigned' : ' · Selected owner';
    let rows = pool, label = '';
    if (focus === 'due') {
      label = ' · Overdue or due today';
      rows = pool.filter(row => row.date && row.date <= today);
    } else if (focus === 'range') {
      if (!through || !validDate(through)) throw new Error('Use --through YYYY-MM-DD with --focus range.');
      if (through < today) throw new Error('--through cannot be earlier than the start date.');
      rows = pool.filter(row => row.date >= today && row.date <= through);
    } else if (focus === 'gaps') {
      label = ' · Missing owner or date';
      rows = pool.filter(row => row.needsOwner || !row.date);
    } else if (focus === 'items-only') {
      label = ' · All checks confirmed, items still open';
      rows = pool.filter(row => !row.unchecked.length);
    } else if (focus === 'last-section') {
      label = ' · Drafts with one open section';
      // Count all open sections in the draft before applying either filter.
      rows = pool.filter(row => groups[row.draft - 1]!.length === 1);
    } else if (focus === 'shared' || focus === 'overlaps') {
      label = focus === 'shared' ? ' · Dates shared across drafts' : ' · Same owner and date across drafts';
      const keyFor = (row: typeof pool[number]) => focus === 'shared' ? row.date :
        row.date && row.ownerId ? `${row.date}/${row.ownerId}` : '';
      const draftsByKey = new Map<string, Set<number>>();
      for (const row of pool) {
        const key = keyFor(row);
        if (!key) continue;
        const drafts = draftsByKey.get(key) ?? new Set<number>();
        drafts.add(row.draft);
        draftsByKey.set(key,drafts);
      }
      // Number only visible matches, in order of appearance in the agenda.
      const numbers = new Map<string, number>();
      for (const [key, drafts] of draftsByKey) {
        if (drafts.size >= 2) numbers.set(key, numbers.size + 1);
      }
      rows = pool.flatMap(row => {
        const key = keyFor(row);
        const number = key && numbers.get(key);
        if (!number) return [];
        if (focus === 'shared') return [row];
        return [{...row, overlap:number}];
      });
    } else if (focus !== 'all') {
      throw new Error('Choose all, due, range, gaps, items-only, last-section, shared or overlaps for --focus.');
    }
    function totals(items: typeof rows) {
      const overdue = items.filter(row => row.date && row.date < today).length;
      const dueToday = items.filter(row => row.date === today).length;
      const undated = items.filter(row => !row.date).length;
      return {overdue, dueToday, undated, upcoming:items.length - overdue - dueToday - undated};
    }
    function byOwner() {
      // Group after filtering. A shared deadline can involve several different owners.
      const groups = new Map<number, typeof rows>();
      for (const row of rows) {
        const group = groups.get(row.ownerId) ?? [];
        group.push(row);
        groups.set(row.ownerId,group);
      }
      return Array.from(groups, ([id,items]) => ({
        id, drafts:new Set(items.map(row => row.draft)).size, sections:items.length, ...totals(items),
      }));
    }
    const {overdue, dueToday, undated} = totals(rows);
    const period = focus === 'range' ? `Due ${today} through ${through}` : today;
    const lines = [
      `Handoff agenda · ${period}${label}${sectionLabel}${ownerLabel}`,
      `${count} draft${count === 1 ? '' : 's'} · ` +
        (focus === 'all' && !section && ownerId === undefined ? '' : `Showing ${rows.length} of `) +
        `${all.length} open section${all.length === 1 ? '' : 's'}` +
        (focus === 'range' ? '' : ` · ${overdue} overdue · ${dueToday} due today · ${undated} undated`),
    ];
    if (!rows.length) lines.push(all.length ? 'No matching open sections' : 'No open work');
    for (const {draft,date,text,overlap} of rows) {
      const when = focus === 'range' ? `Due ${date}` : timing(date, today);
      const group = overlap ? `Overlap ${overlap} · ` : '';
      lines.push(`- Draft ${draft} · ${when} · ${group}${text}`);
    }
    function csv() {
      const records = ['Meeting date,Draft,Section,Due date,Timing,Unchecked,Open items,Needs owner,Overlap'];
      // Export only fixed labels, validated dates and counts. Owner IDs stay private.
      for (const {draft,title,date,unchecked,hasItems,needsOwner,overlap} of rows) {
        const status = !date ? 'Needs date' : date < today ? 'Overdue' : date === today ? 'Due today' : 'Upcoming';
        records.push([today, draft, `"${title.replaceAll('"','""')}"`, date, status, unchecked.length,
          hasItems ? 'Yes' : 'No', needsOwner ? 'Yes' : 'No', overlap || ''].join(','));
      }
      return records.join('\r\n') + '\r\n';
    }
    // Closing or reopening a section must not change another event's identity.
    const events = rows.filter(row => row.date).map(({draft,date,title,index}) =>
      ({index:`${draft}-${index}`, summary:`Draft ${draft}: ${title}`, due:date}));
    return {text:lines.join('\n'), events, csv, byOwner};
  }

  function deadlines(key: Preset, checked: ReadonlySet<string>, followUps: readonly FollowUp[]) {
    // Only fixed section titles and validated dates cross into the calendar.
    return openSections(key, checked, followUps).flatMap(({index, title, due}) => {
      if (!validDate(due)) return [];
      return [{index, summary:`Handoff: ${title}`, due}];
    }).sort((a,b) => a.due.localeCompare(b.due));
  }
  function calendarChanges(before: Draft, after: Draft) {
    if (before.preset !== after.preset) throw new Error('Choose two drafts of the same project type.');
    // Compare the actual export lists. A section can close or reopen without a date edit.
    const events = (draft: Draft) => deadlines(draft.preset, checkedItems(draft), draft.sections);
    const changes = eventChanges(events(before), events(after), ['Remove','Move','Add']);
    return 'Handoff calendar changes\n' + (changes.join('\n') || 'No calendar changes');
  }
  type CalendarEvents = ReturnType<typeof deadlines> | ReturnType<typeof agenda>['events'];
  function eventChanges(before: CalendarEvents, after: CalendarEvents, [removed,moved,added]: [string,string,string]) {
    const remaining = new Map(after.map(event => [event.index, event]));
    const lines: string[] = [];
    for (const {index, summary, due} of before) {
      const next = remaining.get(index);
      remaining.delete(index);
      if (!next) lines.push(`- ${removed} · ${due} · ${summary}`);
      else if (next.due !== due) lines.push(`- ${moved} · ${due} → ${next.due} · ${summary}`);
    }
    for (const {summary, due} of remaining.values()) lines.push(`- ${added} · ${due} · ${summary}`);
    return lines;
  }
  function calendarId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,'0')).join('');
  }
  function calendar(events: CalendarEvents, handoffId: string) {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Offboardfirst//Handoff//EN'];
    for (const {index, summary, due} of events) {
      lines.push('BEGIN:VEVENT', `UID:${handoffId}-${index}@offboardfirst.invalid`, `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${due.replaceAll('-', '')}`, 'TRANSP:TRANSPARENT',
        `SUMMARY:${summary.replace(/[\\,;]/g, '\\$&')}`, 'END:VEVENT');
    }
    return [...lines, 'END:VCALENDAR', ''].join('\r\n');
  }
  function message(d: Details) {
    const coverage = clean(d.warranty);
    const contact = clean(d.contact);
    return [
      `Hi ${clean(d.client)},`,
      `Here’s the handoff checklist for ${clean(d.project)}. Please confirm you can open the project files and manage the accounts and billing listed. Let us know if anything is missing before we close out our access.`,
      coverage ? `Support and warranty summary for your review: ${coverage}.` : 'Please confirm any remaining support arrangements with us.',
      contact ? `For follow-up, contact ${contact}.` : 'You can reply here with any questions or outstanding items.',
      `Thanks,\n${clean(d.agency)}`,
    ].join('\n\n');
  }
  function bundle(key: Preset, d: Details, checked: ReadonlySet<string> = new Set(),
                  followUps: readonly FollowUp[] = []) {
    const lines = [
      `# ${markdown(d.project)} — project handoff`, '', disclaimer, '',
      `**Client:** ${markdown(d.client)}  `, `**Agency:** ${markdown(d.agency)}  `,
      `**Project type:** ${presets[key].title}`, '',
    ];
    for (const [i, group] of sections(key).entries()) {
      lines.push(`## ${group.title}`, '');
      group.items.forEach((item,j) => lines.push(`- [${checked.has(`${i}-${j}`) ? 'x' : ' '}] ${item}`));
      const followUp = followUps[i];
      if (followUp && (followUp.owner || followUp.due || followUp.action)) {
        lines.push('',
          `- **Owner:** ${markdown(followUp.owner) || '[Confirm with client]'}`,
          `- **Due date:** ${markdown(followUp.due) || '[Confirm with client]'}`,
          `- **Open items:** ${markdown(followUp.action) || '[Confirm with client]'}`, '');
      } else {
        lines.push('', 'Owner / due date / open items: [Confirm with client]', '');
      }
    }
    lines.push(
      `**Coverage and dates:** ${markdown(d.warranty || '') || '[Confirm agreed terms and end date]'}  `,
      `**Support contact:** ${markdown(d.contact || '') || '[Confirm contact]'}`,
      '', '## Client offboarding message', '',
      ...message(d).split('\n').map(line => line ? `> ${markdown(line)}` : '>'), '',
    );
    return lines.join('\n');
  }
  // Static printouts. Put user data only in escaped text nodes.
  function printable(title: string, body: string) {
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${htmlText(title)}</title>
<style>
@page { margin: 14mm }
body { max-width: 52rem; margin: 2rem auto; padding: 0 5%; color: #163432; font: 1rem/1.45 system-ui,sans-serif; overflow-wrap: anywhere }
header { border-top: .25em solid #006a60; padding-top: .6em }
small, .confirmed { color: #006a60; font-weight: bold }
.open { color: #8a3b09; text-decoration: underline }
small { text-transform: uppercase; letter-spacing: .1em }
h1 { margin: .15em 0; font: 2em/1.1 Georgia,serif }
section, footer { break-inside: avoid; border-top: 1px solid #aebeba; margin-top: 1em; padding-top: .6em }
h2 { font-size: 1.12em; margin: 0; break-after: avoid }
p, ul { margin: .35em 0 0; padding: 0 }
li { list-style: none; margin: .25em 0; padding-left: 6.2em }
b { display: inline-block; width: 7em; margin-left: -7em; font-size: .88em }
.tasks li { padding-left: 1.8em; margin: .6em 0; break-inside: avoid }
.tasks li::before { content: ""; display: inline-block; width: 1em; height: 1em; margin: 0 .6em 0 -1.8em; border: 1.5px solid; vertical-align: -.2em }
footer { font-size: .9em }
@media print {
  body { margin: 0; padding: 0; max-width: none; font: 10.5pt/1.3 Arial,sans-serif; color: black }
}
</style>
</head>
<body>
${body}
</body>
</html>\n`;
  }
  function workSheet(groups: ReturnType<typeof openSections>, filtered: boolean) {
    const title = filtered ? 'Filtered open work' : 'Open work';
    const body = groups.map(({title, remaining, action, owner, due}) => {
      const details = [];
      if (owner) details.push(`<strong>Owner</strong> ${htmlText(owner)}`);
      if (due) details.push(`<strong>Due</strong> ${htmlText(due)}`);
      const tasks = remaining.map(item => `<li>${htmlText(item)}</li>`);
      if (action) tasks.push(`<li><strong>Follow-up</strong> ${htmlText(action)}</li>`);
      return `<section>
<h2>${htmlText(title)}</h2>
${details.length ? `<p>${details.join(' · ')}</p>` : ''}
<ul class="tasks">${tasks.join('\n')}</ul>
</section>`;
    });
    return printable(title, `<header>
<small>Project handoff</small>
<h1>${title}</h1>
</header>
${body.join('\n')}`);
  }
  function handout(key: Preset, d: Details, checked: ReadonlySet<string>, followUps: readonly FollowUp[]) {
    const groups = sections(key);
    const total = groups.reduce((sum, group) => sum + group.items.length, 0);
    const open = openSections(key, checked, followUps);
    const body = groups.map(({title,items},i) => {
      const rows = items.map((item,j) => {
        const state = checked.has(`${i}-${j}`) ? 'Confirmed' : 'Open';
        return `<li><b class="${state.toLowerCase()}">${state}</b> ${htmlText(item)}</li>`;
      });
      const owner = clean(followUps[i]?.owner), due = clean(followUps[i]?.due);
      const action = clean(followUps[i]?.action);
      const needsWork = open.some(section => section.index === i);
      const details = [];
      if (owner || needsWork) details.push(`<strong>Owner</strong> ${htmlText(owner) || 'To confirm'}`);
      if (due || needsWork) details.push(`<strong>Due</strong> ${htmlText(due) || 'To confirm'}`);
      if (action) details.push(`<strong>Open items</strong> ${htmlText(action)}`);
      return `<section>
<h2>${i+1}. ${htmlText(title)}</h2>
<ul>${rows.join('\n')}</ul>
${details.length ? `<p>${details.join(' · ')}</p>` : ''}
</section>`;
    });
    return printable('Project handoff', `<header>
<small>Project handoff · ${htmlText(presets[key].title)}</small>
<h1>${htmlText(d.project)}</h1>
<p><strong>Client</strong> ${htmlText(d.client)} · <strong>Agency</strong> ${htmlText(d.agency)}</p>
<p>${checked.size} of ${total} checks confirmed · ${open.length} open section${open.length === 1 ? '' : 's'}</p>
</header>
${body.join('\n')}
<footer>
<h2>Support and warranty</h2>
<p>${htmlText(d.warranty || '') || 'Confirm agreed terms and end date'}</p>
<p><strong>Contact</strong> ${htmlText(d.contact || '') || 'To confirm'}</p>
<p>This handoff is not a legal contract or legal advice.</p>
</footer>`);
  }
  function audit() {
    return ['# Day-one offboarding audit', '', disclaimer, '',
      '- [ ] Client can open the final files and restore a backup.',
      '- [ ] Client controls the domain, hosting, billing and recovery contacts.',
      '- [ ] Client administrator access is confirmed before agency access changes.',
      '- [ ] Access review and credential rotation have assigned owners.',
      '- [ ] Support dates, contact and unresolved items are confirmed.', '',
    ].join('\n');
  }
  return {disclaimer, presets, preset, sections, openSections, openWork, validDate, reportDate, checkedItems, sameProject, agendaInput, agendaWarning, agendaSections, agenda, statusUpdate,
    draftLimit, draftFields, parseDraft, draftChanges, changeReport, deadlines, calendarChanges, eventChanges, calendarId, calendar, message, bundle, handout, audit};
}

import type {createKit} from './core.js';

// Embedded in the offline page. Keep report rows separate from private selectors and project matching keys.
export function bindAgenda(kit: ReturnType<typeof createKit>,
                           download: (text: string, type: string, name: string) => void) {
  const byId = (id: string) => document.getElementById(id)!;
  const picker = byId('agenda-files') as HTMLInputElement;
  const open = byId('agenda-open');
  const add = byId('agenda-add') as HTMLButtonElement;
  const more = byId('agenda-more') as HTMLInputElement;
  const revision = byId('agenda-revision') as HTMLInputElement;
  const review = byId('agenda-refresh-review') as HTMLDetailsElement;
  const summary = byId('agenda-refresh-summary');
  const refreshChanges = byId('agenda-refresh-changes');
  const undo = byId('agenda-undo') as HTMLButtonElement;
  const date = byId('agenda-date') as HTMLInputElement;
  const through = byId('agenda-through') as HTMLInputElement;
  const focus = byId('agenda-focus') as HTMLSelectElement;
  const section = byId('agenda-section') as HTMLSelectElement;
  for (const {id,title} of kit.agendaSections) section.add(new Option(title,id));
  const key = byId('agenda-key') as HTMLDetailsElement;
  const names = byId('agenda-names');
  const owners = byId('agenda-owners') as HTMLDetailsElement;
  const owner = byId('agenda-owner') as HTMLSelectElement;
  const ownerStatus = byId('agenda-owner-status');
  const workload = byId('agenda-workload');
  const body = workload.querySelector('tbody')!;
  const preview = byId('agenda-preview');
  const copy = byId('copy-agenda') as HTMLButtonElement;
  const csv = byId('agenda-csv') as HTMLButtonElement;
  const calendar = byId('agenda-calendar') as HTMLButtonElement;
  const restore = byId('agenda-restore') as HTMLButtonElement;
  const comparison = byId('agenda-comparison') as HTMLDetailsElement;
  const report = byId('agenda-changes');
  const status = byId('agenda-status');
  const warning = byId('agenda-warning');
  let input = kit.agendaInput();
  type Rows = typeof input.groups[number];
  let previous: {number: number; rows: Rows; filename: string} | undefined;
  type Agenda = ReturnType<typeof kit.agenda>;
  let view: Agenda | undefined;
  let lastDownload: ReturnType<typeof snapshot> | undefined;
  let calendarId = '';
  let generation = 0;

  function snapshot(events: Agenda['events']) {
    return {
      events, date:date.value, through:through.value, focus:focus.value, section:section.value, owner:owner.value,
      included:Array.from(names.querySelectorAll('input'), box => box.checked),
    };
  }
  function compareCalendar(current?: Agenda['events']) {
    // A valid view with no dated work can still explain every previous event.
    const changes = lastDownload && current && kit.eventChanges(lastDownload.events, current, ['Left view','Moved','Entered view']);
    restore.hidden = !lastDownload;
    comparison.hidden = !changes;
    byId('agenda-change-count').textContent = changes ? ` · ${changes.length}` : '';
    report.textContent = changes ? changes.join('\n') || 'No calendar changes' : '';
  }
  function showWorkload(agenda?: Agenda) {
    body.replaceChildren();
    const groups = agenda?.byOwner() ?? [];
    workload.hidden = !groups.length;
    if (!groups.length) return;
    const labels = new Map(Array.from(owner.options, option => [option.value,option.textContent]));
    for (const {id,drafts,sections,overdue,dueToday,upcoming,undated} of groups) {
      const row = body.insertRow();
      const heading = document.createElement('th');
      heading.scope = 'row';
      const name = document.createElement('bdi');
      name.textContent = labels.get(String(id))!;
      heading.append(name);
      row.append(heading);
      for (const count of [drafts,sections,overdue,dueToday,upcoming,undated]) {
        row.insertCell().textContent = String(count);
      }
    }
  }
  function render() {
    byId('agenda-overlaps').hidden = focus.value !== 'overlaps';
    const range = focus.value === 'range';
    byId('agenda-range').hidden = !range;
    through.min = date.value;
    const {groups} = input;
    if (!groups.length) return;
    const ownerId = owner.value === '' ? undefined : Number(owner.value);
    ownerStatus.textContent = ownerId === undefined ? '' : ownerId === 0 ? ' · Unassigned' : ' · One owner selected';
    const unchecked = names.querySelectorAll<HTMLInputElement>('input:not(:checked)');
    const excluded = new Set(Array.from(unchecked, box => Number(box.value)));
    const included = groups.length - excluded.size;
    byId('agenda-count').textContent = ` · ${included} of ${groups.length} included`;
    warning.textContent = kit.agendaWarning(input.matches(), excluded);
    if (add.disabled) return;
    const problem = !included ? 'Include at least one draft under Show filenames (private).' :
      !kit.validDate(date.value) ? 'Choose a valid meeting date.' :
      range && (!kit.validDate(through.value) || through.value < date.value)
        ? 'Choose an end date on or after the meeting date.' : '';
    view = problem ? undefined : kit.agenda(groups, date.value, {
      focus:focus.value, section:section.value || undefined, excluded, through:through.value, ownerId,
    });
    const events = view?.events ?? [];
    showWorkload(view);
    preview.textContent = view?.text ?? '';
    preview.hidden = copy.disabled = csv.disabled = !view;
    calendar.disabled = !events.length;
    compareCalendar(view?.events);
    status.textContent = problem || (events.length
      ? `Agenda ready to review. Calendar includes ${events.length} event${events.length === 1 ? '' : 's'}.`
      : 'Agenda ready to review. No open sections have due dates in this view.');
  }
  function clear() {
    generation++;
    forgetRefresh();
    input = kit.agendaInput();
    open.textContent = 'Choose drafts…';
    add.hidden = true;
    add.disabled = false;
    byId('agenda-count').textContent = '';
    view = undefined;
    lastDownload = undefined;
    comparison.open = false;
    compareCalendar();
    calendarId = '';
    picker.value = more.value = revision.value = '';
    revision.onchange = null;
    key.open = false;
    names.replaceChildren();
    owners.hidden = true;
    owners.open = false;
    owner.replaceChildren();
    showWorkload();
    ownerStatus.textContent = '';
    warning.textContent = preview.textContent = status.textContent = '';
    key.hidden = preview.hidden = copy.disabled = csv.disabled = calendar.disabled = true;
  }
  function reset() {
    clear();
    date.value = kit.reportDate();
    through.value = '';
    focus.value = 'all';
    section.value = '';
    render();
  }
  byId('details').addEventListener('reset', reset);
  byId('agenda-clear').onclick = reset;
  open.onclick = () => picker.click();
  add.onclick = () => more.click();
  function reviewRefresh(number: number, before: Rows, after: Rows) {
    // Compare the complete draft by section, even if the current view excludes it.
    const lines: string[] = [];
    for (const old of before) {
      const row = after.find(item => item.index === old.index);
      if (!row) {
        lines.push(`Closed · ${old.title}` + (old.date ? ` · Was due ${old.date}` : ''));
        continue;
      }
      const edits: string[] = [];
      const confirmed = old.unchecked.filter(i => !row.unchecked.includes(i)).length;
      const reopened = row.unchecked.filter(i => !old.unchecked.includes(i)).length;
      if (confirmed) edits.push(`${confirmed} newly confirmed`);
      if (reopened) edits.push(`${reopened} reopened`);
      if (old.hasItems !== row.hasItems) edits.push(row.hasItems ? 'Open items added' : 'Open items cleared');
      if (old.ownerId !== row.ownerId) {
        edits.push(old.needsOwner ? 'Owner assigned' : row.needsOwner ? 'Owner removed' : 'Owner changed');
      }
      if (old.date !== row.date) edits.push(`${old.date || 'No date'} → ${row.date || 'No date'}`);
      if (edits.length) lines.push([row.title, ...edits].join(' · '));
    }
    for (const row of after) {
      if (!before.some(item => item.index === row.index)) {
        lines.push(`Reopened · ${row.text} · ${row.date || 'Needs date'}`);
      }
    }
    summary.textContent = `Draft ${number} refresh · ${lines.length} section${lines.length === 1 ? '' : 's'} changed`;
    refreshChanges.textContent = lines.join('\n') || 'No changes to agenda details';
    review.hidden = false;
  }
  function forgetRefresh() {
    previous = undefined;
    review.hidden = true;
    review.open = false;
    summary.textContent = refreshChanges.textContent = '';
    undo.hidden = true;
    undo.disabled = false;
    undo.textContent = '';
  }
  undo.onclick = () => {
    if (!previous || add.disabled) return;
    const {number, rows, filename} = previous;
    // Refresh keeps the project key and owner IDs stable, even across later additions.
    input.groups[number - 1] = rows;
    names.children[number - 1]!.querySelector('bdi')!.textContent = filename;
    forgetRefresh();
    updateOwners();
    render();
    status.textContent = `Draft ${number} restored. ${status.textContent}`;
  };
  csv.onclick = () => {
    if (!view) return;
    download(view.csv(), 'text/csv', 'handoff-agenda.csv');
    status.textContent = 'Agenda CSV download requested.';
  };
  calendar.onclick = () => {
    if (!view?.events.length || !kit.validDate(date.value)) return;
    const {events} = view;
    calendarId ||= kit.calendarId();
    download(kit.calendar(events, calendarId), 'text/calendar', 'handoff-agenda.ics');
    lastDownload = snapshot(events);
    compareCalendar(events);
    status.textContent = 'Calendar download requested. Import the file in your calendar app.';
  };
  restore.onclick = () => {
    if (!lastDownload || add.disabled) return;
    const saved = lastDownload;
    date.value = saved.date;
    through.value = saved.through;
    focus.value = saved.focus;
    section.value = saved.section;
    // Draft numbers stay fixed. Later additions stay loaded but out of this comparison.
    names.querySelectorAll('input').forEach((box,i) => box.checked = saved.included[i] ?? false);
    updateOwners(saved.owner);
    render();
    status.textContent = `Calendar filters restored using the latest drafts. ${status.textContent}`;
  };
  date.oninput = date.onchange = through.oninput = through.onchange = render;
  focus.onchange = section.onchange = names.onchange = owner.onchange = render;
  picker.onchange = () => load(picker);
  more.onchange = () => load(more);
  function setReading(busy: boolean) {
    undo.disabled = restore.disabled = add.disabled = busy;
    for (const button of names.querySelectorAll('button')) button.disabled = busy;
    if (busy) {
      view = undefined;
      showWorkload();
      copy.disabled = csv.disabled = calendar.disabled = true;
      compareCalendar();
    }
  }
  function appendFile(number: number, filename: string, named: boolean) {
    const item = document.createElement('li');
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = String(number);
    box.checked = true;
    const name = document.createElement('bdi');
    name.textContent = filename;
    label.append(box, `Draft ${number} · `, name);
    item.append(label);
    if (named) {
      const button = document.createElement('button');
      button.textContent = 'Refresh…';
      button.setAttribute('aria-label', `Refresh Draft ${number}`);
      button.onclick = () => {
        revision.onchange = () => load(revision, number);
        revision.click();
      };
      item.append(button);
    }
    names.append(item);
  }
  function updateOwners(selected = owner.value) {
    const active = new Set(input.groups.flatMap(group => group.map(row => row.ownerId)));
    owner.replaceChildren(new Option('All sections', ''), new Option('Unassigned', '0'));
    for (const [name,id] of input.owners) {
      // Never broaden the export when the selected owner's last section closes.
      if (active.has(id) || String(id) === selected) owner.add(new Option(`Owner · ${name}`, String(id)));
    }
    owner.value = selected;
  }
  async function load(source: HTMLInputElement, target?: number) {
    const files = Array.from(source.files ?? []);
    source.value = '';
    if (!files.length) return;
    if (source === picker) clear();
    const ticket = ++generation;
    const offset = input.groups.length;
    const next = input.fork();
    const named: boolean[] = [];
    setReading(true);
    status.textContent = 'Reading drafts…';
    function failed(message: string) {
      if (ticket !== generation) return;
      setReading(false);
      render();
      status.textContent = message;
    }
    for (const [i,file] of files.entries()) {
      try {
        if (file.size > kit.draftLimit) throw new Error();
        const bytes = await file.arrayBuffer();
        if (ticket !== generation) return;
        const text = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
        const draft = kit.parseDraft(text);
        if (target === undefined) named.push(next.add(draft));
        else if (!next.refresh(target, draft)) {
          return failed(`Draft ${target} unchanged. Choose a file with the same client, project, agency and project type.`);
        }
      } catch {
        if (target !== undefined) {
          return failed(`Draft ${target} unchanged. Choose a valid Offboardfirst JSON file of 1 MiB or less.`);
        }
        const result = offset ? ' No drafts added. Your previous selection is intact.' : '';
        return failed(`Could not read Draft ${offset + i + 1}.${result} Choose matching Offboardfirst JSON files of 1 MiB or less each.`);
      }
    }
    if (target !== undefined) {
      const name = names.children[target - 1]!.querySelector('bdi')!;
      previous = {number:target, rows:input.groups[target - 1]!, filename:name.textContent!};
      reviewRefresh(target, previous.rows, next.groups[target - 1]!);
      name.textContent = files[0]!.name;
      undo.textContent = `Undo refresh of Draft ${target}`;
      undo.hidden = false;
    }
    input = next;
    open.textContent = 'Replace drafts…';
    add.hidden = false;
    setReading(false);
    if (target === undefined) files.forEach((file,i) => appendFile(offset + i + 1, file.name, named[i]!));
    updateOwners();
    owners.hidden = key.hidden = false;
    render();
    if (target !== undefined) status.textContent = `Draft ${target} refreshed. ${status.textContent}`;
  }
  reset();
}

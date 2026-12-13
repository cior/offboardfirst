import type {createKit} from './core.js';

// Embedded in the offline page. Keep report rows separate from private selectors and project matching keys.
export function bindAgenda(kit: ReturnType<typeof createKit>,
                           download: (text: string, type: string, name: string) => void) {
  const byId = (id: string) => document.getElementById(id)!;
  const picker = byId('agenda-files') as HTMLInputElement;
  const open = byId('agenda-open');
  const add = byId('agenda-add') as HTMLButtonElement;
  const more = byId('agenda-more') as HTMLInputElement;
  const date = byId('agenda-date') as HTMLInputElement;
  const through = byId('agenda-through') as HTMLInputElement;
  const focus = byId('agenda-focus') as HTMLSelectElement;
  const key = byId('agenda-key') as HTMLDetailsElement;
  const names = byId('agenda-names');
  const owners = byId('agenda-owners') as HTMLDetailsElement;
  const owner = byId('agenda-owner') as HTMLSelectElement;
  const ownerStatus = byId('agenda-owner-status');
  const preview = byId('agenda-preview');
  const copy = byId('copy-agenda') as HTMLButtonElement;
  const calendar = byId('agenda-calendar') as HTMLButtonElement;
  const status = byId('agenda-status');
  const warning = byId('agenda-warning');
  let input = kit.agendaInput();
  let events: ReturnType<typeof kit.agenda>['events'] = [];
  let calendarId = '';
  let generation = 0;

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
    const view = problem ? undefined : kit.agenda(groups, date.value, {
      focus:focus.value, excluded, through:through.value, ownerId,
    });
    events = view?.events ?? [];
    preview.textContent = view?.text ?? '';
    preview.hidden = copy.disabled = !view;
    calendar.disabled = !events.length;
    status.textContent = problem || (events.length
      ? `Agenda ready to review. Calendar includes ${events.length} event${events.length === 1 ? '' : 's'}.`
      : 'Agenda ready to review. No open sections have due dates in this view.');
  }
  function clear() {
    generation++;
    input = kit.agendaInput();
    open.textContent = 'Choose drafts…';
    add.hidden = true;
    add.disabled = false;
    byId('agenda-count').textContent = '';
    events = [];
    calendarId = '';
    picker.value = more.value = '';
    key.open = false;
    names.replaceChildren();
    owners.hidden = true;
    owners.open = false;
    owner.replaceChildren();
    ownerStatus.textContent = '';
    warning.textContent = preview.textContent = status.textContent = '';
    key.hidden = preview.hidden = copy.disabled = calendar.disabled = true;
  }
  function reset() {
    clear();
    date.value = kit.reportDate();
    through.value = '';
    focus.value = 'all';
    render();
  }
  byId('details').addEventListener('reset', reset);
  byId('agenda-clear').onclick = reset;
  open.onclick = () => picker.click();
  add.onclick = () => more.click();
  calendar.onclick = () => {
    if (!events.length || !kit.validDate(date.value)) return;
    calendarId ||= kit.calendarId();
    download(kit.calendar(events, calendarId), 'text/calendar', 'handoff-agenda.ics');
    status.textContent = 'Calendar download requested. Import the file in your calendar app.';
  };
  date.oninput = date.onchange = through.oninput = through.onchange = render;
  focus.onchange = names.onchange = owner.onchange = render;
  picker.onchange = () => load(picker);
  more.onchange = () => load(more);
  async function load(source: HTMLInputElement) {
    const files = Array.from(source.files ?? []);
    source.value = '';
    if (!files.length) return;
    if (source === picker) clear();
    const ticket = ++generation;
    const offset = input.groups.length;
    const next = input.fork();
    add.disabled = copy.disabled = calendar.disabled = true;
    status.textContent = 'Reading drafts…';
    for (const [i,file] of files.entries()) {
      try {
        if (file.size > kit.draftLimit) throw new Error();
        const bytes = await file.arrayBuffer();
        if (ticket !== generation) return;
        const text = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
        next.add(kit.parseDraft(text));
      } catch {
        if (ticket === generation) {
          add.disabled = false;
          render();
          const result = offset ? ' No drafts added. Your previous selection is intact.' : '';
          status.textContent = `Could not read Draft ${offset + i + 1}.${result} Choose matching Offboardfirst JSON files of 1 MiB or less each.`;
        }
        return;
      }
    }
    const previousOwners = input.owners.size;
    input = next;
    open.textContent = 'Replace drafts…';
    add.hidden = add.disabled = false;
    files.forEach((file,i) => {
      const number = offset + i + 1;
      const item = document.createElement('li');
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.value = String(number);
      box.checked = true;
      label.append(box, `Draft ${number} · ${file.name}`);
      item.append(label);
      names.append(item);
    });
    if (!offset) {
      owner.add(new Option('All sections', ''));
      owner.add(new Option('Unassigned', '0'));
    }
    for (const [name,id] of input.owners) {
      if (id > previousOwners) owner.add(new Option(`Owner · ${name}`, String(id)));
    }
    owners.hidden = key.hidden = false;
    render();
  }
  reset();
}

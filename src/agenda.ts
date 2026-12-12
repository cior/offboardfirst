import type {createKit} from './core.js';

// Embedded in the offline page. Keep only report rows and a separate, private filename key.
export function bindAgenda(kit: ReturnType<typeof createKit>,
                           download: (text: string, type: string, name: string) => void) {
  const byId = (id: string) => document.getElementById(id)!;
  const picker = byId('agenda-files') as HTMLInputElement;
  const date = byId('agenda-date') as HTMLInputElement;
  const focus = byId('agenda-focus') as HTMLSelectElement;
  const key = byId('agenda-key') as HTMLDetailsElement;
  const names = byId('agenda-names');
  const preview = byId('agenda-preview');
  const copy = byId('copy-agenda') as HTMLButtonElement;
  const calendar = byId('agenda-calendar') as HTMLButtonElement;
  const status = byId('agenda-status');
  const warning = byId('agenda-warning');
  let groups: ReturnType<typeof kit.agendaInput>['groups'] = [];
  let events: ReturnType<typeof kit.agenda>['events'] = [];
  let calendarId = '';
  let generation = 0;

  function render() {
    if (!groups.length) return;
    const valid = kit.validDate(date.value);
    const view = valid ? kit.agenda(groups, date.value, focus.value) : undefined;
    events = view?.events ?? [];
    preview.textContent = view?.text ?? '';
    preview.hidden = copy.disabled = !valid;
    calendar.disabled = !valid || !events.length;
    status.textContent = !valid ? 'Choose a valid meeting date.' : events.length
      ? `Agenda ready to review. Calendar includes ${events.length} event${events.length === 1 ? '' : 's'}.`
      : 'Agenda ready to review. No open sections have due dates in this view.';
  }
  function clear() {
    generation++;
    groups = [];
    events = [];
    calendarId = '';
    picker.value = '';
    key.open = false;
    names.replaceChildren();
    warning.textContent = preview.textContent = status.textContent = '';
    key.hidden = preview.hidden = copy.disabled = calendar.disabled = true;
  }
  function reset() {
    clear();
    date.value = kit.reportDate();
    focus.value = 'all';
  }
  byId('details').addEventListener('reset', reset);
  byId('agenda-clear').onclick = reset;
  byId('agenda-open').onclick = () => picker.click();
  calendar.onclick = () => {
    if (!events.length || !kit.validDate(date.value)) return;
    calendarId ||= kit.calendarId();
    download(kit.calendar(events, calendarId), 'text/calendar', 'handoff-agenda.ics');
    status.textContent = 'Calendar download requested. Import the file in your calendar app.';
  };
  date.oninput = date.onchange = render;
  focus.onchange = render;
  picker.onchange = async () => {
    const files = Array.from(picker.files ?? []);
    clear();
    if (!files.length) return;
    const ticket = generation;
    const input = kit.agendaInput();
    status.textContent = 'Reading drafts…';
    for (const [i,file] of files.entries()) {
      try {
        if (file.size > kit.draftLimit) throw new Error();
        const bytes = await file.arrayBuffer();
        if (ticket !== generation) return;
        const text = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
        input.add(kit.parseDraft(text));
      } catch {
        if (ticket === generation) {
          status.textContent = `Could not read Draft ${i + 1}. Choose matching Offboardfirst JSON files of 1 MiB or less each.`;
        }
        return;
      }
    }
    groups = input.groups;
    warning.textContent = input.warning();
    files.forEach((file,i) => {
      const item = document.createElement('li');
      item.textContent = `Draft ${i + 1} · ${file.name}`;
      names.append(item);
    });
    key.hidden = false;
    render();
  };
  reset();
}

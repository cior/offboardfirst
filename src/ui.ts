import {createKit} from './core.js';
import {bindAgenda} from './agenda.js';
import {bindDraft} from './draft.js';
import {style} from './style.js';

function mount(kit: ReturnType<typeof createKit>, setupDraft: typeof bindDraft, setupAgenda: typeof bindAgenda) {
  const byId = (id: string) => document.getElementById(id)!;
  const form = byId('details') as HTMLFormElement;
  const value = (name: string) => (form.elements.namedItem(name) as HTMLInputElement).value.trim();
  const panel = byId('groups');
  const overview = byId('overview') as HTMLDetailsElement;
  const links = byId('section-links');
  const followUp = byId('follow-up') as HTMLTemplateElement;
  const outputs = byId('outputs');
  const status = byId('status');
  const update = byId('update');
  const updateReview = byId('update-review') as HTMLDetailsElement;
  const updateStatus = byId('update-status');
  const workStatus = byId('work-status');
  const work = byId('work');
  const workOwner = byId('work-owner') as HTMLSelectElement;
  const workDeadline = byId('work-deadline') as HTMLSelectElement;
  const workDueFrom = byId('work-due-from') as HTMLInputElement;
  const workDueBy = byId('work-due-by') as HTMLInputElement;
  const workFormat = byId('work-format') as HTMLSelectElement;
  const workSince = byId('work-since') as HTMLInputElement;
  const workReassigned = byId('work-reassigned') as HTMLInputElement;
  const omitOwnersAndNotes = byId('work-omit') as HTMLInputElement;
  const namedOwners = byId('named-owners');
  const workEmpty = byId('work-empty');
  const copyWork = document.querySelector<HTMLButtonElement>('[data-copy="work"]')!;
  const printWork = byId('print-work') as HTMLButtonElement;
  const downloadDates = byId('download-dates') as HTMLButtonElement;
  const dateStatus = byId('date-status');
  const move = byId('move-dates') as HTMLDetailsElement;
  const moveChoices = byId('move-choices');
  const moveFrom = byId('move-from');
  const weekdays = byId('move-weekdays') as HTMLInputElement;
  const daysOff = byId('move-days-off') as HTMLTextAreaElement;
  const firstDue = byId('first-due') as HTMLInputElement;
  const proposal = byId('move-preview');
  const moveWarning = byId('move-warning');
  const applyMove = byId('apply-move') as HTMLButtonElement;
  const undoReview = byId('undo-review') as HTMLDetailsElement;
  const undoPreview = byId('undo-preview');
  let lastMove: {field: HTMLInputElement, due: string, next: string, summary: string}[] = [];
  const preview = byId('preview') as HTMLTextAreaElement;
  const exampleLink = byId('example-link');
  const exampleHint = byId('example-hint');
  let activePreset = '';
  let handoffId = '';
  let revision = 0;

  function updateOwners(owners: string[]) {
    const options = [...namedOwners.querySelectorAll('option')];
    if (owners.length === options.length && owners.every((name,i) => options[i]?.value === 'owner:' + name)) return;
    const selected = workOwner.value;
    namedOwners.replaceChildren(...owners.map(name => new Option('Owner · ' + name, 'owner:' + name)));
    // A rename or removal must never silently widen the next copy to all owners.
    workOwner.value = selected;
    if (workOwner.selectedIndex === -1) workOwner.value = '';
  }

  function updateOverview(groups: ReturnType<typeof kit.openSections>) {
    const count = groups.length;
    const notes = groups.filter(group => group.action).length;
    const detail = notes === count ? ' with open items' : notes ? ` · ${notes} with open items` : '';
    byId('overview-summary').textContent = count
      ? `${count} open section${count === 1 ? '' : 's'}${detail}`
      : 'No open work';
    byId('overview-hint').textContent = count
      ? 'Choose a section to jump to a missing owner or date, an open item or an unchecked task.'
      : 'All checks are confirmed and no open items remain.';
    for (const [index, button] of links.querySelectorAll('button').entries()) {
      const group = groups.find(item => item.index === index);
      button.hidden = !group;
      if (!group) continue;
      const {owner, due, action, remaining} = group;
      const dated = kit.validDate(due);
      const flags = [];
      if (remaining.length) flags.push(`${remaining.length} unchecked`);
      if (action) flags.push('Open items');
      if (!owner) flags.push('Needs owner');
      if (!dated) flags.push('Needs date');
      button.querySelector('span')!.textContent = flags.join(' · ');
      button.onclick = () => {
        const section = panel.children[index]!;
        const field = !owner ? 'owner' : !dated ? 'due' : action ? 'action' : '';
        if (field) section.querySelector('details')!.open = true;
        const selector = field ? `[name="${field}"]` : 'input[type=checkbox]:not(:checked)';
        section.querySelector<HTMLInputElement>(selector)!.focus();
      };
    }
  }

  function resetMove() {
    moveChoices.replaceChildren();
    moveFrom.textContent = '';
    weekdays.checked = false;
    daysOff.value = '';
    byId('days-off-options').hidden = true;
    firstDue.value = proposal.textContent = moveWarning.textContent = '';
    applyMove.disabled = true;
    move.open = false;
  }

  function clearUndo() {
    lastMove = [];
    undoPreview.textContent = '';
    undoReview.open = false;
    undoReview.hidden = true;
  }

  function moveChanged() {
    return lastMove.some(({field,next}) => field.value !== next);
  }

  byId('undo-move').onclick = () => {
    if (!lastMove.length) return;
    // Check the whole move again before writing any field, even without an input event.
    const changed = moveChanged();
    if (!changed) {
      for (const {field,due} of lastMove) field.value = due;
      resetMove();
    }
    clearUndo();
    panel.dispatchEvent(new Event('input',{bubbles:true}));
    dateStatus.textContent = changed ? 'A moved deadline has changed. No dates were restored.' : 'Previous dates restored.';
    byId('date-summary').focus();
  };

  // Count from a Monday at UTC midnight. Five slots per week keep weekday gaps
  // intact across weekends and daylight saving changes, even for long moves.
  const firstMonday = Date.parse('0001-01-01');
  const dayMs = 86_400_000;
  function isWeekend(date: string) {
    const day = new Date(date).getUTCDay();
    return day === 0 || day === 6;
  }
  function dayIndex(date: string, weekLength: number) {
    const days = (Date.parse(date) - firstMonday) / dayMs;
    return Math.floor(days / 7) * weekLength + days % 7;
  }
  function dateAt(index: number, weekLength: number, skipped: number[]) {
    // Restore skipped slots in order. Each one can push the date onto another day off.
    for (const slot of skipped) {
      if (slot > index) break;
      index++;
    }
    const days = Math.floor(index / weekLength) * 7 + index % weekLength;
    return new Date(firstMonday + days * dayMs).toISOString().split('T')[0]!;
  }

  function reviewMove(events: ReturnType<typeof kit.deadlines>, followUps: readonly {owner: string}[]) {
    move.hidden = !events.length;
    if (!events.length) return;
    // Keep the selection across unrelated edits and exports until the deadline list changes.
    if (!moveChoices.childElementCount) {
      for (const {index,summary,due} of events) {
        const label = document.createElement('label');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.autocomplete = 'off';
        box.value = String(index);
        box.checked = true;
        label.append(box, `${due}${isWeekend(due) ? ' (weekend)' : ''} · ${summary}`);
        moveChoices.append(label);
      }
    }
    const previewMove = () => {
      applyMove.disabled = true;
      byId('days-off-options').hidden = !weekdays.checked;
      proposal.textContent = moveWarning.textContent = '';
      const boxes = moveChoices.querySelectorAll<HTMLInputElement>('input:checked');
      const selected = new Set(Array.from(boxes, box => Number(box.value)));
      const moving = events.filter(event => selected.has(event.index));
      const first = moving[0];
      const from = first?.due ?? '';
      // A different starting date would give the same target a different meaning.
      if (moveFrom.textContent !== from) firstDue.value = '';
      moveFrom.textContent = from;
      firstDue.disabled = !first;
      if (!first) {
        proposal.textContent = 'Select at least one deadline to move.';
        return;
      }
      if (panel.querySelector('input[type=date]:invalid')) {
        proposal.textContent = 'Complete or clear invalid due dates before moving deadlines.';
        return;
      }
      if (weekdays.checked && moving.some(({due}) => isWeekend(due))) {
        proposal.textContent = 'Uncheck weekend deadlines or turn off weekday counting.';
        return;
      }
      const excluded = new Set(weekdays.checked ? daysOff.value.split(/[,\s]+/).filter(Boolean) : []);
      if ([...excluded].some(date => !kit.validDate(date))) {
        proposal.textContent = 'Enter each day off as a valid YYYY-MM-DD date.';
        return;
      }
      const conflict = moving.find(({due}) => excluded.has(due));
      if (conflict) {
        proposal.textContent = `Uncheck deadlines on ${conflict.due} or remove that day off.`;
        return;
      }
      const target = firstDue.value;
      if (!kit.validDate(target) || target === from) {
        if (target || !firstDue.validity.valid) proposal.textContent = 'Choose a different valid date.';
        return;
      }
      if (weekdays.checked && isWeekend(target)) {
        proposal.textContent = 'Choose a Monday through Friday for the new deadline.';
        return;
      }
      if (excluded.has(target)) {
        proposal.textContent = 'Choose a new deadline outside your days off.';
        return;
      }
      const weekLength = weekdays.checked ? 5 : 7;
      const skipped = [...excluded].filter(date => !isWeekend(date)).map(date => dayIndex(date,5)).sort((a,b) => a-b);
      function workingIndex(date: string) {
        const index = dayIndex(date,weekLength);
        return index - skipped.filter(slot => slot < index).length;
      }
      const offset = workingIndex(target) - workingIndex(from);
      const changes = moving.map(({index,summary,due}) => ({
        field:panel.children[index]!.querySelector<HTMLInputElement>('[name=due]')!,
        index, summary, due, next:dateAt(workingIndex(due) + offset,weekLength,skipped),
      }));
      if (changes.some(({next}) => !kit.validDate(next))) {
        proposal.textContent = 'A deadline would fall after 9999-12-31. Choose an earlier date.';
        return;
      }
      proposal.textContent = changes.map(({summary,due,next}) => `${due} → ${next}  ${summary}`).join('\n');
      // List each fixed deadline once, even if several sections move onto it.
      const overlaps = events.flatMap(({index, due, summary}) => {
        if (selected.has(index)) return [];
        const arriving = changes.filter(change => change.next === due);
        if (!arriving.length) return [];
        const owner = followUps[index]!.owner;
        const sameOwner = owner && arriving.some(change => followUps[change.index]!.owner === owner);
        return [`${due} · ${summary}${sameOwner ? ' · Same owner' : ''}`];
      });
      if (overlaps.length) moveWarning.textContent = ['New dates overlap fixed deadlines', ...overlaps].join('\n');
      applyMove.disabled = false;
      return changes;
    };
    move.oninput = move.onchange = event => {
      event.stopPropagation();
      dateStatus.textContent = '';
      previewMove();
    };
    return previewMove();
  }
  applyMove.onclick = () => {
    const reviewed = proposal.textContent, warning = moveWarning.textContent;
    // Recheck fixed deadlines and owners too, even if an input event was missed.
    const {changes} = refresh();
    if (!changes || reviewed !== proposal.textContent || warning !== moveWarning.textContent) {
      dateStatus.textContent = 'The preview changed. Review the dates again.';
      return;
    }
    for (const {field,next} of changes) field.value = next;
    lastMove = changes;
    undoPreview.textContent = changes.map(({summary,due,next}) => `${next} → ${due}  ${summary}`).join('\n');
    undoReview.open = false;
    undoReview.hidden = false;
    // Refresh every output and cancel any pending replacement as for a manual edit.
    panel.dispatchEvent(new Event('input',{bubbles:true}));
    dateStatus.textContent = 'Due dates moved. Save a draft to keep the changes.';
    move.querySelector('summary')!.focus();
  };
  byId('cancel-move').onclick = () => {
    resetMove();
    refresh();
    move.querySelector('summary')!.focus();
  };

  function syncChecklist(rebuild = false) {
    const key = kit.preset(value('preset'));
    if (rebuild || activePreset !== key) {
      activePreset = key;
      exampleLink.hidden = false;
      exampleHint.hidden = true;
      handoffId = '';
      resetMove();
      clearUndo();
      workOwner.value = 'all';
      workDeadline.value = 'all';
      workDueFrom.value = '';
      workDueBy.value = '';
      workFormat.value = 'text';
      workSince.checked = false;
      overview.open = false;
      links.replaceChildren();
      panel.replaceChildren();
      kit.sections(key).forEach((group,i) => {
        const jump = document.createElement('button');
        jump.append(group.title, document.createElement('span'));
        links.append(jump);
        const section = document.createElement('section');
        const heading = document.createElement('h3');
        heading.id = `group-${i}`;
        section.setAttribute('aria-labelledby', heading.id);
        heading.textContent = `0${i+1}   ${group.title}`;
        section.append(heading);
        group.items.forEach((text,j) => {
          const label = document.createElement('label');
          const box = document.createElement('input');
          box.type = 'checkbox';
          box.value = `${i}-${j}`;
          box.autocomplete = 'off';
          const span = document.createElement('span');
          span.textContent = text;
          label.append(box, span);
          section.append(label);
        });
        section.append(followUp.content.cloneNode(true));
        panel.append(section);
      });
    }
    return key;
  }

  function refresh() {
    revision++;
    status.textContent = '';
    updateStatus.textContent = '';
    workStatus.textContent = '';
    dateStatus.textContent = '';
    const key = syncChecklist();
    if (moveChanged()) clearUndo();
    const meetingBaseline = renderDraft();
    const boxes = [...panel.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
    const checked = new Set(boxes.filter(box => box.checked).map(box => box.value));
    const followUps = [...panel.querySelectorAll('details')].map(details => {
      const read = (name: string) => details.querySelector<HTMLInputElement>(`[name="${name}"]`)!.value.trim();
      const owner = read('owner'), due = read('due'), action = read('action');
      details.querySelector('summary')!.textContent = owner || due || action ? 'Edit follow-up' : 'Add follow-up';
      return {owner, due, action};
    });
    byId('count').textContent = `${checked.size} of ${boxes.length} confirmed`;
    updateOverview(kit.openSections(key, checked, followUps));
    function renderUpdate() {
      const text = kit.statusUpdate(key, checked, followUps);
      if (text !== update.textContent) {
        update.textContent = text;
        updateStatus.textContent = '';
      }
    }
    renderUpdate();
    // Recheck the local day when reviewing a page left open overnight.
    updateReview.ontoggle = () => { if (updateReview.open) renderUpdate(); };
    updateOwners([...new Set(followUps.map(item => item.owner).filter(Boolean))]);
    const allOwners = workOwner.value === 'all';
    const owner = allOwners ? undefined : workOwner.value.slice('owner:'.length);
    const format = workFormat.value === 'markdown' ? 'markdown' : 'text';
    const mode = workDeadline.value;
    const dueFrom = mode === 'from' || mode === 'range' ? workDueFrom.value : undefined;
    const dueBy = mode === 'by' || mode === 'range' ? workDueBy.value : undefined;
    byId('work-start').hidden = dueFrom === undefined;
    byId('work-cutoff').hidden = dueBy === undefined;
    const missingDate = (dueFrom !== undefined && !kit.validDate(dueFrom)) || (dueBy !== undefined && !kit.validDate(dueBy));
    const reversed = dueFrom && dueBy && dueFrom > dueBy;
    const filtered = !allOwners || mode !== 'all' || workSince.checked;
    const missingRecap = workSince.checked && !meetingBaseline;
    byId('work-reassigned-option').hidden = !workSince.checked;
    if (!workSince.checked) workReassigned.checked = false;
    function renderWork(format: 'text' | 'markdown' | 'html') {
      if (!workOwner.value || missingDate || reversed || missingRecap) return '';
      return kit.openWork(key, checked, followUps, {
        since: workSince.checked ? meetingBaseline : undefined,
        includeReassigned: workReassigned.checked,
        owner, format, omitOwnersAndNotes: omitOwnersAndNotes.checked,
        deadline: dueFrom || dueBy ? {dueFrom, dueBy} : mode === 'undated' ? 'undated' : undefined,
      });
    }
    const openWork = renderWork(format);
    work.textContent = openWork;
    work.hidden = !openWork;
    printWork.disabled = copyWork.disabled = !openWork;
    workEmpty.hidden = Boolean(openWork);
    workEmpty.textContent = !workOwner.value ? 'The selected owner changed. Choose who to include before copying or printing.' :
      missingDate && mode === 'range' ? 'Choose both dates before copying or printing.' :
      missingDate ? 'Choose a valid deadline before copying or printing.' :
      reversed ? 'Choose an end date on or after the start date.' :
      missingRecap ? 'Start or resume a meeting recap above, or clear the recap filter before copying or printing.' :
      workReassigned.checked ? 'No new, revised, reopened or reassigned work for this selection.' :
      workSince.checked ? 'No reopened checks or new or revised open items for this selection.' :
      filtered ? 'No open work for this selection.' : 'All checks are confirmed and no open items remain.';
    byId('work-summary').textContent = filtered ? 'Review and copy open work (filtered)' :
      openWork ? 'Review and copy open work' : 'No open work';
    const events = kit.deadlines(key, checked, followUps);
    byId('date-summary').textContent = `Move or export due dates (${events.length})`;
    const dates = events.map(event => `${event.due}  ${event.summary}`).join('\n');
    if (dates !== byId('dates').textContent) resetMove();
    byId('dates').textContent = dates;
    const changes = reviewMove(events, followUps);
    byId('dates').hidden = !events.length;
    byId('dates-empty').hidden = Boolean(events.length);
    downloadDates.disabled = !events.length;
    const progress = byId('progress') as HTMLProgressElement;
    progress.max = boxes.length;
    progress.value = checked.size;
    const fields = {
      client: value('client'), agency: value('agency'),
      project: value('project') || kit.presets[key].title,
      warranty: value('warranty'), contact: value('contact'),
    };
    const ready = Boolean(fields.client && fields.agency);
    outputs.querySelectorAll('button').forEach(button => button.disabled = !ready);
    byId('hint').hidden = ready;
    preview.value = ready ? kit.message(fields) : '';
    byId('markdown').textContent = ready ? kit.bundle(key, fields, checked, followUps) : '';
    return {events, changes, key, fields, checked, followUps, ready, renderWork};
  }
  form.addEventListener('submit', event => event.preventDefault());
  const editor = byId('editor');
  const preset = form.elements.namedItem('preset') as HTMLSelectElement;
  function confirmClear(reset: boolean) {
    const losses = [];
    const checks = panel.querySelectorAll('input:checked').length;
    const followUps = [...panel.querySelectorAll('details')].filter(section =>
      [...section.querySelectorAll('input')].some(input => input.value || !input.validity.valid)
    ).length;
    if (checks) losses.push(`${checks} confirmed check${checks === 1 ? '' : 's'}`);
    if (followUps) losses.push(`${followUps} follow-up${followUps === 1 ? '' : 's'}`);
    if (byId('meeting-start').hidden) losses.push('Meeting recap');
    if (reset) {
      if (kit.draftFields.some(name => value(name))) losses.push('Project details');
      if (!byId('agenda-key').hidden) losses.push('Meeting agenda');
    }
    if (!losses.length) return true;
    const question = reset ? 'Reset all?' : `Switch to ${kit.presets[kit.preset(preset.value)].title}?`;
    return window.confirm([question, 'You’ll lose these items.', ...losses.map(item => '• ' + item),
      '', 'Cancel to keep your work.'].join('\n'));
  }
  // A select can fire both events. Keep cancelled and duplicate events out of draft review.
  for (const event of ['input','change']) {
    preset.addEventListener(event, e => {
      if (preset.value === activePreset || !confirmClear(false)) {
        preset.value = activePreset;
        e.stopPropagation();
      }
    });
  }
  editor.addEventListener('input', refresh);
  editor.addEventListener('change', refresh);
  byId('clear').onclick = () => {
    if (!confirmClear(true)) return;
    form.reset();
    omitOwnersAndNotes.checked = false;
    activePreset = '';
    refresh();
    (form.elements.namedItem('client') as HTMLInputElement).focus();
  };
  const agendaPreview = byId('agenda-preview');
  function bindCopy(button: HTMLElement, target: HTMLElement, success: string, feedback = status) {
    button.onclick = async () => {
      if (target !== agendaPreview) refresh();
      feedback.textContent = '';
      const text = target === preview ? preview.value : target.textContent;
      if (!text) return;
      const atClick = revision;
      const current = () => revision === atClick && (target === preview || target.textContent === text);
      try {
        await navigator.clipboard.writeText(text);
        if (current()) feedback.textContent = success;
      } catch {
        if (!current()) return;
        if (target === preview) {
          preview.focus();
          preview.select();
        } else {
          target.closest('details')!.open = true;
          const range = document.createRange();
          range.selectNodeContents(target);
          window.getSelection()?.removeAllRanges();
          window.getSelection()?.addRange(range);
        }
        feedback.textContent = 'Clipboard unavailable. Press Ctrl+C or ⌘C to copy the selection.';
      }
    };
  }
  setupAgenda(kit, download);
  bindCopy(byId('copy-agenda'), agendaPreview, 'Agenda copied.', byId('agenda-status'));
  bindCopy(byId('copy-update'), update, 'Status update copied.', updateStatus);
  bindCopy(byId('copy-changes'), byId('meeting-report'), 'Changes copied.', byId('meeting-status'));
  bindCopy(copyWork, work, 'Open work copied.', workStatus);
  bindCopy(document.querySelector('[data-copy="bundle"]')!, byId('markdown'), 'Markdown copied.');
  bindCopy(document.querySelector('[data-copy="message"]')!, preview, 'Message copied.');
  function download(text: string, type: string, name: string) {
    const url = URL.createObjectURL(new Blob([text], {type:`${type};charset=utf-8`}));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  printWork.onclick = () => {
    const sheet = refresh().renderWork('html');
    if (!sheet) return;
    download(sheet, 'text/html', 'open-work.html');
    workStatus.textContent = 'Open the downloaded HTML file to review and print your list.';
  };
  downloadDates.onclick = () => {
    const {events} = refresh();
    if (!events.length) return;
    handoffId ||= kit.calendarId();
    download(kit.calendar(events, handoffId), 'text/calendar', 'handoff-dates.ics');
    dateStatus.textContent = 'Calendar download requested. Import the file in your calendar app.';
  };
  byId('handout').onclick = () => {
    const {key, fields, checked, followUps, ready} = refresh();
    if (!ready) return;
    if (panel.querySelector('input[type=date]:invalid') ||
        followUps.some(({due}) => due && !kit.validDate(due))) {
      status.textContent = 'Complete or clear invalid due dates before exporting the handout.';
      return;
    }
    download(kit.handout(key, fields, checked, followUps), 'text/html', 'project-handoff.html');
    status.textContent = 'Handout download requested. Open the HTML file to review and print.';
  };
  byId('download').onclick = () => {
    refresh();
    const text = byId('markdown').textContent;
    if (!text) return;
    download(text, 'text/markdown', 'project-handoff.md');
    status.textContent = 'Markdown download requested.';
  };
  const renderDraft = setupDraft(kit, () => syncChecklist(true), refresh, download);
  byId('note').textContent = kit.disclaimer;
  // Only seed a new page, before the first draft snapshot. Changing the hash
  // while editing must never replace the current checklist.
  if (location.hash === '#example') {
    syncChecklist();
    const details = {client:'Example Bakery', agency:'Example Studio', project:'Sample website redesign'};
    for (const [name,text] of Object.entries(details)) {
      (form.elements.namedItem(name) as HTMLInputElement).value = text;
    }
    for (const box of panel.querySelectorAll<HTMLInputElement>('input[type=checkbox]')) box.checked = true;
    const transfer = panel.querySelector('details')!;
    transfer.querySelector<HTMLInputElement>('[name=owner]')!.value = 'Design team';
    transfer.querySelector<HTMLInputElement>('[name=due]')!.value = kit.reportDate();
    transfer.querySelector<HTMLInputElement>('[name=action]')!.value = 'Send the final logo files';
    transfer.open = overview.open = updateReview.open = true;
    exampleLink.hidden = true;
    exampleHint.hidden = false;
  }
  refresh();
}

export function buildUi() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'">
<title>Offboardfirst — Project handoff</title>
<style>${style}</style>
</head>
<body>
<header><div class="wrap top"><strong><i aria-hidden="true">↗</i> offboardfirst</strong><span class="local">Offline · No autosave</span></div></header>
<main class="wrap">
<div class="intro"><p class="eyebrow">PROJECT CLOSEOUT</p>
<h1>Hand over the project.</h1>
<p>Confirm the transfer with your client, then export a handoff they can keep.</p>
<p id="example-link"><a href="#example" target="_blank" rel="noopener noreferrer">Try an example handoff</a> (opens in a new tab)</p>
<p id="example-hint" hidden><b>Example handoff</b> · The team confirmed all 12 checks and still owes the client a logo. Clear the first <b>Open items</b> field to see the last section close.</p></div>
<div id="editor" class="layout">
<div class="sidebar">
<form id="details" autocomplete="off">
<div class="row"><h2>Project details</h2><button id="clear" type="button">Reset all</button></div>
<label>Project type<select name="preset"><option value="website">Website</option><option value="webapp">Web app</option><option value="retainer">Retainer</option></select></label>
<small>Changing type clears all checks and follow-ups.</small>
<label>Client<input name="client" placeholder="Acme Bakery" required></label>
<label>Agency<input name="agency" placeholder="Northwind Studio" required></label>
<label>Project name<input name="project" placeholder="Website redesign"></label>
<label>Support or warranty<input name="warranty" placeholder="e.g. 30 days of bug fixes"></label>
<label>Support contact<input name="contact" placeholder="e.g. Support desk"></label>
<small>Keep passwords and access codes out of this summary.</small>
</form>
<details id="draft">
<summary>Save or open a draft<span id="draft-unsaved" hidden> · Unsaved changes</span></summary>
<small>Drafts include all project details and follow-ups in plain text, even when filtered. Keep the file private.</small>
<div class="actions">
<button id="draft-save">Save draft</button>
<button id="draft-open">Open draft…</button>
<input hidden type="file" id="draft-file" accept=".json,application/json">
</div>
<div id="draft-status" role="status"></div>
<details id="draft-edits" hidden>
<summary>Review unsaved changes</summary>
<small>Changes since you last saved or opened a draft, or since you started. Names and note text stay out of this list.</small>
<pre id="draft-edit-list"></pre>
</details>
<details id="draft-undo" hidden>
<summary>Undo last draft selection</summary>
<small>Restore these entries together. Editing any of them clears this option. Other changes stay in place.</small>
<pre id="draft-undo-preview"></pre>
<button id="draft-restore">Restore previous entries</button>
</details>
<div id="draft-review" hidden>
<p id="draft-summary"></p>
<div id="draft-recap" hidden>
<small id="draft-recap-hint"></small>
<div class="actions"><button id="draft-track" aria-describedby="draft-recap-hint" disabled>Track changes since this draft</button></div>
</div>
<small id="draft-match" hidden></small>
<div id="draft-options" hidden>
<details id="draft-additions" hidden>
<summary id="draft-additions-title">Add confirmations</summary>
<small>Check that this is the same project. Select the tasks you can confirm. Your existing checks stay confirmed.</small>
<div id="draft-choices"></div>
</details>
<details id="draft-follow-ups" hidden>
<summary id="draft-follow-ups-title">Fill blank follow-ups (private)</summary>
<small>Check that this is the same project. Select values to fill empty fields. Adding open items can reopen a section. Owners and notes appear in the full handoff.</small>
<div id="draft-fields"></div>
</details>
<details id="draft-conflicts" hidden>
<summary id="draft-conflicts-title">Compare filled follow-ups (private)</summary>
<small>Select only the entries you want to overwrite. Closing this comparison clears replacement choices. Editing the checklist ends the review.</small>
<div id="draft-pairs"></div>
</details>
<button id="draft-add" disabled>Add selection</button>
</div>
<p id="draft-full">Full replacement</p>
<p id="draft-impact" aria-live="polite"></p>
<details id="draft-changes">
<summary>Review all changes</summary>
<div id="draft-list"></div>
</details>
<small>Replacing clears current details, checks, follow-ups and the meeting recap. Save your work first if you need a copy.</small>
<div class="actions"><button id="draft-replace" disabled>Replace current work</button>
<button id="draft-cancel">Cancel</button></div>
</div>
</details>
</div>
<article><div class="row"><h2>Transfer checklist</h2><span id="count"></span></div>
<progress id="progress" aria-label="Checklist progress" value="0" max="12"></progress>
<details id="overview">
<summary id="overview-summary">Review open sections</summary>
<small id="overview-hint"></small>
<div id="section-links"></div>
</details>
<template id="follow-up">
<details>
<summary>Add follow-up</summary>
<small>Included in the full handoff and, by default, the open work list. Leave out passwords and access codes.</small>
<div class="follow-up">
<label>Owner<input name="owner" autocomplete="off" placeholder="e.g. Project lead"></label>
<label>Due date<input name="due" type="date" max="9999-12-31" autocomplete="off"></label>
<label>Open items<input name="action" autocomplete="off" placeholder="What still needs to happen?"></label>
</div>
</details>
</template>
<div id="groups"></div>
<details id="update-review">
<summary>Share status without names or notes</summary>
<small>Includes the whole project, even when you filter open work by owner. Review section titles and due dates before sharing.</small>
<pre id="update"></pre>
<button id="copy-update">Copy status update</button>
<div role="status" id="update-status"></div>
</details>
<details id="meeting">
<summary id="meeting-summary">Track changes during a meeting</summary>
<small id="meeting-hint">Start before editing or use Open draft… to track changes since an earlier draft.</small>
<small>The recap covers all sections. It includes task wording and dates but leaves out names and notes.</small>
<small>Copy before stopping, changing type, replacing your work, resetting or closing the page. These clear the recap.</small>
<div id="meeting-options" hidden>
<label>Recap to copy<select id="meeting-view" autocomplete="off">
<option value="all">All changes</option>
<option value="calendar">Calendar changes only</option>
</select></label>
<small>Use the calendar list to update previously imported events by hand. This page cannot check or change your calendar.</small>
</div>
<pre id="meeting-report" hidden></pre>
<div class="actions">
<button id="meeting-start">Start tracking</button>
<button id="copy-changes" hidden>Copy changes</button>
<button id="meeting-stop" hidden>Stop and clear recap</button>
</div>
<div role="status" id="meeting-status"></div>
</details>
<details id="work-review">
<summary id="work-summary">Review and copy open work</summary>
<label>Include sections by owner<select id="work-owner" autocomplete="off">
<option value="" disabled hidden>Choose who to include</option>
<option value="all" selected>All sections</option>
<option value="owner:">Unassigned sections</option>
<optgroup id="named-owners" label="Section owners"></optgroup>
</select></label>
<label>Filter by deadline<select id="work-deadline" autocomplete="off">
<option value="all">All dates, including undated</option>
<option value="by">Due on or before…</option>
<option value="from">Due on or after…</option>
<option value="range">Due between two dates…</option>
<option value="undated">No due date</option>
</select></label>
<div id="work-start" hidden><label>Due from (inclusive)
<input id="work-due-from" type="date" max="9999-12-31" autocomplete="off"></label></div>
<div id="work-cutoff" hidden><label>Due by (inclusive)
<input id="work-due-by" type="date" max="9999-12-31" autocomplete="off"></label></div>
<label class="omit"><input type="checkbox" id="work-since" autocomplete="off" aria-describedby="work-since-hint">Limit open work to changes since the recap began</label>
<small id="work-since-hint">Start tracking above or use an earlier draft. Includes reopened checks and new or revised open items. Date changes alone don’t count.</small>
<div id="work-reassigned-option" hidden>
<label class="omit"><input type="checkbox" id="work-reassigned" autocomplete="off" aria-describedby="work-reassigned-hint">Also include all open work where the owner changed</label>
<small id="work-reassigned-hint">Adding, switching or clearing an owner includes unchanged tasks and notes in that section. Review notes before sharing.</small>
</div>
<label>Copy format<select id="work-format" autocomplete="off">
<option value="text">Plain text</option>
<option value="markdown">Markdown task list</option>
</select></label>
<label class="omit"><input type="checkbox" id="work-omit" autocomplete="off" aria-describedby="work-hint">Omit owners and notes from open work</label>
<small id="work-hint">When checked, the list keeps due dates and replaces notes with a reminder to review open items privately. The full handoff and saved drafts still include owners and notes.</small>
<pre id="work"></pre>
<p id="work-empty" role="status" hidden></p>
<div class="actions">
<button data-copy="work" disabled>Copy open work</button>
<button id="print-work" disabled>Download printable list</button>
</div>
<small>The printable list includes only the work shown above. Review owners and notes before sharing.</small>
<div role="status" id="work-status"></div>
</details>
<details id="date-review">
<summary id="date-summary">Move or export due dates</summary>
<small>One all-day event per dated section with open work. The file leaves out names and notes. Imported events won't update automatically.</small>
<p id="dates-empty">Add a due date under a follow-up with open work.</p>
<pre id="dates" hidden></pre>
<details id="move-dates" hidden>
<summary>Move open due dates together</summary>
<small>Uncheck any deadlines that must stay fixed. Moves count calendar days by default.</small>
<fieldset><legend>Deadlines to move across all owners</legend><div id="move-choices"></div></fieldset>
<label><input id="move-weekdays" type="checkbox" autocomplete="off"> Count weekdays only (Monday–Friday)</label>
<div id="days-off-options" hidden>
<label>Days off for this move (optional)
<textarea id="move-days-off" rows="2" autocomplete="off" spellcheck="false" aria-describedby="days-off-hint" placeholder="2028-03-14, 2028-03-15"></textarea></label>
<small id="days-off-hint">Separate YYYY-MM-DD dates with commas or new lines. Both the original and new schedules skip these dates and weekends. This list clears after you apply or cancel.</small>
</div>
<label>Move the earliest selected deadline <span id="move-from"></span> to
<input id="first-due" type="date" min="0001-01-01" max="9999-12-31" autocomplete="off"></label>
<pre id="move-preview" aria-live="polite"></pre>
<p id="move-warning" role="status"></p>
<div class="actions"><button id="apply-move" disabled>Apply new dates</button><button id="cancel-move">Cancel</button></div>
</details>
<details id="undo-review" hidden>
<summary>Undo last deadline move</summary>
<small>Restore only the dates below, even if a section has since closed. Editing one of these dates clears this option.</small>
<pre id="undo-preview"></pre>
<button id="undo-move">Restore previous dates</button>
</details>
<button id="download-dates" disabled>Download calendar (.ics)</button>
<small>The calendar includes all open deadlines. Apply any changes before downloading.</small>
<div role="status" id="date-status"></div>
</details>
</article>
</div>
<section id="outputs">
<h2>Client handoff</h2>
<p id="hint">Add your client and agency names to prepare the handoff.</p>
<textarea id="preview" aria-label="Client message" readonly autocomplete="off" placeholder="Your client message will appear here."></textarea>
<div class="actions"><button id="download" disabled>Download Markdown ↓</button>
<button id="handout" disabled>Download printable handout</button>
<button data-copy="bundle" disabled>Copy Markdown</button><button data-copy="message" disabled>Copy message</button></div>
<small>The HTML handout includes names, contact details and all follow-ups, even when filtered. Review it before sharing.</small>
<div role="status" id="status"></div>
<details id="source"><summary>Review Markdown</summary><pre id="markdown"></pre></details>
</section>
<details id="agenda">
<summary>Plan a meeting across saved drafts</summary>
<small>Choose one JSON draft per project. Use Add drafts to include files from another folder. Your current checklist stays unchanged.</small>
<div class="actions">
<label>Meeting date <input id="agenda-date" type="date" max="9999-12-31" autocomplete="off" required></label>
<label>Include in agenda exports
<select id="agenda-focus" autocomplete="off">
<option value="all">All open sections</option>
<option value="due">Due by meeting date</option>
<option value="range">Due from meeting date through…</option>
<option value="gaps">Missing owner or date</option>
<option value="items-only">All checks confirmed, items still open</option>
<option value="last-section">Drafts with one open section</option>
<option value="shared">Dates shared across drafts</option>
<option value="overlaps">Same owner and date across drafts</option>
</select></label>
<label>Section across drafts
<select id="agenda-section" autocomplete="off"><option value="">All sections</option></select></label>
<label id="agenda-range" hidden>Through (inclusive)
<input id="agenda-through" type="date" max="9999-12-31" autocomplete="off"></label>
<button id="agenda-open">Choose drafts…</button>
<input hidden type="file" id="agenda-files" accept=".json,application/json" multiple>
<button id="agenda-add" hidden>Add drafts…</button>
<input hidden type="file" id="agenda-more" accept=".json,application/json" multiple>
<button id="agenda-clear">Clear agenda</button>
</div>
<div id="agenda-overlaps" hidden><small>Each overlap number groups sections with the same owner and due date in two or more included drafts. Names are case-sensitive. The agenda shows which sections share an owner without naming them.</small></div>
<p id="agenda-warning" role="status"></p>
<details id="agenda-key" hidden>
<summary>Show filenames (private)<span id="agenda-count"></span></summary>
<small>Uncheck a draft to leave it out of all agenda exports. Draft numbers stay the same.</small>
<small>Use Refresh to load a revised file in place. Both files need matching client and project names, agency and project type. Check the file version yourself.</small>
<input hidden type="file" id="agenda-revision" accept=".json,application/json">
<ul id="agenda-names"></ul>
<details id="agenda-refresh-review" hidden>
<summary id="agenda-refresh-summary"></summary>
<small>Includes work hidden by filters. Shows when open items were added or cleared. Edits to the note itself are skipped.</small>
<pre id="agenda-refresh-changes"></pre>
</details>
<button id="agenda-undo" hidden></button>
</details>
<details id="agenda-owners" hidden>
<summary>Filter by owner (private)<span id="agenda-owner-status"></span></summary>
<label>Owner across drafts
<select id="agenda-owner" autocomplete="off"></select></label>
<small>Only work in this selection counts toward shared dates. Close this list before sharing your screen. Names stay out of all exports.</small>
<div id="agenda-workload" hidden tabindex="0" role="region" aria-label="Workload by owner">
<table>
<caption>Open sections by owner in this view · relative to the meeting date</caption>
<thead><tr><th scope="col">Owner</th><th scope="col">Drafts</th><th scope="col">Sections</th>
<th scope="col">Overdue</th><th scope="col">Due today</th><th scope="col">Upcoming</th><th scope="col">Undated</th></tr></thead>
<tbody></tbody>
</table>
</div>
</details>
<pre id="agenda-preview" hidden></pre>
<details id="agenda-comparison" hidden>
<summary>Changes since last calendar download (private)<span id="agenda-change-count"></span></summary>
<small>Filters and unchecked drafts can hide events even when work is still open. Restore the last download’s filters to compare the same selection using the latest drafts. Review changes manually in your calendar. Each download request starts a new comparison, even if you cancel it.</small>
<pre id="agenda-changes"></pre>
</details>
<small>Agenda exports omit filenames, names, notes and task wording. The CSV has one row per section shown above. The calendar includes only dated sections. Importing it again may create duplicates.</small>
<div class="actions"><button id="copy-agenda" disabled>Copy agenda</button>
<button id="agenda-csv" disabled>Download agenda CSV</button>
<button id="agenda-calendar" disabled>Download agenda calendar (.ics)</button>
<button id="agenda-restore" hidden>Restore last calendar filters</button></div>
<div role="status" id="agenda-status"></div>
</details>
<footer id="note"></footer>
</main>
<script>(${mount.toString()})((${createKit.toString()})(), ${bindDraft.toString()}, ${bindAgenda.toString()});</script>
</body></html>\n`;
}

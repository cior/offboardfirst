import type {createKit, Draft} from './core.js';

// Embedded in the offline page alongside mount. Only explicit downloads persist a draft.
export function bindDraft(kit: ReturnType<typeof createKit>, rebuild: () => void, refresh: () => void,
                          download: (text: string, type: string, name: string) => void) {
  const byId = (id: string) => document.getElementById(id)!;
  const form = byId('details') as HTMLFormElement;
  const panel = byId('groups');
  const picker = byId('draft-file') as HTMLInputElement;
  const status = byId('draft-status');
  const review = byId('draft-review');
  const impact = byId('draft-impact');
  const changes = byId('draft-changes') as HTMLDetailsElement;
  const list = byId('draft-list');
  const replace = byId('draft-replace') as HTMLButtonElement;
  const additions = byId('draft-additions') as HTMLDetailsElement;
  const match = byId('draft-match');
  const choices = byId('draft-choices');
  const add = byId('draft-add') as HTMLButtonElement;
  const {draftLimit:limit, draftFields:fields} = kit;
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
  const followUp = (section: Element, name: string) => section.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const boxes = (section: Element) => [...section.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];

  function snapshot(): Draft {
    const preset = kit.preset(field('preset').value);
    return {
      format: 'offboardfirst-v1', preset,
      details: Object.fromEntries(fields.map(name => [name,field(name).value])),
      sections: kit.sections(preset).map(({title,items}, i) => {
        const section = panel.children[i]!;
        const checks = boxes(section);
        return {
          title, items: items.map((text,j) => ({text, checked: checks[j]!.checked})),
          owner: followUp(section,'owner').value,
          due: followUp(section,'due').value,
          action: followUp(section,'action').value,
        };
      }),
    };
  }
  function validSnapshot() {
    if (panel.querySelector('input[type=date]:invalid')) return;
    const draft = snapshot();
    if (!draft.sections.some(({due}) => due && !kit.validDate(due))) return draft;
  }

  // Compare the editable handoff only. Filters, draft previews and meeting tools are separate.
  const unsaved = byId('draft-unsaved');
  let savedText: string | undefined;
  function warnBeforeLeaving(event: BeforeUnloadEvent) {
    event.preventDefault();
    event.returnValue = true;
  }
  function showUnsaved(changed: boolean) {
    if (changed === !unsaved.hidden) return;
    unsaved.hidden = !changed;
    if (changed) window.addEventListener('beforeunload',warnBeforeLeaving);
    else window.removeEventListener('beforeunload',warnBeforeLeaving);
  }
  form.addEventListener('reset', () => { savedText = undefined; });

  // Hold one starting point in memory. Edits that are undone disappear from the recap.
  const start = byId('meeting-start') as HTMLButtonElement;
  const stop = byId('meeting-stop') as HTMLButtonElement;
  const copy = byId('copy-changes') as HTMLButtonElement;
  const report = byId('meeting-report');
  const feedback = byId('meeting-status');
  const recap = byId('draft-recap');
  const track = byId('draft-track') as HTMLButtonElement;
  let baseline: {draft: Draft; fromFile: boolean} | undefined;
  function updateTrackingOption() {
    if (recap.hidden) return;
    const blocked = baseline ? 'Copy and stop the current recap before starting another.' :
      choices.querySelector(':checked') ? 'Clear the selected checks to start a recap.' : '';
    track.disabled = Boolean(blocked);
    byId('draft-recap-hint').textContent = blocked ||
      'If this is an earlier draft of the same project, use it as the starting point for a recap. Your current work stays in place.';
  }
  function stopMeeting() {
    baseline = undefined;
    byId('meeting-summary').textContent = 'Track changes during a meeting';
    byId('meeting-hint').hidden = false;
    updateTrackingOption();
    start.hidden = false;
    stop.hidden = copy.hidden = report.hidden = true;
    report.textContent = feedback.textContent = '';
  }
  function renderDraft() {
    const current = validSnapshot();
    const text = current && JSON.stringify(current,null,2);
    // First render after startup, reset or replacement uses the rebuilt form's field order.
    savedText ??= text;
    showUnsaved(!current || savedText !== text);
    feedback.textContent = '';
    if (!baseline) return;
    if (baseline.draft.preset !== field('preset').value) return stopMeeting();
    if (!current || (baseline.fromFile && !kit.sameProject(current,baseline.draft))) {
      report.textContent = '';
      report.hidden = copy.disabled = true;
      feedback.textContent = current ? 'Restore the matching client, project and agency to resume this recap.' :
        'Complete or clear invalid due dates to see changes.';
      return;
    }
    report.textContent = kit.changeReport(baseline.draft,current);
    report.hidden = copy.disabled = false;
  }
  function beginTracking(draft: Draft, fromFile: boolean) {
    baseline = {draft,fromFile};
    byId('meeting-summary').textContent = fromFile ? 'Changes since the selected draft' : 'Tracking meeting changes';
    byId('meeting-hint').hidden = true;
    updateTrackingOption();
    start.hidden = true;
    stop.hidden = copy.hidden = false;
    refresh();
    (copy.disabled ? stop : copy).focus();
  }
  start.onclick = () => {
    const current = validSnapshot();
    if (current) beginTracking(current,false);
    else feedback.textContent = 'Complete or clear invalid due dates before tracking changes.';
  };
  track.onclick = () => {
    if (!pending || baseline || !kit.sameProject(snapshot(),pending)) return;
    const earlier = pending;
    clearReview('Started a recap. Current work is unchanged.');
    (byId('meeting') as HTMLDetailsElement).open = true;
    beginTracking(earlier,true);
  };
  stop.onclick = () => {
    stopMeeting();
    start.focus();
  };
  form.addEventListener('reset', stopMeeting);

  function offerAlternatives(current: Draft, draft: Draft, count: number) {
    if (!kit.sameProject(current,draft)) {
      match.hidden = false;
      match.textContent = 'To track changes or add checks, both drafts need the same project type, client and project name. Names and agency must match, including case.';
      return;
    }
    recap.hidden = false;
    updateTrackingOption();
    if (!count) return;
    additions.hidden = false;
    byId('draft-additions-title').textContent = `Add confirmations only (${count} available)`;
    draft.sections.forEach(({title,items},i) => {
      const group = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = title;
      group.append(legend);
      items.forEach(({text,checked},j) => {
        if (!checked || current.sections[i]!.items[j]!.checked) return;
        const label = document.createElement('label');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.autocomplete = 'off';
        box.value = `${i}-${j}`;
        label.append(box,text);
        group.append(label);
      });
      if (group.childElementCount > 1) choices.append(group);
    });
  }

  function compareDraft(draft: Draft) {
    const current = snapshot();
    current.sections.forEach((section,i) => {
      if (!followUp(panel.children[i]!,'due').validity.valid) section.due = 'Invalid date';
    });
    const {groups,confirmed,reopened,cleared} = kit.draftChanges(current,draft,'preview');
    offerAlternatives(current,draft,confirmed);
    const warnings = [];
    if (current.preset !== draft.preset) {
      warnings.push(`${kit.presets[current.preset].title} → ${kit.presets[draft.preset].title}. ` +
        'This replaces the entire checklist. Checks are not compared across types.');
    }
    for (const {title,rows} of groups) {
      const heading = document.createElement('p');
      heading.textContent = title;
      const items = document.createElement('ul');
      for (const row of rows) {
        const item = document.createElement('li');
        item.textContent = row;
        items.append(item);
      }
      list.append(heading,items);
    }
    if (reopened) warnings.push(`${reopened} check${reopened === 1 ? '' : 's'} would reopen.`);
    if (cleared) warnings.push(`${cleared} field${cleared === 1 ? '' : 's'} would be cleared.`);
    changes.hidden = !list.childElementCount;
    impact.textContent = warnings.join(' ') || (changes.hidden ? 'This draft matches your current work.' : '');
  }

  let pending: Draft | undefined;
  let generation = 0;
  function clearReview(message = '') {
    generation++;
    pending = undefined;
    review.hidden = true;
    recap.hidden = track.disabled = true;
    replace.disabled = true;
    additions.open = false;
    additions.hidden = match.hidden = add.disabled = true;
    choices.replaceChildren();
    add.textContent = 'Add selected checks';
    byId('draft-summary').textContent = '';
    impact.textContent = '';
    changes.open = false;
    list.replaceChildren();
    status.textContent = message;
  }
  // Selecting proposed checks is local to the review until the user applies them.
  for (const event of ['input','change']) {
    choices.addEventListener(event, e => e.stopPropagation());
    byId('editor').addEventListener(event, e => { if (e.target !== picker) clearReview(); });
  }
  form.addEventListener('reset', () => clearReview());
  byId('draft-save').onclick = () => {
    clearReview();
    const draft = validSnapshot();
    if (!draft) {
      status.textContent = 'Complete or clear invalid due dates before saving.';
      return;
    }
    const text = JSON.stringify(draft,null,2);
    if (new Blob([text]).size > limit) {
      status.textContent = 'Draft exceeds 1 MiB. Shorten the entries before saving.';
      return;
    }
    download(text,'application/json','offboardfirst-draft.json');
    savedText = text;
    showUnsaved(false);
    status.textContent = 'Draft download requested. Check that the file downloaded and keep it private.';
  };
  byId('draft-open').onclick = () => {
    clearReview();
    picker.click();
  };
  picker.onchange = () => {
    const file = picker.files?.[0];
    picker.value = '';
    clearReview();
    if (!file) return;
    if (file.size > limit) {
      status.textContent = 'Choose a draft of 1 MiB or less. Current work is unchanged.';
      return;
    }
    const ticket = generation;
    const reader = new FileReader();
    const failed = () => {
      if (ticket === generation) clearReview('Could not read a matching Offboardfirst draft. Current work is unchanged.');
    };
    reader.onerror = failed;
    reader.onload = () => {
      if (ticket !== generation) return;
      try {
        const draft = kit.parseDraft(String(reader.result));
        const items = draft.sections.flatMap(section => section.items);
        const count = items.filter(item => item.checked).length;
        const {client, project} = draft.details;
        byId('draft-summary').textContent = [
          client?.trim() || 'Unnamed client', project?.trim() || 'Untitled project',
          kit.presets[draft.preset].title, `${count} of ${items.length} confirmed`,
        ].join(' · ');
        compareDraft(draft);
        pending = draft;
        review.hidden = false;
        replace.disabled = false;
        status.textContent = 'Review the draft before applying changes.';
      } catch {
        failed();
      }
    };
    status.textContent = 'Reading draft…';
    reader.readAsText(file);
  };
  byId('draft-cancel').onclick = () => {
    clearReview('Cancelled. Current work is unchanged.');
    byId('draft-open').focus();
  };
  choices.onchange = () => {
    const count = choices.querySelectorAll(':checked').length;
    add.disabled = !count;
    add.textContent = count ? `Add ${count} selected check${count === 1 ? '' : 's'}` : 'Add selected checks';
    replace.disabled = count > 0;
    updateTrackingOption();
    status.textContent = count ? 'Clear the selection to enable full replacement.' : 'Review the draft before applying changes.';
  };
  add.onclick = () => {
    if (!pending || !kit.sameProject(snapshot(),pending)) return;
    const selected = new Set(boxes(choices).filter(box => box.checked).map(box => box.value));
    if (!selected.size) return;
    for (const box of boxes(panel)) {
      if (selected.has(box.value)) box.checked = true;
    }
    clearReview();
    refresh();
    status.textContent = `Added ${selected.size} check${selected.size === 1 ? '' : 's'}. Save a draft to keep your changes.`;
    byId('draft-open').focus();
  };
  replace.onclick = () => {
    if (!pending) return;
    const draft = pending;
    clearReview();
    stopMeeting();
    field('preset').value = draft.preset;
    for (const name of fields) field(name).value = draft.details[name]!;
    rebuild();
    draft.sections.forEach((saved,i) => {
      const section = panel.children[i]!;
      boxes(section).forEach((box,j) => box.checked = saved.items[j]!.checked);
      for (const name of ['owner','due','action'] as const) followUp(section,name).value = saved[name];
    });
    savedText = undefined;
    refresh();
    status.textContent = 'Draft opened. Review the checklist and follow-ups.';
    byId('draft-open').focus();
  };
  return renderDraft;
}

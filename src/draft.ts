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
  const options = byId('draft-options');
  const followUps = byId('draft-follow-ups') as HTMLDetailsElement;
  const fieldChoices = byId('draft-fields');
  const followLabels = {owner:'Owner', due:'Due date', action:'Open items'};
  type FollowField = keyof typeof followLabels;
  const conflicts = byId('draft-conflicts') as HTMLDetailsElement;
  const pairs = byId('draft-pairs');
  const differences: {index: number; name: FollowField; local: string; incoming: string}[] = [];
  const proposed: {box: HTMLInputElement; index: number; name: FollowField}[] = [];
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
  function reviewSnapshot() {
    const draft = snapshot();
    draft.sections.forEach((section,i) => {
      if (!followUp(panel.children[i]!,'due').validity.valid || (section.due && !kit.validDate(section.due))) {
        section.due = 'Invalid date';
      }
    });
    return draft;
  }

  // Compare the editable handoff only. Filters, draft previews and meeting tools are separate.
  const unsaved = byId('draft-unsaved');
  const editReview = byId('draft-edits') as HTMLDetailsElement;
  const editList = byId('draft-edit-list');
  let saved: Draft | undefined;
  function warnBeforeLeaving(event: BeforeUnloadEvent) {
    event.preventDefault();
    event.returnValue = true;
  }
  function showUnsaved(current: Draft) {
    saved ??= current;
    const {groups} = kit.draftChanges(saved,current,'unsaved');
    const changed = groups.length > 0;
    editList.textContent = groups.map(({title,rows}) => [title,...rows.map(row => '- ' + row)].join('\n')).join('\n\n');
    editReview.hidden = !changed;
    if (!changed) editReview.open = false;
    if (changed === !unsaved.hidden) return;
    unsaved.hidden = !changed;
    if (changed) window.addEventListener('beforeunload',warnBeforeLeaving);
    else window.removeEventListener('beforeunload',warnBeforeLeaving);
  }
  form.addEventListener('reset', () => { saved = undefined; });

  // Hold one starting point in memory. Edits that are undone disappear from the recap.
  const start = byId('meeting-start') as HTMLButtonElement;
  const stop = byId('meeting-stop') as HTMLButtonElement;
  const copy = byId('copy-changes') as HTMLButtonElement;
  const report = byId('meeting-report');
  const meetingView = byId('meeting-view') as HTMLSelectElement;
  const viewOptions = byId('meeting-options');
  const feedback = byId('meeting-status');
  const recap = byId('draft-recap');
  const track = byId('draft-track') as HTMLButtonElement;
  let baseline: {draft: Draft; fromFile: boolean} | undefined;
  function updateTrackingOption() {
    if (recap.hidden) return;
    const blocked = baseline ? 'Copy and stop the current recap before starting another.' :
      options.querySelector(':checked') ? 'Clear the selection to start a recap.' : '';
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
    stop.hidden = copy.hidden = report.hidden = viewOptions.hidden = true;
    meetingView.value = 'all';
    report.textContent = feedback.textContent = '';
  }
  // Only expose the starting draft to the work filter while the recap is valid.
  function renderDraft(): Draft | undefined {
    const current = validSnapshot();
    if (selectionChanged()) clearSelectionUndo();
    if (lastSelection) {
      const {groups} = kit.draftChanges(current ?? snapshot(),restoredDraft(lastSelection),'preview');
      undoPreview.textContent = groups.map(({title,rows}) => [title,...rows].join('\n')).join('\n\n');
    }
    showUnsaved(current ?? reviewSnapshot());
    feedback.textContent = '';
    if (!baseline) return;
    if (baseline.draft.preset !== field('preset').value) {
      stopMeeting();
      return;
    }
    if (!current || (baseline.fromFile && !kit.sameProject(current,baseline.draft))) {
      report.textContent = '';
      report.hidden = copy.disabled = true;
      feedback.textContent = current ? 'Restore the matching client, project and agency to resume this recap.' :
        'Complete or clear invalid due dates to see changes.';
      return;
    }
    report.textContent = meetingView.value === 'calendar'
      ? kit.calendarChanges(baseline.draft,current)
      : kit.changeReport(baseline.draft,current);
    report.hidden = copy.disabled = false;
    return baseline.draft;
  }
  function beginTracking(draft: Draft, fromFile: boolean) {
    baseline = {draft,fromFile};
    byId('meeting-summary').textContent = fromFile ? 'Changes since the selected draft' : 'Tracking meeting changes';
    byId('meeting-hint').hidden = true;
    updateTrackingOption();
    start.hidden = true;
    stop.hidden = copy.hidden = viewOptions.hidden = false;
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
    refresh();
    start.focus();
  };
  form.addEventListener('reset', stopMeeting);

  function choiceGroup(title: string) {
    const group = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = title;
    group.append(legend);
    return group;
  }
  function offer(group: HTMLElement, value: string, text: string) {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.autocomplete = 'off';
    box.value = value;
    label.append(box,text);
    group.append(label);
    return box;
  }
  // Keep the paired values out of the page until the reviewer opens the private comparison.
  conflicts.addEventListener('toggle', () => {
    pairs.replaceChildren();
    if (!pending) return;
    // Never apply a replacement hidden by closing the private comparison.
    updateSelection();
    if (!conflicts.open) return;
    for (const {index,name,local,incoming} of differences) {
      const row = document.createElement('section');
      const heading = document.createElement('h3');
      heading.textContent = `${pending.sections[index]!.title} · ${followLabels[name]}`;
      row.append(heading);
      for (const [label,value] of [['Current',local],['Selected draft',incoming]] as const) {
        const line = document.createElement('p');
        const entry = document.createElement('bdi');
        entry.textContent = value;
        line.append(label,entry);
        row.append(line);
      }
      const box = offer(row,`${index}-${name}`,'Replace with selected draft');
      box.setAttribute('aria-label', `Replace with selected draft · ${heading.textContent}`);
      const jump = document.createElement('button');
      jump.textContent = 'Go to current field';
      jump.setAttribute('aria-label', `Go to current field · ${heading.textContent}`);
      jump.onclick = () => {
        const input = followUp(panel.children[index]!,name);
        input.closest('details')!.open = true;
        input.focus();
      };
      row.append(jump);
      pairs.append(row);
    }
  });
  function offerAlternatives(current: Draft, draft: Draft, count: number) {
    if (!kit.sameProject(current,draft)) {
      match.hidden = false;
      match.textContent = 'To track changes or apply selected entries, both drafts need the same project type, client and project name. Names and agency must match, including case.';
      return;
    }
    recap.hidden = false;
    updateTrackingOption();
    draft.sections.forEach((section,index) => {
      const local = current.sections[index]!;
      const checks = choiceGroup(section.title);
      section.items.forEach(({text,checked},j) => {
        if (checked && !local.items[j]!.checked) offer(checks,`${index}-${j}`,text);
      });
      if (checks.childElementCount > 1) choices.append(checks);
      const blanks = choiceGroup(section.title);
      for (const name of Object.keys(followLabels) as FollowField[]) {
        const incoming = section[name].trim(), existing = local[name].trim();
        if (!incoming || incoming === existing) continue;
        if (existing) {
          if (name !== 'due' || kit.validDate(local.due)) {
            differences.push({index,name,local:local[name],incoming:section[name]});
          }
          continue;
        }
        const box = offer(blanks,`${index}-${name}`,`${followLabels[name]}: ${section[name]}`);
        proposed.push({box,index,name});
      }
      if (blanks.childElementCount > 1) fieldChoices.append(blanks);
    });
    conflicts.hidden = !differences.length;
    byId('draft-conflicts-title').textContent =
      `Compare filled follow-ups (private) · ${differences.length} difference${differences.length === 1 ? '' : 's'}`;
    additions.hidden = !count;
    followUps.hidden = !proposed.length;
    options.hidden = !count && !proposed.length && !differences.length;
    byId('draft-additions-title').textContent = `Add confirmations (${count} available)`;
    byId('draft-follow-ups-title').textContent = `Fill blank follow-ups (private, ${proposed.length} available)`;
  }

  function compareDraft(draft: Draft) {
    const current = reviewSnapshot();
    const {groups,confirmed,reopened,cleared,reopenedSections} = kit.draftChanges(current,draft,'preview');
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
    if (reopenedSections) warnings.push(`${reopenedSections} section${reopenedSections === 1 ? '' : 's'} would reopen.`);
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
    conflicts.open = false;
    conflicts.hidden = true;
    differences.length = 0;
    pairs.replaceChildren();
    additions.open = followUps.open = false;
    options.hidden = followUps.hidden = true;
    proposed.length = 0;
    fieldChoices.replaceChildren();
    additions.hidden = match.hidden = add.disabled = true;
    choices.replaceChildren();
    add.textContent = 'Add selection';
    byId('draft-summary').textContent = '';
    impact.textContent = '';
    changes.open = false;
    list.replaceChildren();
    status.textContent = message;
  }
  // Selecting proposed entries is local to the review until the user applies them.
  for (const event of ['input','change']) {
    options.addEventListener(event, e => e.stopPropagation());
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
    saved = draft;
    showUnsaved(draft);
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
  function selection() {
    const selected = (group: Element) => new Set(boxes(group).filter(box => box.checked).map(box => box.value));
    const checks = selected(choices);
    const overwrites = selected(pairs);
    const replacements = differences.filter(({index,name}) => overwrites.has(`${index}-${name}`));
    const blanks = proposed.filter(({box}) => box.checked);
    const overwrite = replacements.length > 0;
    const describe = (n: number, noun: string) => n ? `${n} ${overwrite ? '' : 'selected '}${noun}${n === 1 ? '' : 's'}` : '';
    const label = [describe(replacements.length,'replacement'),describe(checks.size,'check'),
      describe(blanks.length,overwrite ? 'blank field' : 'field')].filter(Boolean).join(overwrite ? ' · ' : ' and ');
    return {checks,edits:[...blanks,...replacements],label,overwrite};
  }
  function updateSelection() {
    const {label,overwrite} = selection();
    add.disabled = !label;
    add.textContent = label ? `${overwrite ? 'Apply' : 'Add'} ${label}` : 'Add selection';
    replace.disabled = Boolean(label);
    updateTrackingOption();
    status.textContent = label ? 'Clear the selection to enable full replacement.' : 'Review the draft before applying changes.';
  }
  options.onchange = updateSelection;

  // Remember only entries that the last selection actually changed. A rebuilt
  // checklist detaches the old controls, even when the new values are identical.
  const undo = byId('draft-undo') as HTMLDetailsElement;
  const undoPreview = byId('draft-undo-preview');
  type AppliedSelection = {
    checks: {box: HTMLInputElement; i: number; j: number}[];
    edits: {input: HTMLInputElement; index: number; name: FollowField; before: string; after: string}[];
  };
  let lastSelection: AppliedSelection | undefined;
  function restoredDraft({checks,edits}: AppliedSelection) {
    const restored = snapshot();
    for (const {index,name,before} of edits) restored.sections[index]![name] = before;
    for (const {i,j} of checks) restored.sections[i]!.items[j]!.checked = false;
    return restored;
  }
  function clearSelectionUndo() {
    lastSelection = undefined;
    undoPreview.textContent = '';
    undo.open = false;
    undo.hidden = true;
  }
  function selectionChanged() {
    return lastSelection && (
      lastSelection.checks.some(({box}) => !panel.contains(box) || !box.checked) ||
      lastSelection.edits.some(({input,after}) => !panel.contains(input) || input.value !== after || !input.validity.valid)
    );
  }
  byId('draft-restore').onclick = () => {
    if (!lastSelection) return;
    if (selectionChanged()) {
      clearReview('A selected entry changed. Nothing was restored.');
    } else {
      const {checks,edits} = lastSelection;
      // Other edits may have used the space freed by a shorter replacement.
      if (new Blob([JSON.stringify(restoredDraft(lastSelection),null,2)]).size > limit) {
        status.textContent = 'Restoring would exceed 1 MiB. Shorten other entries and try again.';
        return;
      }
      for (const {box} of checks) box.checked = false;
      for (const {input,before} of edits) input.value = before;
      clearReview('Previous entries restored. Check your draft before saving.');
    }
    clearSelectionUndo();
    refresh();
    byId('draft-open').focus();
  };
  add.onclick = () => {
    const current = snapshot();
    if (!pending || !kit.sameProject(current,pending)) return;
    const {checks,edits,label,overwrite} = selection();
    if (!label || (overwrite && !conflicts.open)) return;
    // Check the complete selection before writing anything to the form.
    const applied: AppliedSelection = {checks:[],edits:[]};
    for (const entry of edits) {
      const {index,name} = entry;
      const input = followUp(panel.children[index]!,name);
      const changed = 'local' in entry ? input.value !== entry.local : Boolean(input.value.trim());
      if (changed || !input.validity.valid) {
        clearReview('A field changed. Open the draft again to review it.');
        refresh();
        return;
      }
      const after = pending.sections[index]![name];
      applied.edits.push({input,index,name,before:input.value,after});
      current.sections[index]![name] = after;
    }
    current.sections.forEach(({items},i) => {
      const inputs = boxes(panel.children[i]!);
      items.forEach((item,j) => {
        if (!checks.has(`${i}-${j}`) || item.checked) return;
        item.checked = true;
        applied.checks.push({box:inputs[j]!,i,j});
      });
    });
    if (applied.checks.length !== checks.size) {
      clearReview('A check changed. Open the draft again to review it.');
      refresh();
      return;
    }
    if (edits.length && new Blob([JSON.stringify(current,null,2)]).size > limit) {
      status.textContent = 'This selection would exceed 1 MiB. Choose fewer fields or shorten your entries.';
      return;
    }
    lastSelection = applied;
    for (const {box} of applied.checks) box.checked = true;
    for (const {input,after} of applied.edits) input.value = after;
    undo.open = undo.hidden = false;
    clearReview();
    refresh();
    status.textContent = `${overwrite ? 'Applied' : 'Added'} ${label}. Save a draft to keep your changes.`;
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
    saved = undefined;
    refresh();
    status.textContent = 'Draft opened. Review the checklist and follow-ups.';
    byId('draft-open').focus();
  };
  return renderDraft;
}

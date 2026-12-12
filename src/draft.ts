import type {createKit} from './core.js';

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
  const limit = 1024 * 1024;
  const fields = ['client','agency','project','warranty','contact'] as const;
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
  const followUp = (section: Element, name: string) => section.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const boxes = (section: Element) => [...section.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];

  function snapshot() {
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
  type Draft = ReturnType<typeof snapshot>;
  function validate(draft: Draft) {
    const exact = (obj: object, keys: readonly string[]) => obj && typeof obj === 'object' &&
      !Array.isArray(obj) && Object.keys(obj).length === keys.length && keys.every(key => Object.hasOwn(obj,key));
    const line = (value: unknown) => typeof value === 'string' && !/[\r\n]/.test(value);
    if (!exact(draft,['format','preset','details','sections']) || draft.format !== 'offboardfirst-v1' ||
        typeof draft.preset !== 'string' || !exact(draft.details,fields) ||
        !fields.every(name => line(draft.details[name]))) throw new Error('Invalid draft');
    // Match the actual task wording so a check cannot silently migrate to a revised checklist.
    const groups = kit.sections(kit.preset(draft.preset));
    if (!Array.isArray(draft.sections) || draft.sections.length !== groups.length) throw new Error('Invalid sections');
    for (const [i, group] of groups.entries()) {
      const saved = draft.sections[i]!;
      if (!exact(saved,['title','items','owner','due','action']) || saved.title !== group.title ||
          !line(saved.owner) || !line(saved.action) || !line(saved.due) || (saved.due && !kit.validDate(saved.due)) ||
          !Array.isArray(saved.items) || saved.items.length !== group.items.length ||
          !saved.items.every((item,j) => exact(item,['text','checked']) &&
            item.text === group.items[j] && typeof item.checked === 'boolean')) throw new Error('Invalid checklist');
    }
    return draft;
  }

  function compareDraft(draft: Draft) {
    const current = snapshot();
    const sameType = current.preset === draft.preset;
    const warnings = [];
    let reopened = 0, cleared = 0;
    function group(title: string, rows: string[]) {
      if (!rows.length) return;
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
    // Describe edits without repeating names, contact details or open item text.
    function describe(rows: string[], label: string, before: string, after: string) {
      if (before === after) return;
      const hadValue = Boolean(before.trim());
      const hasValue = Boolean(after.trim());
      const change = hadValue === hasValue ? 'Change' : hasValue ? 'Add' : 'Clear';
      if (change === 'Clear') cleared++;
      rows.push(`${change} ${label}`);
    }
    const labels = {
      client:'client', agency:'agency', project:'project name',
      warranty:'support or warranty', contact:'support contact',
    };
    const details: string[] = [];
    for (const name of fields) describe(details,labels[name],current.details[name]!,draft.details[name]!);
    group('Project details',details);
    if (!sameType) {
      // A checkbox at the same position can represent a different task.
      warnings.push(`${kit.presets[current.preset].title} → ${kit.presets[draft.preset].title}. ` +
        'This replaces the entire checklist. Checks are not compared across types.');
    }
    draft.sections.forEach((section,i) => {
      const before = current.sections[i]!;
      const rows: string[] = [];
      if (sameType) section.items.forEach(({text,checked},j) => {
        if (checked === before.items[j]!.checked) return;
        if (!checked) reopened++;
        rows.push(`${checked ? 'Confirm' : 'Reopen'} · ${text}`);
      });
      describe(rows,'owner',before.owner,section.owner);
      describe(rows,'open items',before.action,section.action);
      const due = followUp(panel.children[i]!,'due').validity.valid ? before.due : 'Invalid date';
      if (due !== section.due) {
        if (!section.due) cleared++;
        rows.push(`Due date · ${due || 'None'} → ${section.due || 'None'}`);
      }
      group(section.title,rows);
    });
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
    replace.disabled = true;
    byId('draft-summary').textContent = '';
    impact.textContent = '';
    changes.open = false;
    list.replaceChildren();
    status.textContent = message;
  }
  // An edit or reset also invalidates a read still in flight.
  for (const event of ['input','change']) {
    document.addEventListener(event, e => { if (e.target !== picker) clearReview(); });
  }
  form.addEventListener('reset', () => clearReview());
  byId('draft-save').onclick = () => {
    clearReview();
    const draft = snapshot();
    if (panel.querySelector('input[type=date]:invalid') ||
        draft.sections.some(({due}) => due && !kit.validDate(due))) {
      status.textContent = 'Complete or clear invalid due dates before saving.';
      return;
    }
    const text = JSON.stringify(draft,null,2);
    if (new Blob([text]).size > limit) {
      status.textContent = 'Draft exceeds 1 MiB. Shorten the entries before saving.';
      return;
    }
    download(text,'application/json','offboardfirst-draft.json');
    status.textContent = 'Draft download requested. Keep this file private.';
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
        const draft = validate(JSON.parse(String(reader.result)));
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
        status.textContent = 'Check the draft before replacing your work.';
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
  replace.onclick = () => {
    if (!pending) return;
    const draft = pending;
    clearReview();
    field('preset').value = draft.preset;
    for (const name of fields) field(name).value = draft.details[name]!;
    rebuild();
    draft.sections.forEach((saved,i) => {
      const section = panel.children[i]!;
      boxes(section).forEach((box,j) => box.checked = saved.items[j]!.checked);
      for (const name of ['owner','due','action'] as const) followUp(section,name).value = saved[name];
    });
    refresh();
    status.textContent = 'Draft opened. Review the checklist and follow-ups.';
    byId('draft-open').focus();
  };
}

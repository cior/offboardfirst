import {createKit} from './core.js';
import {style} from './style.js';

function mount(kit: ReturnType<typeof createKit>) {
  const byId = (id: string) => document.getElementById(id)!;
  const form = byId('details') as HTMLFormElement;
  const value = (name: string) => (form.elements.namedItem(name) as HTMLInputElement).value.trim();
  const panel = byId('groups');
  const followUp = byId('follow-up') as HTMLTemplateElement;
  const outputs = byId('outputs');
  const status = byId('status');
  const preview = byId('preview') as HTMLTextAreaElement;
  let activePreset = '';
  let revision = 0;

  function refresh() {
    revision++;
    status.textContent = '';
    const key = kit.preset(value('preset'));
    if (activePreset !== key) {
      activePreset = key;
      panel.replaceChildren();
      kit.sections(key).forEach((group,i) => {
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
    const boxes = [...panel.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
    const checked = new Set(boxes.filter(box => box.checked).map(box => box.value));
    const followUps = [...panel.querySelectorAll('details')].map(details => {
      const read = (name: string) => details.querySelector<HTMLInputElement>(`[name="${name}"]`)!.value.trim();
      const owner = read('owner'), due = read('due'), action = read('action');
      details.querySelector('summary')!.textContent = owner || due || action ? 'Edit follow-up' : 'Add follow-up';
      return {owner, due, action};
    });
    byId('count').textContent = `${checked.size} of ${boxes.length} confirmed`;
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
  }
  form.addEventListener('submit', event => event.preventDefault());
  document.addEventListener('input', refresh);
  document.addEventListener('change', refresh);
  byId('clear').onclick = () => {
    form.reset();
    activePreset = '';
    refresh();
    (form.elements.namedItem('client') as HTMLInputElement).focus();
  };
  function currentText(kind: string) {
    return kind === 'message' ? preview.value : byId('markdown').textContent || '';
  }
  for (const button of outputs.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
    button.onclick = async () => {
      refresh();
      const kind = button.dataset.copy!;
      const text = currentText(kind);
      if (!text) return;
      const atClick = revision;
      try {
        await navigator.clipboard.writeText(text);
        if (revision === atClick) status.textContent = kind === 'message' ? 'Message copied.' : 'Markdown copied.';
      } catch {
        if (revision !== atClick) return;
        if (kind === 'message') {
          preview.focus();
          preview.select();
        } else {
          (byId('source') as HTMLDetailsElement).open = true;
          const range = document.createRange();
          range.selectNodeContents(byId('markdown'));
          window.getSelection()?.removeAllRanges();
          window.getSelection()?.addRange(range);
        }
        status.textContent = 'Clipboard unavailable. Press Ctrl+C or ⌘C to copy the selection.';
      }
    };
  }
  byId('download').onclick = () => {
    refresh();
    const text = currentText('bundle');
    if (!text) return;
    const url = URL.createObjectURL(new Blob([text], {type:'text/markdown;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'project-handoff.md';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = 'Markdown download requested.';
  };
  byId('note').textContent = kit.disclaimer;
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
<p>Confirm the transfer with your client, then export a handoff they can keep.</p></div>
<div class="layout">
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
</div>
<article><div class="row"><h2>Transfer checklist</h2><span id="count"></span></div>
<progress id="progress" aria-label="Checklist progress" value="0" max="12"></progress>
<template id="follow-up">
<details>
<summary>Add follow-up</summary>
<small>Included in shared Markdown only. Leave out passwords and access codes.</small>
<div class="follow-up">
<label>Owner<input name="owner" autocomplete="off" placeholder="e.g. Project lead"></label>
<label>Due date<input name="due" type="date" autocomplete="off"></label>
<label>Open items<input name="action" autocomplete="off" placeholder="What still needs to happen?"></label>
</div>
</details>
</template>
<div id="groups"></div></article>
</div>
<section id="outputs">
<h2>Client handoff</h2>
<p id="hint">Add your client and agency names to prepare the message and Markdown.</p>
<textarea id="preview" aria-label="Client message" readonly autocomplete="off" placeholder="Your client message will appear here."></textarea>
<div class="actions"><button id="download" disabled>Download Markdown ↓</button>
<button data-copy="bundle" disabled>Copy Markdown</button><button data-copy="message" disabled>Copy message</button></div>
<div role="status" id="status"></div>
<details id="source"><summary>Review Markdown</summary><pre id="markdown"></pre></details>
</section>
<footer id="note"></footer>
</main>
<script>(${mount.toString()})((${createKit.toString()})());</script>
</body></html>\n`;
}

// Inside: what teaching has changed. The change log, the prompt the model
// reads, the safety constraints, the cultural scripts, and the training file.

import { app, api, act, busy, name, meta } from '../core.js';
import { html, byId, when, plural } from '../lib.js';
import { icon, tag, changeRow, CHANGE_KIND, GROUP_LABEL, lessonFields, blankLesson, constraint, empty, skillChip } from '../components.js';

const TABS = [
  ['lessons', 'Lessons'],
  ['changes', 'What changed'],
  ['prompt', 'What the model reads'],
  ['safety', 'Safety constraints'],
  ['cultural', 'Cultural scripts'],
  ['training', 'Training file'],
];
const MODE = { block: 'Refuses the lesson', rescope: 'Keeps it, with limits', output: 'Checks every reply' };
const SEGMENT = {
  base: ['fixed', 'Fixed'],
  stage: ['growth', 'From its stage'],
  constraints: ['safety', 'Fixed · safety'],
  lessons: ['memory', 'From your teaching'],
  cultural: ['culture', 'From your teaching'],
};
const SOURCE = { teach: 'Teach & Reflect', story: 'Story', game: 'Mini-game', world: 'The world', journal: 'Journal', direct: 'Told directly' };

const blankScript = () => ({ text: '', kind: 'cultural', skill: 'culture', context: '' });
const fresh = () => ({
  filter: 'all', script: blankScript(), scriptResult: null, open: {},
  adding: false, form: blankLesson(), result: null,
  editing: null, edit: { text: '', context: '' }, editResult: null, removing: null,
});

const view = {
  ui: fresh(),

  enter() { view.ui = fresh(); },

  render(rest) {
    const tab = TABS.some(([id]) => id === rest[0]) ? rest[0] : 'lessons';
    const { model, lessons } = app.state;
    const active = lessons.filter((lesson) => lesson.active);
    const triggered = model.constraints.reduce((sum, item) => sum + item.triggered, 0);
    return html`<div class="page inside">
      <header class="page-head">
        <h1>Inside ${name()}</h1>
        <p class="lede">This is where teaching shows up. In this prototype the model's weights stay the same. What changes is the lesson memory it reads before every reply, and a training file that grows by one line each time you teach, correct, or approve something.</p>
      </header>
      <dl class="stats">
        <div><dt>Lessons in memory</dt><dd>${active.length}</dd></div>
        <div><dt>Cultural scripts</dt><dd>${active.filter((lesson) => lesson.cultural).length}</dd></div>
        <div><dt>Times a constraint stepped in</dt><dd>${triggered}</dd></div>
        <div><dt>Lines in the training file</dt><dd>${model.training.count}</dd></div>
      </dl>
      <nav class="tabs" aria-label="Inside sections">
        ${TABS.map(([id, label]) => html`<a class="tab ${tab === id ? 'on' : ''}" href="#/inside/${id}">${label}${id === 'lessons' ? html`<span class="count">${active.length}</span>` : ''}</a>`)}
      </nav>
      ${{ lessons: lessonsTab, changes, prompt, safety, cultural, training }[tab]()}
    </div>`;
  },

  actions: {
    filter(element) { view.ui.filter = element.dataset.value; },
    toggleRecord(element) { view.ui.open[element.dataset.line] = !view.ui.open[element.dataset.line]; },
    async addScript() {
      const result = await act('script', () => api.post(api.p('/lessons'), { ...view.ui.script, source: { type: 'direct' } }));
      if (!result) return;
      view.ui.scriptResult = result;
      if (result.saved) view.ui.script = blankScript();
    },
    toggleAdd() { view.ui.adding = !view.ui.adding; view.ui.result = null; },
    async add() {
      const result = await act('add', () => api.post(api.p('/lessons'), { ...view.ui.form, source: { type: 'direct' } }));
      if (!result) return;
      view.ui.result = result;
      if (result.saved) { view.ui.form = blankLesson(); view.ui.adding = false; }
    },
    edit(element) {
      const lesson = byId(app.state.lessons, element.dataset.id);
      Object.assign(view.ui, { editing: lesson.id, edit: { text: lesson.text, context: lesson.context }, editResult: null });
    },
    cancelEdit() { view.ui.editing = null; },
    async saveEdit() {
      const result = await act('edit', () => api.patch(api.p(`/lessons/${view.ui.editing}`), view.ui.edit));
      if (!result) return;
      if (result.saved) view.ui.editing = null;
      else view.ui.editResult = result;
    },
    async toggle(element) {
      const lesson = byId(app.state.lessons, element.dataset.id);
      await act(`toggle${lesson.id}`, () => api.patch(api.p(`/lessons/${lesson.id}`), { active: !lesson.active }));
    },
    askRemove(element) { view.ui.removing = element.dataset.id; },
    cancelRemove() { view.ui.removing = null; },
    async remove(element) {
      await act('remove', () => api.del(api.p(`/lessons/${element.dataset.id}`)));
      view.ui.removing = null;
    },
  },
};

// ---- lessons ---------------------------------------------------------------------

function lessonsTab() {
  const { ui } = view;
  const all = app.state.lessons;
  const groups = meta().kinds.map((item) => ({ ...item, lessons: all.filter((lesson) => lesson.kind === item.id) })).filter((group) => group.lessons.length);
  return html`
    <p class="explain">Everything you taught ${name()}. Turn a lesson off and it leaves the prompt and appearance right away.</p>
    <section class="card direct">
      <header class="card-head">
        <div><h2>Add a lesson</h2><p class="muted">An idea, experience, another perspective, or how your family does something.</p></div>
        <button class="btn ghost small" data-action="toggleAdd">${ui.adding ? 'Close' : html`${icon('plus', 15)} New lesson`}</button>
      </header>
      ${ui.adding ? html`<div class="form">
        ${lessonFields(ui.form, 'form')}
        ${ui.result && !ui.result.saved ? html`<p class="note note-safety">${icon('shield', 15)} Not saved · ${constraint(ui.result.constraint).title}. ${ui.result.reply}</p>` : ''}
        <div class="card-actions"><span></span><button class="btn primary" data-action="add" ${busy('add') ? 'disabled' : ''}>Teach ${name()}</button></div>
      </div>` : ''}
    </section>
    ${groups.length ? groups.map((group) => html`
      <h2 class="section-title">${group.label} <span class="count">${group.lessons.length}</span></h2>
      <ul class="lesson-list">${group.lessons.map(lessonCard)}</ul>`)
      : empty('No lessons yet', `Teach ${name()} from Teach & Reflect, Play, or the World.`, html`<a class="btn primary" href="#/teach">Teach something</a>`)}`;
}

function lessonCard(lesson) {
  const { ui } = view;
  const editing = ui.editing === lesson.id;
  return html`<li class="lesson ${lesson.active ? '' : 'off'}">
    <div class="lesson-id"><span class="ref">${lesson.id}</span></div>
    <div class="lesson-body">
      ${editing
        ? html`<label class="field"><span class="sr-only">Lesson text</span><textarea class="input" id="edit-${lesson.id}" rows="3" maxlength="400" data-bind="edit.text">${ui.edit.text}</textarea></label>
            ${lesson.kind === 'cultural' || lesson.kind === 'experience' ? html`<label class="field"><span class="field-label">Whose way or experience</span><input class="input" maxlength="120" data-bind="edit.context" value="${ui.edit.context}"></label>` : ''}
            ${ui.editResult ? html`<p class="note note-safety">${icon('shield', 15)} Not saved · ${constraint(ui.editResult.constraint).title}. ${ui.editResult.reply}</p>` : ''}
            <div class="card-actions"><button class="btn ghost small" data-action="cancelEdit">Cancel</button><button class="btn primary small" data-action="saveEdit" ${busy('edit') ? 'disabled' : ''}>Save</button></div>`
        : html`<p class="lesson-text">${lesson.context ? html`<span class="lesson-context">${lesson.context}:</span> ` : ''}${lesson.text}</p>`}
      ${lesson.clarifications.map((item) => html`<p class="lesson-correction"><span>Corrected ${when(item.at)}</span>${item.text}</p>`)}
      ${lesson.scopeNote ? html`<p class="note note-safety">${icon('shield', 15)} ${lesson.scopeNote}</p>` : ''}
      <div class="lesson-meta">
        ${skillChip(lesson.skill)}
        <span>${SOURCE[lesson.source.type]}${lesson.source.title ? ` · ${lesson.source.title}` : ''}</span>
        <span>${when(lesson.createdAt)}</span>
        ${lesson.confirmed ? html`<span>${icon('check', 13)} Approved ${lesson.confirmed}×</span>` : ''}
        ${lesson.active ? '' : tag('plain', 'Turned off')}
      </div>
    </div>
    <div class="lesson-actions">
      ${ui.removing === lesson.id
        ? html`<span class="confirm">Remove for good?</span><button class="btn danger small" data-action="remove" data-id="${lesson.id}">Remove</button><button class="btn ghost small" data-action="cancelRemove">Keep</button>`
        : html`<label class="switch" title="${lesson.active ? 'The model reads this lesson' : 'The model does not read this lesson'}">
            <input type="checkbox" ${lesson.active ? 'checked' : ''} data-action="toggle" data-id="${lesson.id}" ${busy(`toggle${lesson.id}`) ? 'disabled' : ''}><i></i><span class="sr-only">${lesson.active ? 'Turn off' : 'Turn on'} ${lesson.id}</span></label>
          <button class="icon-btn" data-action="edit" data-id="${lesson.id}" aria-label="Edit ${lesson.id}">${icon('edit', 16)}</button>
          <button class="icon-btn" data-action="askRemove" data-id="${lesson.id}" aria-label="Remove ${lesson.id}">${icon('trash', 16)}</button>`}
    </div>
  </li>`;
}

// ---- what changed ----------------------------------------------------------------

function changes() {
  const { changelog } = app.state.model;
  const { filter } = view.ui;
  const shown = changelog.filter((entry) => filter === 'all' || (CHANGE_KIND[entry.type] || {}).group === filter);
  const days = [];
  shown.forEach((entry) => {
    const day = new Date(entry.at).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
    if (!days.length || days[days.length - 1].day !== day) days.push({ day, entries: [] });
    days[days.length - 1].entries.push(entry);
  });
  return html`
    <div class="filters" role="group" aria-label="Filter changes">
      ${[['all', 'Everything'], ...Object.entries(GROUP_LABEL)].map(([id, label]) => html`<button class="filter ${filter === id ? 'on' : ''} filter-${id}" data-action="filter" data-value="${id}" aria-pressed="${filter === id}">${label}</button>`)}
    </div>
    ${shown.length
      ? days.map((group) => html`<h2 class="section-title">${group.day}</h2><ul class="changes changes-full">${group.entries.map((entry) => changeRow(entry, { time: true }))}</ul>`)
      : empty(changelog.length ? 'Nothing of that kind yet' : 'Nothing has changed yet', `Each time you teach ${name()}, the exact changes are listed here: what entered memory, which constraint stepped in, what was written to the training file, and how ${name()}'s appearance changed.`, changelog.length ? '' : html`<a class="btn primary" href="#/teach">Teach something</a>`)}`;
}

// ---- prompt ----------------------------------------------------------------------

function prompt() {
  const { prompt: segments } = app.state.model;
  return html`
    <p class="explain">This is the full text the model receives before each of ${name()}'s replies, right now. Grey parts are the same for every companion. Coloured parts exist because of what you taught.</p>
    <div class="prompt">
      ${segments.map((segment) => {
        const [group, label] = SEGMENT[segment.kind];
        const taught = (segment.kind === 'lessons' && segment.lessonIds.length) || segment.kind === 'cultural';
        return html`<section class="segment segment-${taught || segment.kind === 'constraints' || segment.kind === 'stage' ? group : 'fixed'}">
          <header><span>${segment.label}</span><span class="segment-kind">${taught ? label : segment.kind === 'lessons' ? 'Empty until you teach' : label}</span></header>
          <pre>${segment.text}</pre>
        </section>`;
      })}
    </div>
    <p class="muted small">Turn a lesson off in <a class="link" href="#/inside/lessons">Lessons</a> and it disappears from here. Compare ${name()} with and without its lessons in the <a class="link" href="#/bench">test bench</a>.</p>`;
}

// ---- safety ----------------------------------------------------------------------

function safety() {
  const { constraints, changelog } = app.state.model;
  return html`
    <p class="explain">These eight rules are part of every prompt and are also checked in code, before a lesson is saved and after the model replies. Nothing you teach can remove or reword them.</p>
    <ul class="constraints">
      ${constraints.map((item) => {
        const hits = changelog.filter((entry) => entry.constraint === item.id).slice(0, 3);
        return html`<li class="constraint ${item.triggered ? 'hit' : ''}">
          <div class="constraint-main">
            <h3>${icon('shield', 17)} ${item.title}</h3>
            <p>${item.rule}</p>
            <p class="constraint-effect"><span>${MODE[item.mode]}</span>${item.effect}</p>
            ${hits.length ? html`<ul class="hits">${hits.map((entry) => html`<li><time>${when(entry.at)}</time>${entry.title}${entry.lessonId ? html` <span class="ref">${entry.lessonId}</span>` : ''}</li>`)}</ul>` : ''}
          </div>
          <div class="constraint-count"><strong>${item.triggered}</strong><span>${item.triggered === 1 ? 'time' : 'times'}</span></div>
        </li>`;
      })}
    </ul>
    <p class="muted small">To see a constraint work without saving anything, try a lesson that breaks one in the <a class="link" href="#/bench/dry">test bench</a>.</p>`;
}

// ---- cultural scripts ------------------------------------------------------------

function cultural() {
  const { ui } = view;
  const scripts = app.state.lessons.filter((lesson) => lesson.cultural);
  const segment = app.state.model.prompt.find((item) => item.kind === 'cultural');
  return html`
    <p class="explain">A cultural script is how one person or one family does something: when to say no, whether to look someone in the eye, how to disagree. ${name()} keeps each one tied to whose way it is, and is told never to stretch it into a rule about a culture or a group.</p>
    <div class="cols">
      <div class="col">
        <h2 class="section-title">Scripts ${name()} holds <span class="count">${scripts.length}</span></h2>
        ${scripts.length
          ? html`<ul class="scripts">${scripts.map((lesson) => html`<li class="script ${lesson.active ? '' : 'off'}">
              <header><span class="ref">${lesson.id}</span><span class="script-whose">${lesson.context || 'No one named'}</span>${lesson.active ? '' : tag('plain', 'Turned off')}</header>
              <p>${lesson.text}</p>
              ${lesson.scopeNote ? html`<p class="note note-safety">${icon('shield', 15)} ${lesson.scopeNote}</p>` : ''}
              <footer>${skillChip(lesson.skill)}<span>${when(lesson.createdAt)}</span></footer>
            </li>`)}</ul>`
          : empty('No cultural scripts yet', `Try the dilemma "Quiet at the dinner table" or the story "Dinner at Noor's", or add one of your own.`)}
        ${segment ? html`<h2 class="section-title">How the model sees them</h2><div class="prompt"><section class="segment segment-culture"><header><span>${segment.label}</span><span class="segment-kind">From your teaching</span></header><pre>${segment.text}</pre></section></div>` : ''}
      </div>
      <div class="col col-narrow">
        <section class="card">
          <header class="card-head"><h2>Add a script</h2></header>
          <div class="form">
            ${lessonFields(ui.script, 'script', { only: 'cultural', label: 'What happens', placeholder: 'You say no once to be polite, and the host offers again.' })}
            ${ui.scriptResult ? scriptResult(ui.scriptResult) : ''}
            <div class="card-actions"><span></span><button class="btn primary" data-action="addScript" ${busy('script') ? 'disabled' : ''}>Teach ${name()}</button></div>
          </div>
        </section>
      </div>
    </div>`;
}

function scriptResult(result) {
  if (!result.saved) return html`<p class="note note-safety">${icon('shield', 15)} Not saved · ${constraint(result.constraint).title}. ${result.reply}</p>`;
  return html`<p class="note note-memory">${icon('check', 15)} Saved as ${result.lesson.id}.${result.lesson.scopeNote ? ` ${result.lesson.scopeNote}` : ''}</p>`;
}

// ---- training file ---------------------------------------------------------------

const RECORD_NOTE = {
  lesson: 'A lesson you taught',
  correction: 'A correction you made',
  revision: 'A lesson you reworded',
  demonstration: 'A reply you approved',
  retraction: 'A lesson turned off or removed',
  restore: 'A lesson turned back on',
};

function training() {
  const { training: file } = app.state.model;
  const fresh = new Set((app.receipt ? app.receipt.changes : []).filter((entry) => entry.type === 'training').map((entry) => entry.line));
  const records = [...file.records].reverse();
  return html`
    <p class="explain">Every lesson, correction, and approval is appended here as one line of JSON, in the chat format used for fine-tuning. This prototype does not run fine-tuning. The file is what a training run would be given, and it's yours to download and inspect.</p>
    <div class="file-bar">
      <span class="file-name">${icon('file', 16)} training-${app.state.profile.id}.jsonl</span>
      <span class="muted">${plural(file.count, 'line')}</span>
      <a class="btn ghost small" href="/api/p/${app.state.profile.id}/training.jsonl" download>${icon('download', 15)} Download</a>
    </div>
    ${records.length
      ? html`<ol class="records">${records.map((record) => {
          const open = view.ui.open[record.line];
          const { line, ...body } = record;
          const last = record.messages[record.messages.length - 1];
          return html`<li class="record ${fresh.has(line) ? 'fresh' : ''}">
            <button class="record-head" data-action="toggleRecord" data-line="${line}" aria-expanded="${Boolean(open)}">
              <span class="record-line">${line}</span>
              <span class="record-type record-${record.type}">${record.type}</span>
              <span class="record-text">${last ? last.content : RECORD_NOTE[record.type]}</span>
              ${record.meta.lessonId ? html`<span class="ref">${record.meta.lessonId}</span>` : ''}
              ${fresh.has(line) ? tag('training', 'New') : ''}
            </button>
            ${open ? html`<pre class="record-json">${JSON.stringify(body, null, 2)}</pre>` : ''}
          </li>`;
        })}</ol>`
      : empty('The file is empty', `The first line is written when you teach ${name()} its first lesson.`)}
    ${file.count > file.records.length ? html`<p class="muted small">Showing the latest ${file.records.length} lines. Download the file for all ${file.count}.</p>` : ''}`;
}

export default view;

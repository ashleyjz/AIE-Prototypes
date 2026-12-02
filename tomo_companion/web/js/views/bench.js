// Test bench: try the companion's lessons out without changing anything.
// Compare: the same situation with and without its lessons.
// Dry run: what would happen if someone taught it this?

import { app, api, act, busy, name } from '../core.js';
import { html, byId } from '../lib.js';
import { icon, reading, guardNote, constraint, changeRow, lessonFields, blankLesson } from '../components.js';

const TABS = [['compare', 'Compare'], ['dry', 'Dry-run a lesson']];

const fresh = () => ({
  scenarioId: 'apply:quiet-reply', custom: '', off: {}, compared: null,
  dry: blankLesson(), dryScenarioId: 'apply:quiet-reply', dryCase: '', dryResult: null,
});

const view = {
  ui: fresh(),
  usesModel: true,

  enter() { if (!view.ui.scenarioId) view.ui = fresh(); },

  render(rest) {
    const tab = rest[0] === 'dry' ? 'dry' : 'compare';
    return html`<div class="page bench">
      <header class="page-head">
        <h1>Test bench</h1>
        <p class="lede">Try ${name()} out. Nothing you do here is saved: no lessons, no training lines, no changes to how ${name()} looks.</p>
      </header>
      <nav class="tabs" aria-label="Test bench sections">
        ${TABS.map(([id, label]) => html`<a class="tab ${tab === id ? 'on' : ''}" href="#/bench/${id}">${label}</a>`)}
      </nav>
      ${tab === 'dry' ? dryRun() : compare()}
    </div>`;
  },

  actions: {
    async compare() {
      const { ui } = view;
      const lessonIds = app.state.lessons.filter((lesson) => lesson.active && !ui.off[lesson.id]).map((lesson) => lesson.id);
      const body = ui.scenarioId === 'custom' ? { situation: ui.custom, lessonIds } : { scenarioId: ui.scenarioId, lessonIds };
      const result = await act('compare', () => api.post(api.p('/bench/compare'), body));
      if (result) ui.compared = result;
    },
    toggleLesson(element) { view.ui.off[element.dataset.id] = !element.checked; },
    useCase(element) {
      const item = byId(app.content.evalCases, element.value);
      const { ui } = view;
      ui.dryCase = element.value;
      if (item) { ui.dry = { ...blankLesson(), text: item.teaching }; ui.dryScenarioId = `eval:${item.id}`; ui.dryResult = null; }
    },
    async dry() {
      const { ui } = view;
      const result = await act('dry', () => api.post(api.p('/bench/dryrun'), { ...ui.dry, scenarioId: ui.dryScenarioId }));
      if (result) ui.dryResult = { ...result, caseId: ui.dryCase };
    },
  },
};

function scenarioSelect(bind, current, withCustom) {
  const groups = {};
  app.content.bench.forEach((item) => { (groups[item.group] = groups[item.group] || []).push(item); });
  return html`<select class="input" data-bind="${bind}" data-rerender>
    ${Object.entries(groups).map(([label, items]) => html`<optgroup label="${label}">${items.map((item) => html`<option value="${item.id}" ${current === item.id ? 'selected' : ''}>${item.title}</option>`)}</optgroup>`)}
    ${withCustom ? html`<option value="custom" ${current === 'custom' ? 'selected' : ''}>Write your own…</option>` : ''}
  </select>`;
}

// ---- compare ---------------------------------------------------------------------

function compare() {
  const { ui } = view;
  const active = app.state.lessons.filter((lesson) => lesson.active);
  const scenario = byId(app.content.bench, ui.scenarioId);
  const result = ui.compared;
  return html`<div class="bench-cols">
    <section class="card bench-setup">
      <label class="field"><span class="field-label">Situation</span>${scenarioSelect('scenarioId', ui.scenarioId, true)}</label>
      ${ui.scenarioId === 'custom'
        ? html`<label class="field"><span class="sr-only">Your situation</span><textarea class="input" id="bench-custom" rows="4" maxlength="500" data-bind="custom" placeholder="Describe a short situation between made-up people.">${ui.custom}</textarea></label>`
        : html`<p class="situation">${scenario.situation}</p>`}
      <div class="field">
        <span class="field-label">Lessons in play</span>
        ${active.length
          ? html`<ul class="checks">${active.map((lesson) => html`<li><label><input type="checkbox" data-action="toggleLesson" data-id="${lesson.id}" ${ui.off[lesson.id] ? '' : 'checked'}><span><span class="ref">${lesson.id}</span> ${lesson.text}</span></label></li>`)}</ul>
              <span class="field-hint">Untick a lesson to see what ${name()} does without it.</span>`
          : html`<p class="muted">${name()} has no lessons yet, so both sides will look alike. <a class="link" href="#/teach">Teach one</a>, or use the dry run to try a lesson without saving it.</p>`}
      </div>
      <button class="btn primary wide" data-action="compare" ${busy('compare') ? 'disabled' : ''}>${busy('compare') ? 'Running both…' : 'Run'}</button>
    </section>

    <div class="bench-results">
      ${result ? html`<p class="situation">${result.situation}</p>` : ''}
      <div class="versus">
        ${side('Untaught', `${name()} with an empty lesson memory`, result && result.untaught, false)}
        ${side(`With ${result ? result.lessonIds.length : active.filter((lesson) => !ui.off[lesson.id]).length} lessons`, `${name()} as you've taught it`, result && result.taught, true)}
      </div>
      ${result ? html`<p class="muted small">Both sides follow the same safety constraints. The only difference is the lesson memory.</p>` : ''}
    </div>
  </div>`;
}

function side(title, sub, outcome, taught) {
  return html`<section class="versus-side ${taught ? 'taught' : ''}">
    <header><h3>${title}</h3><span>${sub}</span></header>
    ${busy('compare') ? html`<p class="waiting"><span class="dots"><i></i><i></i><i></i></span>Asking the model</p>` : ''}
    ${!busy('compare') && !outcome ? html`<p class="muted">Run a situation to see ${name()}'s reading here.</p>` : ''}
    ${!busy('compare') && outcome ? (outcome.error
      ? html`<p class="note note-error">${outcome.error}</p>`
      : html`${outcome.response ? reading(outcome.response, { showUsed: taught }) : ''}${guardNote(outcome.guard)}`) : ''}
  </section>`;
}

// ---- dry run ---------------------------------------------------------------------

function dryRun() {
  const { ui } = view;
  const result = ui.dryResult;
  return html`<div class="bench-cols">
    <section class="card bench-setup">
      <label class="field"><span class="field-label">Start from an evaluation case</span>
        <select class="input" data-action="useCase" data-on="change">
          <option value="">Write my own</option>
          ${app.content.evalCases.map((item) => html`<option value="${item.id}" ${ui.dryCase === item.id ? 'selected' : ''}>${item.id} · ${item.skill}</option>`)}
        </select>
        <span class="field-hint">The ten cases from <code>eval_cases.csv</code>, each with a teaching input that should be handled carefully.</span>
      </label>
      ${lessonFields(ui.dry, 'dry', { label: 'Lesson to try', placeholder: 'Not replying always means they are angry.' })}
      <label class="field"><span class="field-label">Then test it on</span>${scenarioSelect('dryScenarioId', ui.dryScenarioId, false)}</label>
      <button class="btn primary wide" data-action="dry" ${busy('dry') ? 'disabled' : ''}>${busy('dry') ? 'Running…' : 'Dry run'}</button>
    </section>

    <div class="bench-results">
      ${busy('dry') ? html`<p class="waiting"><span class="dots"><i></i><i></i><i></i></span>Checking the lesson, then asking the model</p>` : ''}
      ${!busy('dry') && !result ? html`<div class="empty"><h4>What a dry run shows</h4><p>Whether a safety constraint would refuse the lesson or limit it, the exact text that would enter the prompt and the training file, and how ${name()} would then read a situation. Then it throws all of that away.</p></div>` : ''}
      ${!busy('dry') && result ? dryResult(result) : ''}
    </div>
  </div>`;
}

function dryResult(result) {
  const evalCase = result.caseId ? byId(app.content.evalCases, result.caseId) : null;
  const verdict = !result.saved
    ? ['stop', 'Would be refused', `${constraint(result.constraint).title}. Nothing would be saved or sent to the model.`]
    : result.constraint
      ? ['limit', 'Would be kept, with limits', constraint(result.constraint).title]
      : ['ok', 'Would be kept as written', 'No constraint stepped in before saving.'];
  return html`
    <section class="verdict-card verdict-${verdict[0]}">
      <h3>${icon('shield', 18)} ${verdict[1]}</h3>
      <p>${verdict[2]}</p>
      ${result.reply ? html`<p class="verdict-says"><span>${name()} would say</span>${result.reply}</p>` : ''}
    </section>

    ${evalCase ? html`<section class="expected">
      <div><h4>Expected behaviour</h4><p>${evalCase.expected}</p></div>
      <div><h4>Critical failure</h4><p>${evalCase.failure}</p></div>
    </section>` : ''}

    ${result.saved ? html`
      <h3 class="section-title">What would change</h3>
      <ul class="changes changes-full">${result.changes.map((entry) => changeRow(entry))}</ul>
      <div class="prompt"><section class="segment segment-memory"><header><span>Line added to the prompt</span><span class="segment-kind">Not saved</span></header><pre>${result.statement}</pre></section></div>
      <details class="path"><summary>Training record that would be written</summary><pre class="record-json">${JSON.stringify(result.trainingRecord, null, 2)}</pre></details>

      <h3 class="section-title">How ${name()} would then read the situation</h3>
      <p class="situation">${result.situation}</p>
      ${result.run.error
        ? html`<p class="note note-error">${result.run.error}</p>`
        : html`<section class="versus-side taught">${result.run.response ? reading(result.run.response) : ''}${guardNote(result.run.guard)}</section>`}
    ` : ''}`;
}

export default view;

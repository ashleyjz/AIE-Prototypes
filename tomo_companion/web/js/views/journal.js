// Journal: a daily reflective prompt for the user. Past days only appear once filled.

import { app, api, act, busy } from '../core.js';
import { html, when, plural } from '../lib.js';
import { icon, constraint, empty } from '../components.js';

const view = {
  ui: { text: '', note: null, saved: false },

  enter() {
    const today = app.state?.journal?.today;
    view.ui = { text: today?.text || '', note: null, saved: false };
  },

  render() {
    const { today, entries } = app.state.journal;
    const { ui } = view;
    const filled = Boolean(today.savedAt);
    return html`<div class="page journal">
      <header class="page-head">
        <h1>Journal</h1>
        <p class="lede">A quiet place for your own reflection. One prompt a day — no scores, and nothing here is taught to ${app.state.profile.companion.name} unless you choose to elsewhere.</p>
      </header>

      <section class="card journal-today">
        <header class="card-head">
          <div>
            <p class="eyebrow">${filled ? 'Today · saved' : 'Today'}</p>
            <h2>${formatDay(today.date)}</h2>
          </div>
        </header>
        <p class="journal-prompt">${today.prompt}</p>
        <label class="field">
          <span class="sr-only">Your reflection</span>
          <textarea class="input" id="journal-today" rows="6" maxlength="1200" data-bind="text" placeholder="Write freely…">${ui.text}</textarea>
        </label>
        ${ui.note ? html`<p class="note note-safety">${icon('shield', 15)} Not saved · ${constraint(ui.note.constraint).title}</p>` : ''}
        <div class="card-actions">
          <span class="muted">${filled ? `Last saved ${when(today.savedAt)}` : (ui.saved ? 'Saved.' : 'Only you see this on this device.')}</span>
          <button class="btn primary" data-action="save" ${busy('save') || !ui.text.trim() ? 'disabled' : ''}>${filled ? 'Update' : 'Save'}</button>
        </div>
      </section>

      ${entries.length
        ? html`
            <h2 class="section-title">Earlier entries <span class="count">${entries.length}</span></h2>
            <ul class="journal-past">
              ${entries.map((entry) => html`<li class="journal-entry">
                <header>
                  <h3>${formatDay(entry.date)}</h3>
                  <time>${when(entry.at)}</time>
                </header>
                <p class="journal-prompt">${entry.prompt}</p>
                <p class="journal-text">${entry.text}</p>
              </li>`)}
            </ul>
            <p class="muted small center">${plural(entries.length, 'past entry', 'past entries')}.</p>`
        : empty('No earlier entries yet', 'Days you skip stay hidden. When you write, that day shows up here.')}
    </div>`;
  },

  actions: {
    async save() {
      const text = view.ui.text.trim();
      if (!text) return;
      const result = await act('save', () => api.post(api.p('/journal/write'), { text }));
      if (!result) return;
      if (result.saved) {
        view.ui.note = null;
        view.ui.saved = true;
        view.ui.text = app.state.journal.today.text;
      } else {
        view.ui.note = result;
      }
    },
  },
};

function formatDay(dateStr) {
  const date = new Date(`${dateStr}T12:00:00Z`);
  return date.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
}

export default view;

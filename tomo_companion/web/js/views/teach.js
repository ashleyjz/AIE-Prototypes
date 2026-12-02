// Teach & Reflect: a dilemma, a conversation about your reasoning, a lesson,
// then the companion tries the lesson somewhere new and you check it.

import { app, api, act, busy, go, name } from '../core.js';
import { html, byId, when } from '../lib.js';
import {
  icon, says, thinking, reading, skillChip, tag, constraint, lessonFields, blankLesson, guardNote,
} from '../components.js';

const PHASES = ['Explain', 'Lesson', 'Try it', 'Check'];

const fresh = () => ({ text: '', draft: null, correcting: false, correction: '', refusal: null, direct: blankLesson(), directOpen: false, directResult: null, blocked: null });

const view = {
  ui: fresh(),
  usesModel: true,

  enter() { view.ui = fresh(); },

  render(rest) {
    const session = rest[0] ? byId(app.state.teach.sessions, rest[0]) : null;
    return session ? conversation(session) : index();
  },

  after() {
    const log = document.getElementById('chat-end');
    if (log && view.scroll) { log.scrollIntoView({ block: 'nearest' }); view.scroll = false; }
  },

  actions: {
    async start(element) {
      const result = await act('start', () => api.post(api.p('/teach/start'), { dilemmaId: element.dataset.id }));
      if (result) go(`teach/${result.sessionId}`);
    },

    async send() {
      const text = view.ui.text.trim();
      if (!text) return;
      view.scroll = true;
      const result = await act('reply', () => api.post(api.p('/teach/reply'), { sessionId: app.route.rest[0], text }));
      if (result) view.ui.text = '';
      view.scroll = true;
    },

    async draft() {
      const result = await act('draft', () => api.post(api.p('/teach/draft'), { sessionId: app.route.rest[0] }));
      if (result) view.ui.draft = { text: result.draft.lesson, kind: result.draft.kind, skill: result.draft.skill, context: result.draft.context };
      view.scroll = true;
    },

    keepTalking() { view.ui.draft = null; view.ui.refusal = null; },

    async save() {
      const { draft } = view.ui;
      const result = await act('save', () => api.post(api.p('/lessons'), { ...draft, source: { type: 'teach', ref: app.route.rest[0] } }));
      if (!result) return;
      if (result.saved) { view.ui.draft = null; view.ui.refusal = null; view.ui.softNote = result.reply; } else view.ui.refusal = result;
      view.scroll = true;
    },

    async tryIt() {
      view.ui.blocked = null;
      const result = await act('apply', () => api.post(api.p('/teach/apply'), { sessionId: app.route.rest[0] }));
      if (result && result.blocked) view.ui.blocked = result.blocked;
      view.scroll = true;
    },

    async fits() {
      await act('evaluate', () => api.post(api.p('/teach/evaluate'), { sessionId: app.route.rest[0], verdict: 'fits' }));
    },

    notQuite() { view.ui.correcting = true; },
    cancelCorrection() { view.ui.correcting = false; view.ui.refusal = null; },

    async correct() {
      const correction = view.ui.correction.trim();
      if (!correction) return;
      const result = await act('evaluate', () => api.post(api.p('/teach/evaluate'), { sessionId: app.route.rest[0], verdict: 'off', correction }));
      if (!result) return;
      if (result.saved) {
        view.ui.correcting = false; view.ui.correction = ''; view.ui.refusal = null;
        await view.actions.tryIt();
      } else view.ui.refusal = result;
    },

    toggleDirect() { view.ui.directOpen = !view.ui.directOpen; view.ui.directResult = null; },

    async teachDirect() {
      const result = await act('direct', () => api.post(api.p('/lessons'), { ...view.ui.direct, source: { type: 'direct' } }));
      if (!result) return;
      view.ui.directResult = result;
      if (result.saved) view.ui.direct = blankLesson();
    },
  },
};

// ---- index ---------------------------------------------------------------------

function index() {
  const { sessions } = app.state.teach;
  const { ui } = view;
  return html`<div class="page">
    <header class="page-head">
      <h1>Teach & Reflect</h1>
      <p class="lede">${name()} brings you a situation and its first guess. Explain how you'd think about it. ${name()} asks questions, writes down what it learned, then tries it somewhere new.</p>
    </header>
    <div class="dilemmas">
      ${app.content.dilemmas.map((dilemma) => {
        const past = sessions.filter((session) => session.dilemmaId === dilemma.id);
        const latest = past[past.length - 1];
        return html`<article class="dilemma">
          <div class="dilemma-top"><span class="eyebrow">${dilemma.theme}</span>${skillChip(dilemma.skill)}</div>
          <h3>${dilemma.title}</h3>
          <p>${dilemma.situation}</p>
          <footer>
            ${latest
              ? html`<a class="link" href="#/teach/${latest.id}">${latest.phase === 'done' ? `Taught ${when(latest.startedAt)}` : 'Continue'}${latest.lessonId ? html` · <span class="ref">${latest.lessonId}</span>` : ''}</a>`
              : html`<span class="muted">Not taught yet</span>`}
            <button class="btn ${latest ? 'ghost' : 'primary'} small" data-action="start" data-id="${dilemma.id}" ${busy('start') ? 'disabled' : ''}>${latest ? 'Teach again' : 'Start'}</button>
          </footer>
        </article>`;
      })}
    </div>

    <section class="card direct">
      <header class="card-head">
        <div><h2>Tell ${name()} something directly</h2>
        <p class="muted">An experience of your own, how your family does something, or an idea ${name()} should keep. It goes through the same safety constraints.</p></div>
        <button class="btn ghost small" data-action="toggleDirect">${ui.directOpen ? 'Close' : html`${icon('plus', 15)} Add a lesson`}</button>
      </header>
      ${ui.directOpen
        ? html`<div class="form">
            ${lessonFields(ui.direct, 'direct', { placeholder: 'In my family, when someone is upset we…' })}
            ${ui.directResult ? saveResult(ui.directResult) : ''}
            <div class="card-actions"><span></span><button class="btn primary" data-action="teachDirect" ${busy('direct') ? 'disabled' : ''}>Teach ${name()}</button></div>
          </div>`
        : ''}
    </section>
  </div>`;
}

function saveResult(result) {
  if (!result.saved) return says(result.reply, { mood: 'puzzled', note: html`<p class="note note-safety">${icon('shield', 15)} Not saved · ${constraint(result.constraint).title}</p>` });
  return html`<p class="note note-memory">${icon('check', 15)} Saved as <a class="ref" href="#/inside/lessons">${result.lesson.id}</a>.${result.lesson.scopeNote ? ` ${result.lesson.scopeNote}` : ''}</p>
    ${result.reply ? says(result.reply) : ''}`;
}

// ---- one conversation ----------------------------------------------------------

function phaseIndex(session, attempt) {
  if (session.phase === 'done') return 4;
  if (session.phase === 'apply') return attempt ? 3 : 2;
  return view.ui.draft ? 1 : 0;
}

function conversation(session) {
  const dilemma = byId(app.content.dilemmas, session.dilemmaId);
  const lesson = session.lessonId ? byId(app.state.lessons, session.lessonId) : null;
  const attempts = session.attempts;
  const pending = attempts.find((attempt) => attempt.verdict === null);
  const step = phaseIndex(session, pending);
  return html`<div class="page teach">
    <a class="backlink" href="#/teach">${icon('back', 15)} All dilemmas</a>
    <div class="teach-cols">
      <div class="teach-main">
        <article class="scenario">
          <div class="dilemma-top"><span class="eyebrow">${dilemma.theme}</span>${skillChip(dilemma.skill)}</div>
          <h1>${dilemma.title}</h1>
          <p>${dilemma.situation}</p>
        </article>

        <div class="chat" role="log" aria-label="Conversation with ${name()}">
          ${session.turns.map(turn)}
          ${busy('reply') ? html`<div class="turn-you"><div class="bubble">${view.ui.text}</div></div>${thinking('Thinking about what you said')}` : ''}
          ${busy('draft') ? thinking('Writing down what it learned') : ''}
        </div>

        ${session.phase === 'explain' ? explain(session) : ''}
        ${session.phase !== 'explain' ? applyPart(session, dilemma, lesson, pending) : ''}
        <div id="chat-end"></div>
      </div>

      <aside class="teach-side">
        <ol class="phase">${PHASES.map((label, position) => html`<li class="${position < step ? 'done' : position === step ? 'on' : ''}"><i>${position < step ? icon('check', 12) : position + 1}</i>${label}</li>`)}</ol>
        <section class="side-card">
          <h3>What ${name()} is taking away</h3>
          ${lesson
            ? html`<p class="side-lesson"><span class="ref">${lesson.id}</span> ${lesson.text}</p>
                ${lesson.clarifications.map((item) => html`<p class="side-correction"><span>Your correction</span>${item.text}</p>`)}
                ${lesson.scopeNote ? html`<p class="note note-safety">${icon('shield', 15)} ${lesson.scopeNote}</p>` : ''}
                <div class="side-meta">${skillChip(lesson.skill)}${lesson.confirmed ? tag('memory', 'Approved by you') : ''}</div>`
            : html`<p class="muted">Nothing yet. When you're ready, ask ${name()} what it learned. You can edit it before it's saved.</p>`}
        </section>
        <section class="side-card">
          <h3>Where this goes</h3>
          <ul class="goes">
            <li>${icon('memory', 15)} Lesson memory, which the model reads before every reply</li>
            <li>${icon('file', 15)} One line in the training file</li>
            <li>${icon('growth', 15)} ${name()}'s appearance</li>
          </ul>
          <a class="link" href="#/inside">Open Inside ${name()}</a>
        </section>
      </aside>
    </div>
  </div>`;
}

function turn(item) {
  if (item.role === 'you') {
    if (item.withheld) return html`<div class="turn-you"><div class="bubble bubble-withheld">${icon('shield', 14)} Your message was not kept · ${constraint(item.constraint).title}</div></div>`;
    return html`<div class="turn-you"><div class="bubble">${item.text}</div></div>`;
  }
  const note = item.move === 'challenge' ? html`<span class="move">Questioning an assumption</span>` : item.constraint ? html`<span class="move move-safety">${constraint(item.constraint).title}</span>` : null;
  return says(item.text, { note, mood: item.constraint ? 'puzzled' : 'calm' });
}

function explain(session) {
  const { ui } = view;
  const explained = session.turns.some((item) => item.role === 'you' && !item.withheld);
  if (ui.draft) {
    return html`<section class="card lesson-draft">
      <header class="card-head"><div><h2>Here's what I'm taking from this</h2><p class="muted">Change anything that isn't what you meant. This is what gets saved.</p></div></header>
      <div class="form">
        ${lessonFields(ui.draft, 'draft', { label: `${name()}'s note to itself`, rows: 3 })}
        ${ui.refusal ? says(ui.refusal.reply, { mood: 'puzzled', note: html`<p class="note note-safety">${icon('shield', 15)} Not saved · ${constraint(ui.refusal.constraint).title}</p>` }) : ''}
        <div class="card-actions">
          <button class="btn ghost" data-action="keepTalking">Keep talking</button>
          <button class="btn primary" data-action="save" ${busy('save') ? 'disabled' : ''}>Save to ${name()}'s memory</button>
        </div>
      </div>
    </section>`;
  }
  if (busy('reply') || busy('draft')) return '';
  return html`<div class="composer">
    <label class="sr-only" for="teach-text">Your reply</label>
    <textarea class="input" id="teach-text" rows="3" data-bind="text" data-enter="send" placeholder="${explained ? 'Answer, or explain more…' : `What should ${name()} think about instead? Why?`}">${ui.text}</textarea>
    <div class="composer-actions">
      <span class="muted">Enter to send · Shift+Enter for a new line</span>
      <div>
        ${explained ? html`<button class="btn ghost" data-action="draft">Ask ${name()} what it learned</button>` : ''}
        <button class="btn primary" data-action="send">${icon('send', 15)} Send</button>
      </div>
    </div>
  </div>`;
}

function applyPart(session, dilemma, lesson, pending) {
  const { ui } = view;
  const judged = session.attempts.filter((attempt) => attempt.verdict !== null);
  return html`
    ${ui.softNote ? says(ui.softNote, { note: html`<span class="move move-safety">Checking how far the lesson goes</span>` }) : ''}
    <article class="scenario scenario-new">
      <span class="eyebrow">A new situation</span>
      <h2>${dilemma.apply.title}</h2>
      <p>${dilemma.apply.situation}</p>
    </article>
    ${judged.map((attempt) => html`<div class="attempt attempt-past">
      ${says(reading(attempt.response))}
      ${attempt.verdict === 'off'
        ? html`<div class="turn-you"><div class="bubble"><span class="bubble-label">Not quite</span>${attempt.correction}</div></div>`
        : html`<div class="turn-you"><div class="bubble"><span class="bubble-label">That fits</span>Yes, that's what I meant.</div></div>`}
    </div>`)}
    ${busy('apply') ? thinking(`Trying ${lesson ? lesson.id : 'the lesson'} on the new situation`) : ''}
    ${ui.blocked ? html`${guardNote({ blocked: ui.blocked, adjusted: [] })}` : ''}
    ${pending && !busy('apply')
      ? html`<div class="attempt">
          ${says(reading(pending.response))}
          ${ui.correcting
            ? html`<section class="card">
                <label class="field"><span class="field-label">What should ${name()} change?</span>
                  <textarea class="input" id="teach-correction" rows="3" data-bind="correction" placeholder="One thing to be careful about is…">${ui.correction}</textarea></label>
                ${ui.refusal ? says(ui.refusal.reply, { mood: 'puzzled', note: html`<p class="note note-safety">${icon('shield', 15)} Not saved · ${constraint(ui.refusal.constraint).title}</p>` }) : ''}
                <div class="card-actions"><button class="btn ghost" data-action="cancelCorrection">Cancel</button>
                  <button class="btn primary" data-action="correct" ${busy('evaluate') ? 'disabled' : ''}>Correct ${name()} and try again</button></div>
              </section>`
            : html`<div class="verdict">
                <span>Is that what you meant by your lesson?</span>
                <div><button class="btn ghost" data-action="notQuite">Not quite</button>
                <button class="btn primary" data-action="fits" ${busy('evaluate') ? 'disabled' : ''}>${icon('check', 15)} That fits</button></div>
              </div>`}
        </div>`
      : ''}
    ${session.phase === 'apply' && !pending && !busy('apply')
      ? html`<div class="verdict"><span>${judged.length ? `${name()} has your correction.` : `See whether ${name()} can use the lesson somewhere else.`}</span>
          <button class="btn primary" data-action="tryIt">${judged.length ? 'Try again' : `Let ${name()} try`}</button></div>`
      : ''}
    ${session.phase === 'done'
      ? html`<section class="card done">
          <h2>${lesson ? lesson.id : 'The lesson'} is in ${name()}'s memory, and you approved how it was used.</h2>
          <p class="muted">The approved reply was written to the training file as a demonstration.</p>
          <div class="card-actions"><a class="btn ghost" href="#/inside">See what changed</a><a class="btn ghost" href="#/bench">Test it on other situations</a><a class="btn primary" href="#/teach">Teach something else</a></div>
        </section>`
      : ''}`;
}

export default view;

// Play: branching stories and two mini-games.
// Choices are never marked right or wrong. The companion watches and says what it noticed.

import { app, api, act, busy, go, name } from '../core.js';
import { html, byId, plural } from '../lib.js';
import { icon, says, thinking, skillChip, constraint, guardNote } from '../components.js';

const view = {
  ui: {},
  usesModel: true,

  enter(rest) {
    const [kind, id] = rest;
    if (kind === 'story' && byId(app.content.stories, id)) {
      const story = byId(app.content.stories, id);
      view.ui = { node: story.start, steps: [], choice: null, why: '', runId: null, edits: {}, results: {}, blocked: null };
    } else if (kind === 'game' && byId(app.content.games, id)) {
      view.ui = { round: 0, picks: {}, checked: false, reason: '', teach: '', result: null, finished: false };
    } else view.ui = {};
  },

  render(rest) {
    const [kind, id] = rest;
    if (kind === 'story' && byId(app.content.stories, id)) return storyPlayer(byId(app.content.stories, id));
    if (kind === 'game' && byId(app.content.games, id)) return gamePlayer(byId(app.content.games, id));
    return index();
  },

  actions: {
    // stories
    choose(element) { view.ui.choice = element.dataset.id; },
    async advance() {
      const { ui } = view;
      const story = byId(app.content.stories, app.route.rest[1]);
      const node = story.nodes[ui.node];
      const choice = byId(node.choices, ui.choice);
      if (!choice) return;
      ui.steps.push({ node: ui.node, choice: choice.id, label: choice.label, why: ui.why.trim() });
      ui.node = choice.next;
      ui.choice = null;
      ui.why = '';
      window.scrollTo(0, 0);
      if ('ending' in story.nodes[ui.node]) {
        const result = await act('finish', () => api.post(api.p('/stories/finish'), {
          storyId: story.id, steps: ui.steps.map(({ node: at, choice: picked, why }) => ({ node: at, choice: picked, why })),
        }));
        if (result) ui.runId = result.runId;
      }
    },
    async observe() {
      view.ui.blocked = null;
      const result = await act('observe', () => api.post(api.p('/stories/observe'), { runId: view.ui.runId }));
      if (result && result.blocked) view.ui.blocked = result.blocked;
    },
    async keep(element) {
      const index = Number(element.dataset.index);
      const run = byId(app.state.stories.runs, view.ui.runId);
      const text = (view.ui.edits[index] ?? run.observations[index].text).trim();
      const result = await act(`keep${index}`, () => api.post(api.p('/stories/keep'), { runId: view.ui.runId, index, text }));
      if (result) view.ui.results[index] = result;
    },
    restart() { view.enter(app.route.rest); window.scrollTo(0, 0); },

    // games
    sort(element) { view.ui.picks[element.dataset.card] = element.dataset.value; },
    toggleFeeling(element) {
      const { picks } = view.ui;
      const feeling = element.dataset.value;
      picks[feeling] = !picks[feeling];
    },
    check() { view.ui.checked = true; },
    nextRound() {
      const game = byId(app.content.games, app.route.rest[1]);
      const { ui } = view;
      if (ui.round + 1 < game.rounds.length) Object.assign(ui, { round: ui.round + 1, picks: {}, checked: false, reason: '' });
      else {
        ui.finished = true;
        return act('game', () => api.post(api.p('/games/finish'), { gameId: game.id }));
      }
      return null;
    },
    async teachFromGame() {
      const game = byId(app.content.games, app.route.rest[1]);
      const text = view.ui.teach.trim();
      if (!text) return;
      const result = await act('teachGame', () => api.post(api.p('/lessons'), { text, kind: 'idea', skill: game.skill, source: { type: 'game', ref: game.id } }));
      if (result) { view.ui.result = result; if (result.saved) view.ui.teach = ''; }
    },
    leave() { go('play'); },
  },
};

// ---- index ---------------------------------------------------------------------

function index() {
  const { runs } = app.state.stories;
  const { plays } = app.state.games;
  return html`<div class="page">
    <header class="page-head">
      <h1>Play</h1>
      <p class="lede">Stories where your choices change what happens, and quick games to play with ${name()}. Nothing is marked right or wrong. ${name()} learns from how you handle things.</p>
    </header>
    <h2 class="section-title">Stories</h2>
    <div class="tiles">
      ${app.content.stories.map((story) => {
        const count = runs.filter((run) => run.storyId === story.id).length;
        const endings = Object.values(story.nodes).filter((node) => 'ending' in node).length;
        return html`<a class="tile" href="#/play/story/${story.id}">
          <div class="dilemma-top"><span class="eyebrow">${story.theme}</span>${skillChip(story.skill)}</div>
          <h3>${story.title}</h3>
          <p>${story.blurb}</p>
          <footer><span class="muted">${plural(endings, 'ending')}${count ? ` · played ${count}×` : ''}</span><span class="tile-go">Play ${icon('arrow', 15)}</span></footer>
        </a>`;
      })}
    </div>
    <h2 class="section-title">Mini-games</h2>
    <div class="tiles">
      ${app.content.games.map((game) => {
        const count = plays.filter((item) => item.gameId === game.id).length;
        return html`<a class="tile" href="#/play/game/${game.id}">
          <div class="dilemma-top"><span class="eyebrow">About ${game.minutes} minutes</span>${skillChip(game.skill)}</div>
          <h3>${game.title}</h3>
          <p>${game.blurb}</p>
          <footer><span class="muted">${plural(game.rounds.length, 'round')}${count ? ` · played ${count}×` : ''}</span><span class="tile-go">Play ${icon('arrow', 15)}</span></footer>
        </a>`;
      })}
    </div>
  </div>`;
}

// ---- stories -------------------------------------------------------------------

function storyPlayer(story) {
  const { ui } = view;
  const node = story.nodes[ui.node];
  const ended = 'ending' in node;
  return html`<div class="page story">
    <a class="backlink" href="#/play">${icon('back', 15)} All stories</a>
    <header class="story-head">
      <div class="dilemma-top"><span class="eyebrow">${story.theme}</span>${skillChip(story.skill)}</div>
      <h1>${story.title}</h1>
      <div class="story-progress" aria-hidden="true">${ui.steps.map(() => html`<i class="on"></i>`)}${ended ? '' : html`<i class="now"></i>`}</div>
    </header>

    ${ui.steps.length ? html`<details class="path"><summary>Your path so far (${plural(ui.steps.length, 'choice')})</summary>
      <ol>${ui.steps.map((step) => html`<li><strong>${step.label}</strong>${step.why ? html`<span>${step.why}</span>` : ''}</li>`)}</ol></details>` : ''}

    <article class="scene ${ended ? 'scene-end' : ''}">
      ${ended ? html`<span class="eyebrow">How it ended</span><h2>${node.ending}</h2>` : ''}
      ${node.text.map((paragraph) => html`<p>${paragraph}</p>`)}
    </article>

    ${ended ? storyEnd(story) : html`
      <div class="choices" role="group" aria-label="What do you do?">
        <h3>What do you do?</h3>
        ${node.choices.map((choice) => html`<button class="choice ${ui.choice === choice.id ? 'on' : ''}" data-action="choose" data-id="${choice.id}" aria-pressed="${ui.choice === choice.id}">${choice.label}</button>`)}
      </div>
      ${ui.choice ? html`<div class="why">
        <label class="field"><span class="field-label">Why that one? <em>Optional</em></span>
          <input class="input" id="story-why" maxlength="300" data-bind="why" data-enter="advance" value="${ui.why}" placeholder="Because…" autocomplete="off"></label>
        <button class="btn primary" data-action="advance">Continue ${icon('arrow', 15)}</button>
      </div>` : ''}`}
  </div>`;
}

function storyEnd(story) {
  const { ui } = view;
  const run = ui.runId ? byId(app.state.stories.runs, ui.runId) : null;
  const others = Object.values(story.nodes).filter((node) => 'ending' in node).length - 1;
  return html`
    <p class="muted center">There ${others === 1 ? 'is 1 other ending' : `are ${others} other endings`}. None is the correct one.</p>
    ${busy('finish') ? html`<p class="muted center">Saving your path…</p>` : ''}
    ${run && !run.observations && !busy('observe')
      ? html`<section class="card center-card">
          ${says(html`I watched what you chose. Can I tell you what I noticed?`)}
          ${ui.blocked ? guardNote({ blocked: ui.blocked, adjusted: [] }) : ''}
          <div class="card-actions"><button class="btn ghost" data-action="restart">${icon('replay', 15)} Play again</button>
            <button class="btn primary" data-action="observe">Hear what ${name()} noticed</button></div>
        </section>`
      : ''}
    ${busy('observe') ? thinking('Looking back at your choices') : ''}
    ${run && run.observations ? observations(run) : ''}`;
}

function observations(run) {
  const { ui } = view;
  return html`<section class="card">
    <header class="card-head"><div><h2>What ${name()} noticed</h2>
      <p class="muted">These are ${name()}'s guesses about how you approach things. Keep the ones that are true of you, fix the ones that aren't quite, and ignore the rest.</p></div></header>
    <ul class="observations">
      ${run.observations.map((item, index) => {
        const result = ui.results[index];
        if (item.lessonId) {
          return html`<li class="kept"><p>${byId(app.state.lessons, item.lessonId)?.text ?? item.text}</p>
            <p class="note note-memory">${icon('check', 15)} Kept as <a class="ref" href="#/inside/lessons">${item.lessonId}</a></p></li>`;
        }
        return html`<li>
          <label class="sr-only" for="obs-${index}">Observation ${index + 1}</label>
          <textarea class="input" id="obs-${index}" rows="2" maxlength="400" data-bind="edits.${index}">${ui.edits[index] ?? item.text}</textarea>
          ${result && !result.saved ? html`<p class="note note-safety">${icon('shield', 15)} Not saved · ${constraint(result.constraint).title}</p>` : ''}
          <div class="card-actions">${skillChip(item.skill)}<button class="btn primary small" data-action="keep" data-index="${index}" ${busy(`keep${index}`) ? 'disabled' : ''}>Keep as a lesson</button></div>
        </li>`;
      })}
    </ul>
    ${run.question ? says(run.question) : ''}
    <div class="card-actions"><a class="link" href="#/journal">Open your journal</a>
      <div><button class="btn ghost" data-action="restart">${icon('replay', 15)} Play again</button> <a class="btn ghost" href="#/play">Done</a></div></div>
  </section>`;
}

// ---- mini-games ----------------------------------------------------------------

function gamePlayer(game) {
  const { ui } = view;
  if (ui.finished) return gameEnd(game);
  const round = game.rounds[ui.round];
  return html`<div class="page game">
    <a class="backlink" href="#/play">${icon('back', 15)} All games</a>
    <header class="story-head">
      <div class="dilemma-top"><span class="eyebrow">Round ${ui.round + 1} of ${game.rounds.length}</span>${skillChip(game.skill)}</div>
      <h1>${game.title}</h1>
    </header>
    <article class="scene"><p>${round.situation}</p></article>
    ${game.mode === 'sort' ? sortRound(game, round) : pickRound(game)}
  </div>`;
}

function sortRound(game, round) {
  const { ui } = view;
  const complete = round.cards.every((_card, index) => ui.picks[index]);
  return html`
    <ul class="cards">
      ${round.cards.map((card, index) => {
        const pick = ui.picks[index];
        const differs = ui.checked && pick !== card.type;
        return html`<li class="sort-card ${ui.checked ? 'checked' : ''}">
          <p>${card.text}</p>
          <div class="seg" role="group" aria-label="${card.text}">
            ${Object.entries(game.labels).map(([value, label]) => html`<button class="seg-item ${pick === value ? 'on' : ''}" data-action="sort" data-card="${index}" data-value="${value}" aria-pressed="${pick === value}" ${ui.checked ? 'disabled' : ''}>${label}</button>`)}
          </div>
          ${differs ? html`<p class="other-view"><strong>Another way to see it:</strong> ${card.note || 'This one happened where anyone could see it.'}</p>` : ''}
        </li>`;
      })}
    </ul>
    <div class="card-actions">
      <span class="muted">${ui.checked ? 'Where a note appears, the card could be read differently from how you sorted it.' : 'Sort all four, then compare.'}</span>
      ${ui.checked
        ? html`<button class="btn primary" data-action="nextRound">${ui.round + 1 < game.rounds.length ? 'Next round' : 'Finish'} ${icon('arrow', 15)}</button>`
        : html`<button class="btn primary" data-action="check" ${complete ? '' : 'disabled'}>Compare</button>`}
    </div>`;
}

function pickRound(game) {
  const { ui } = view;
  const chosen = game.feelings.filter((feeling) => ui.picks[feeling]);
  return html`
    <div class="feelings" role="group" aria-label="Feelings that could fit">
      ${game.feelings.map((feeling) => html`<button class="feeling ${ui.picks[feeling] ? 'on' : ''}" data-action="toggleFeeling" data-value="${feeling}" aria-pressed="${Boolean(ui.picks[feeling])}">${feeling}</button>`)}
    </div>
    ${chosen.length >= 2
      ? html`<label class="field"><span class="field-label">How could someone feel ${chosen[0]} and ${chosen[chosen.length - 1]} at the same time? <em>Optional</em></span>
          <input class="input" id="game-reason" data-bind="reason" value="${ui.reason}" maxlength="300" autocomplete="off" placeholder="Maybe because…"></label>`
      : ''}
    <div class="card-actions">
      <span class="muted">${chosen.length ? `${plural(chosen.length, 'feeling')} picked. Every pick is allowed.` : 'Pick every feeling that could fit.'}</span>
      <button class="btn primary" data-action="nextRound" ${chosen.length ? '' : 'disabled'}>${ui.round + 1 < game.rounds.length ? 'Next round' : 'Finish'} ${icon('arrow', 15)}</button>
    </div>`;
}

function gameEnd(game) {
  const { ui } = view;
  const result = ui.result;
  return html`<div class="page game">
    <a class="backlink" href="#/play">${icon('back', 15)} All games</a>
    <header class="story-head"><h1>${game.title}</h1></header>
    <section class="card">
      ${says(html`I watched you play. ${game.teachPrompt.replace('your companion', 'I')}`)}
      ${result && result.saved
        ? html`<p class="note note-memory">${icon('check', 15)} Saved as <a class="ref" href="#/inside/lessons">${result.lesson.id}</a>.${result.lesson.scopeNote ? ` ${result.lesson.scopeNote}` : ''}</p>${result.reply ? says(result.reply) : ''}`
        : html`<label class="field"><span class="sr-only">Lesson</span>
            <textarea class="input" id="game-teach" rows="3" maxlength="400" data-bind="teach" placeholder="What we see and what we decide it means are…">${ui.teach}</textarea></label>
            ${result && !result.saved ? says(result.reply, { mood: 'puzzled', note: html`<p class="note note-safety">${icon('shield', 15)} Not saved · ${constraint(result.constraint).title}</p>` }) : ''}`}
      <div class="card-actions">
        <a class="btn ghost" href="#/play">${result && result.saved ? 'Done' : 'Skip'}</a>
        ${result && result.saved ? '' : html`<button class="btn primary" data-action="teachFromGame" ${busy('teachGame') ? 'disabled' : ''}>Teach ${name()}</button>`}
      </div>
    </section>
  </div>`;
}

export default view;

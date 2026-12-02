// The world: the companion meets other characters and other people's companions.
// You watch, and step in when it misreads someone.

import { app, api, act, busy, name } from '../core.js';
import { html, raw, byId, when } from '../lib.js';
import { companion, icon, tag, constraint, guardNote, empty, lessonText } from '../components.js';

const SPOTS = { garden: [17, 70], workshop: [41, 52], bench: [63, 74], pond: [85, 56] };
const HOMES = { oli: 'garden', bex: 'workshop', juno: 'bench', sol: 'pond' };
const EFFECT = { closer: ['growth', 'Closer'], same: ['plain', 'No change'], strained: ['safety', 'Strained'] };
const KIND = { pair: 'One to one', group: 'Group', mediate: 'Helping two others', companion: 'Another companion', visit: 'A visit' };

const view = {
  ui: { stepIn: null, text: '', refusal: null, blocked: null, pick: '' },
  usesModel: true,

  enter() { view.ui = { stepIn: null, text: '', refusal: null, blocked: null, pick: '' }; },

  render() {
    const { world, stage } = app.state;
    const latest = world.events[0];
    const open = world.events.filter((event) => event.misread && !event.resolution && event.encounterId).length;
    return html`<div class="page world">
      <header class="page-head with-actions">
        <div><h1>The world</h1>
          <p class="lede">${name()} meets others here and acts on what you've taught it. When it misreads someone, step in: what you say becomes a lesson, and the scene plays again.</p></div>
        <div class="head-actions">
          <select class="input" data-bind="pick" aria-label="Choose a scene">
            <option value="">Any scene</option>
            ${app.content.world.encounters.map((item) => html`<option value="${item.id}" ${world.available.includes(item.id) ? '' : 'disabled'} ${view.ui.pick === item.id ? 'selected' : ''}>${item.title} · ${KIND[item.kind]}${world.available.includes(item.id) ? '' : ' (locked)'}</option>`)}
          </select>
          <button class="btn primary" data-action="wander" ${busy('step') ? 'disabled' : ''}>${busy('step') ? 'Something is happening…' : `Send ${name()} out`}</button>
        </div>
      </header>

      ${scene(latest)}
      ${view.ui.blocked ? guardNote({ blocked: view.ui.blocked, adjusted: [] }) : ''}

      <div class="cols world-cols">
        <div class="col">
          <h2 class="section-title">What happened ${open ? tag('safety', `${open} to look at`) : ''}</h2>
          ${world.events.length
            ? html`<ol class="events">${world.events.map(eventCard)}</ol>`
            : empty('Nothing has happened yet', `Send ${name()} out. With no lessons, it takes everything at face value, so expect a few misreadings.`)}
        </div>
        <div class="col col-narrow">
          ${relationships()}
          ${others()}
          <section class="card">
            <header class="card-head"><h2>Scenes</h2></header>
            <ul class="tiers">
              <li class="on"><strong>One to one</strong><span>Open from the start</span></li>
              <li class="${stage.index >= 2 ? 'on' : ''}"><strong>Group scenes</strong><span>${stage.index >= 2 ? 'Open' : 'Opens at Explorer'}</span></li>
              <li class="${stage.index >= 3 ? 'on' : ''}"><strong>Helping two others</strong><span>${stage.index >= 3 ? 'Open' : 'Opens at Companion'}</span></li>
            </ul>
          </section>
        </div>
      </div>
    </div>`;
  },

  actions: {
    async wander() {
      view.ui.blocked = null;
      const body = view.ui.pick ? { encounterId: view.ui.pick } : {};
      const result = await act('step', () => api.post(api.p('/world/step'), body));
      if (result && result.blocked) view.ui.blocked = result.blocked;
    },
    async meet(element) {
      view.ui.blocked = null;
      const result = await act('step', () => api.post(api.p('/world/step'), { companionId: element.dataset.id }));
      if (result && result.blocked) view.ui.blocked = result.blocked;
    },
    stepIn(element) { Object.assign(view.ui, { stepIn: element.dataset.id, text: '', refusal: null }); },
    cancel() { view.ui.stepIn = null; view.ui.refusal = null; },
    async teach() {
      const text = view.ui.text.trim();
      if (!text) return;
      const result = await act('intervene', () => api.post(api.p('/world/intervene'), { eventId: view.ui.stepIn, text }));
      if (!result) return;
      if (!result.saved) { view.ui.refusal = result; return; }
      Object.assign(view.ui, { stepIn: null, text: '', refusal: null });
      if (result.modelError) app.error = { message: `The lesson was saved, but the scene couldn't replay: ${result.modelError}` };
    },
    async replay(element) {
      await act(`replay${element.dataset.id}`, () => api.post(api.p('/world/retry'), { eventId: element.dataset.id }));
    },
  },
};

// ---- the scene -------------------------------------------------------------------

function landscape() {
  const sprouts = [0, 1, 2, 3, 4, 5].map((i) => `<path d="M${78 + i * 22} 176 v-9 m0 3 q-6 -1 -6 -7 m6 7 q6 -1 6 -7" stroke="#5E9A55" stroke-width="2.4" fill="none" stroke-linecap="round"/>`).join('');
  return raw(`<svg class="land" viewBox="0 0 800 280" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="800" height="280" fill="#EDF2E3"/>
    <path d="M-20 250 C120 200 250 262 400 226 S660 190 820 232 V300 H-20Z" fill="#E4EBD6"/>
    <path d="M-10 236 C160 196 300 246 430 212 S640 170 810 204" fill="none" stroke="#E9DFC6" stroke-width="20" stroke-linecap="round"/>
    <g><rect x="58" y="150" width="156" height="40" rx="12" fill="#C39C74"/><rect x="58" y="150" width="156" height="40" rx="12" fill="none" stroke="#A47C55" stroke-width="2"/>${sprouts}</g>
    <g stroke="#8C6A4B" stroke-width="5" stroke-linecap="round"><path d="M286 132 v26 M374 132 v26"/><rect x="274" y="118" width="112" height="14" rx="5" fill="#D8B48A" stroke-width="2"/></g>
    <g><path d="M396 150 l14 -62 l14 62" fill="none" stroke="#8C6A4B" stroke-width="4" stroke-linecap="round"/><rect x="392" y="84" width="36" height="30" rx="3" fill="#FFFDF7" stroke="#8C6A4B" stroke-width="2"/><path d="M399 104 q8 -12 13 -3 t9 -6" fill="none" stroke="#D9532B" stroke-width="2.4" stroke-linecap="round"/></g>
    <g stroke="#8C6A4B" stroke-linecap="round"><rect x="466" y="186" width="104" height="11" rx="4" fill="#D8B48A" stroke-width="2"/><rect x="470" y="164" width="96" height="9" rx="4" fill="#D8B48A" stroke-width="2"/><path d="M478 197 v14 M558 197 v14 M480 173 v13 M556 173 v13" stroke-width="4"/></g>
    <ellipse cx="690" cy="160" rx="88" ry="38" fill="#C3DFEA"/><ellipse cx="690" cy="160" rx="88" ry="38" fill="none" stroke="#A5CBDA" stroke-width="2"/>
    <path d="M650 156 q10 -5 20 0 M700 170 q12 -5 24 0" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".8"/>
    <g><rect x="235" y="52" width="7" height="34" rx="3" fill="#8C6A4B"/><circle cx="238" cy="44" r="24" fill="#B9D4A1"/><circle cx="254" cy="54" r="15" fill="#A9C98F"/></g>
    <g><rect x="596" y="46" width="7" height="30" rx="3" fill="#8C6A4B"/><circle cx="600" cy="38" r="21" fill="#B9D4A1"/></g>
  </svg>`);
}

function figure(look, x, y, options = {}) {
  return html`<div class="figure ${options.active ? 'active' : ''} ${options.me ? 'me' : ''}" style="left:${x}%;top:${y}%">
    ${companion(look, { size: options.me ? 84 : 68, still: !options.active, mood: options.mood || 'calm', label: look.name })}
    <span class="figure-name">${look.name}</span>
  </div>`;
}

function scene(latest) {
  const { world, look } = app.state;
  const involved = latest ? latest.characters : [];
  const spot = latest ? SPOTS[latest.place] : null;
  const me = spot ? [spot[0] + 8.5, spot[1] + 12] : [50, 92];
  const mood = latest && latest.misread && !latest.resolution ? 'puzzled' : latest ? 'happy' : 'calm';
  return html`<section class="scene-world" aria-label="The commons">
    ${landscape()}
    ${app.content.world.characters.map((character) => {
      const [x, y] = SPOTS[latest && involved.includes(character.id) ? latest.place : HOMES[character.id]];
      const shift = latest && involved.includes(character.id) && HOMES[character.id] !== latest.place ? -8.5 : 0;
      return figure({ ...character.look, name: character.name }, x + shift, y, { active: involved.includes(character.id) });
    })}
    ${world.others.map((other, index) => {
      const meeting = latest && latest.other && latest.other.id === other.id;
      return figure(other.look, meeting ? me[0] - 12 : 10 + index * 9, meeting ? me[1] : 94, { active: meeting });
    })}
    ${figure({ ...look, name: name() }, me[0], me[1], { me: true, active: true, mood })}
    ${latest ? html`<p class="scene-caption"><strong>${latest.title}</strong> · ${byId(app.content.world.places, latest.place).name}</p>` : ''}
  </section>`;
}

// ---- events ----------------------------------------------------------------------

function speaker(who, event) {
  if (who === 'pip') return name();
  if (who === 'other') return event.other.look.name;
  return (byId(app.content.world.characters, who) || { name: who }).name;
}

function dialogue(lines, event) {
  return html`<ul class="lines">${lines.map((line) => html`<li class="${line.who === 'pip' ? 'mine' : ''}"><span class="line-who">${speaker(line.who, event)}</span><span class="line-says">${line.says}</span></li>`)}</ul>`;
}

function usedRefs(ids) {
  if (!ids.length) return html`<span class="muted small">No lesson used</span>`;
  return html`<span class="muted small">Used</span>${ids.map((id) => html`<a class="ref" href="#/inside/lessons" title="${lessonText(id)}">${id}</a>`)}`;
}

function eventCard(event) {
  const { ui } = view;
  const [effectGroup, effectLabel] = EFFECT[event.effect];
  const canStepIn = event.encounterId && !event.resolution && !event.pending;
  const who = event.characters.map((id) => byId(app.content.world.characters, id).name).join(' and ') || (event.other && event.other.look.name);
  return html`<li class="event ${event.misread && !event.resolution ? 'event-open' : ''}">
    <header>
      <div><span class="eyebrow">${KIND[event.kind]} · ${byId(app.content.world.places, event.place).name}</span><h3>${event.title}</h3></div>
      <time>${when(event.at)}</time>
    </header>
    <p class="event-setup">${event.setup}</p>
    ${event.thought ? html`<p class="thought"><span>${name()} thought</span>${event.thought}</p>` : ''}
    ${dialogue(event.lines, event)}
    <footer class="event-foot">
      <div class="event-tags">${tag(effectGroup, effectLabel)}${event.misread ? tag('safety', event.kind === 'companion' || event.kind === 'visit' ? 'Talked past each other' : `${name()} may have misread ${who}`) : ''}${event.kind === 'visit' ? '' : usedRefs(event.usedLessons)}</div>
      ${canStepIn && ui.stepIn !== event.id ? html`<button class="btn ${event.misread ? 'primary' : 'ghost'} small" data-action="stepIn" data-id="${event.id}">${icon('pause', 14)} Step in</button>` : ''}
    </footer>

    ${ui.stepIn === event.id ? html`<div class="stepin">
      <label class="field"><span class="field-label">What might ${name()} be missing about ${who}'s side?</span>
        <textarea class="input" id="stepin-text" rows="3" maxlength="400" data-bind="text" placeholder="Maybe ${who.split(' ')[0]} … Next time, try …">${ui.text}</textarea>
        <span class="field-hint">This is saved as a lesson, then ${name()} plays the scene again with it.</span></label>
      ${ui.refusal ? html`<p class="note note-safety">${icon('shield', 15)} Not saved · ${constraint(ui.refusal.constraint).title}. ${ui.refusal.reply}</p>` : ''}
      <div class="card-actions"><button class="btn ghost" data-action="cancel">Cancel</button>
        <button class="btn primary" data-action="teach" ${busy('intervene') ? 'disabled' : ''}>${busy('intervene') ? 'Replaying the scene…' : 'Teach and replay'}</button></div>
    </div>` : ''}

    ${event.pending ? html`<div class="resolution">
      <p class="resolution-said"><span>You stepped in</span>${event.pending.text} <a class="ref" href="#/inside/lessons">${event.pending.lessonId}</a></p>
      <button class="btn primary small" data-action="replay" data-id="${event.id}" ${busy(`replay${event.id}`) ? 'disabled' : ''}>${icon('replay', 14)} Replay the scene</button>
    </div>` : ''}

    ${event.resolution ? html`<div class="resolution">
      <p class="resolution-said"><span>You stepped in</span>${event.resolution.said} <a class="ref" href="#/inside/lessons">${event.resolution.lessonId}</a></p>
      ${event.resolution.thought ? html`<p class="thought"><span>${name()} thought, this time</span>${event.resolution.thought}</p>` : ''}
      ${dialogue(event.resolution.lines, event)}
      <div class="event-tags">${tag(EFFECT[event.resolution.effect][0], EFFECT[event.resolution.effect][1])}${usedRefs(event.resolution.usedLessons)}</div>
    </div>` : ''}
  </li>`;
}

// ---- side panels -----------------------------------------------------------------

function closeness(value) {
  return html`<span class="pips" aria-label="Closeness ${value} of 5">${[1, 2, 3, 4, 5].map((pip) => html`<i class="${pip <= value ? 'on' : ''}"></i>`)}</span>`;
}

function relationships() {
  const { world } = app.state;
  const tieWord = (value) => (value >= 3 ? 'close' : value >= 1 ? 'get along' : value <= -1 ? 'friction' : 'neutral');
  return html`<section class="card">
    <header class="card-head"><h2>${name()} and the others</h2></header>
    <ul class="people">
      ${app.content.world.characters.map((character) => {
        const relation = world.relationships[character.id];
        return html`<li>
          <span class="people-face">${companion({ ...character.look }, { size: 46, still: true })}</span>
          <div><strong>${character.name}</strong><span>${character.about}</span></div>
          <div class="people-state">${tag(relation.open ? 'safety' : relation.closeness >= 1 ? 'growth' : 'plain', relation.label)}${closeness(relation.closeness)}</div>
        </li>`;
      })}
    </ul>
    <h3 class="sub">Between the others</h3>
    <ul class="ties">
      ${world.ties.map((tie) => html`<li><span>${byId(app.content.world.characters, tie.a).name} and ${byId(app.content.world.characters, tie.b).name}</span><span class="tie tie-${tieWord(tie.closeness).replace(' ', '-')}">${tieWord(tie.closeness)}</span></li>`)}
    </ul>
  </section>`;
}

function others() {
  const { world } = app.state;
  return html`<section class="card">
    <header class="card-head"><h2>Other people's companions</h2></header>
    ${world.others.length
      ? html`<ul class="people">${world.others.map((other) => html`<li>
          <span class="people-face">${companion(other.look, { size: 46, still: true })}</span>
          <div><strong>${other.look.name}</strong><span>${other.stageName} · ${other.relationship.label}</span></div>
          <button class="btn ghost small" data-action="meet" data-id="${other.id}" ${busy('step') ? 'disabled' : ''}>Meet</button>
        </li>`)}</ul>
        <p class="muted small">Each companion acts on what its own teacher taught it. You see what they say, not their lessons.</p>`
      : html`<p class="muted">Nobody else is here yet. Every profile made on this server brings its companion into this world, so a second person (or a second profile) is enough to try it.</p>`}
  </section>`;
}

export default view;

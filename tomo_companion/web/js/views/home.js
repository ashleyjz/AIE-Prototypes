// Home: companion on the right, characteristics on the left, shortcuts below.

import { app, name } from '../core.js';
import { html, plural } from '../lib.js';
import { companion, icon } from '../components.js';

const GO = [
  { id: 'teach', label: 'Teach', icon: 'teach' },
  { id: 'play', label: 'Play', icon: 'play' },
  { id: 'world', label: 'World', icon: 'world' },
  { id: 'journal', label: 'Journal', icon: 'journal' },
];

const view = {
  ui: {},

  render() {
    const { state } = app;
    const { stage, look, skills } = state;
    const open = Object.values(state.world.relationships).some((item) => item.open);
    const mood = open ? 'puzzled' : state.lessons.some((lesson) => lesson.active) ? 'happy' : 'calm';
    const active = state.lessons.filter((lesson) => lesson.active).length;

    return html`<div class="page home">
      <section class="home-split">
        <div class="home-traits">
          <p class="eyebrow">${stage.name}</p>
          <h1>${name()}</h1>
          <p class="home-behaviour">${stage.behaviour}</p>

          ${track(stage)}

          <ul class="traits" aria-label="What ${name()} has learned">
            <li>
              <span class="traits-label">Lessons</span>
              <span class="traits-value">${plural(active, 'lesson')}</span>
            </li>
            ${skills.map((skill) => html`<li class="${skill.count ? '' : 'dim'}">
              <span class="traits-label">${skill.featureName}</span>
              <span class="traits-value">
                <span class="chip chip-${skill.id}">${skill.label}</span>
                ${skill.count
                  ? html`<span class="pips" aria-label="Level ${skill.level}">${[1, 2, 3].map((pip) => html`<i class="${pip <= Math.min(skill.level, 3) ? 'on' : ''}"></i>`)}</span>`
                  : html`<em>not yet</em>`}
              </span>
            </li>`)}
          </ul>

          ${stage.next ? html`<p class="home-next"><span>Next</span> ${stage.next.name} · ${stage.next.needs.map((need) => `${need.have}/${need.need} ${need.label}`).join(' · ')}</p>` : ''}
        </div>

        <div class="home-stage" aria-hidden="false">
          <div class="home-pip">${companion(look, { size: 420, mood, label: `${name()}, a ${stage.name}` })}</div>
        </div>
      </section>

      <nav class="home-go" aria-label="Go somewhere">
        ${GO.map((item) => html`<a class="go-btn" href="#/${item.id}">${icon(item.icon, 20)}<span>${item.label}</span></a>`)}
      </nav>
    </div>`;
  },

  enter() { view.ui = {}; },
};

function track(stage) {
  return html`<ol class="track" aria-label="Life stages">
    ${stage.all.map((item, index) => html`<li class="${item.reached ? 'reached' : ''} ${index === stage.index ? 'current' : ''}"><i></i><span>${item.name}</span></li>`)}
  </ol>`;
}

export default view;

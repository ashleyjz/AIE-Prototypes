// First run: make yourself, make a companion, and learn what it will never do.

import { app, api, act, busy, go, loadProfile, refreshProfiles, meta } from '../core.js';
import { html } from '../lib.js';
import { avatar, companion, icon, avatarPicker, companionPicker } from '../components.js';

const STEPS = ['You', 'Your companion', 'Before you start'];

const blank = () => ({
  step: 0,
  choosing: true, // show existing profiles first, when there are any
  user: { name: '', avatar: { skin: 's2', hair: 'short', hairColor: 'h1', top: 't1' } },
  companion: { name: '', color: 'coral', eyes: 'round' },
});

const view = {
  ui: blank(),

  enter(rest = []) {
    view.ui = blank();
    if (rest[0] === 'new') view.ui.choosing = false;
  },

  render() {
    const { ui } = view;
    if (ui.choosing && app.profiles.length) return chooser();
    const preview = { ...ui.companion, stage: 0, features: {} };
    return html`<div class="welcome">
      <header class="welcome-head">
        <span class="brand">tomo</span>
        <ol class="steps">${STEPS.map((label, index) => html`<li class="${index === ui.step ? 'on' : index < ui.step ? 'done' : ''}"><span>${index + 1}</span>${label}</li>`)}</ol>
      </header>
      <div class="welcome-body">
        <section class="welcome-form">${[stepYou, stepCompanion, stepRules][ui.step]()}</section>
        <aside class="welcome-preview">
          ${ui.step === 0
            ? html`<div class="preview-avatar">${avatar(ui.user.avatar, 168)}</div><p class="preview-name">${ui.user.name || 'You'}</p>`
            : html`<div class="preview-pip">${companion(preview, { size: 230, label: 'Your companion' })}</div>
                <p class="preview-name">${ui.companion.name || 'Your companion'}</p>
                <p class="preview-sub">Hatchling · knows nothing about people yet</p>`}
        </aside>
      </div>
      ${app.error ? html`<p class="form-error" role="alert">${app.error.message}</p>` : ''}
      <footer class="welcome-foot">
        ${ui.step > 0 || app.profiles.length ? html`<button class="btn ghost" data-action="back">${icon('back', 16)} Back</button>` : html`<span></span>`}
        ${ui.step < 2
          ? html`<button class="btn primary" data-action="next" ${canContinue() ? '' : 'disabled'}>Continue ${icon('arrow', 16)}</button>`
          : html`<button class="btn primary" data-action="create" ${busy('create') ? 'disabled' : ''}>${busy('create') ? 'Hatching…' : `Meet ${ui.companion.name}`}</button>`}
      </footer>
    </div>`;
  },

  actions: {
    next() { view.ui.step += 1; },
    back() {
      if (view.ui.step === 0) view.ui.choosing = true;
      else view.ui.step -= 1;
    },
    startNew() { view.ui.choosing = false; },
    async open(element) {
      await act('open', async () => { await loadProfile(element.dataset.id); });
      if (app.state) go('home');
    },
    async create() {
      const { user, companion: look } = view.ui;
      await act('create', async () => {
        const { id } = await api.post('/api/profiles', { user, companion: look });
        await loadProfile(id);
        await refreshProfiles();
      });
      if (app.state) go('home');
    },
  },
};

function canContinue() {
  const { ui } = view;
  return ui.step === 0 ? ui.user.name.trim().length > 0 : ui.companion.name.trim().length > 0;
}

function stepYou() {
  return html`<h1>First, you</h1>
    <p class="lede">You'll be the teacher. Make yourself a picture.</p>
    <div class="form" data-live>${avatarPicker(view.ui.user, 'user')}</div>`;
}

function stepCompanion() {
  return html`<h1>Now, your companion</h1>
    <p class="lede">It starts as a hatchling. How it looks later depends on what you teach it.</p>
    <div class="form" data-live>${companionPicker(view.ui.companion, 'companion')}</div>`;
}

function stepRules() {
  const look = view.ui.companion;
  return html`<h1>What ${look.name} will and won't learn</h1>
    <p class="lede">${look.name} learns about people from you: in conversations, stories, games, and a world of other companions. Some things it will not learn, whoever teaches it.</p>
    <ul class="rules">${meta().constraints.map((item) => html`<li>${icon('shield', 16)}<div><strong>${item.title}</strong><span>${item.rule}</span></div></li>`)}</ul>
    <p class="fineprint">This is a research prototype. What you teach is saved on this computer and sent to an AI model to write ${look.name}'s replies. Use made-up names for other people.</p>`;
}

function chooser() {
  return html`<div class="welcome welcome-chooser">
    <header class="welcome-head"><span class="brand">tomo</span></header>
    <h1>Who's teaching today?</h1>
    <ul class="profiles">
      ${app.profiles.map((profile) => html`<li><button class="profile" data-action="open" data-id="${profile.id}" ${busy('open') ? 'disabled' : ''}>
        <span class="profile-pip">${companion(profile.look, { size: 84, still: true })}</span>
        <span class="profile-text"><strong>${profile.look.name}</strong><span>${profile.stageName} · ${profile.lessons} ${profile.lessons === 1 ? 'lesson' : 'lessons'}</span></span>
        <span class="profile-user">${avatar(profile.avatar, 28)}${profile.userName}</span>
      </button></li>`)}
    </ul>
    ${app.error ? html`<p class="form-error" role="alert">${app.error.message}</p>` : ''}
    <button class="btn ghost" data-action="startNew">${icon('plus', 16)} Someone new</button>
  </div>`;
}

export default view;

// You: change how you and your companion look, switch profile, or delete this one.

import { app, api, act, busy, go, render, loadProfile, leaveProfile, refreshProfiles, name } from '../core.js';
import { html } from '../lib.js';
import { avatar, companion, icon, avatarPicker, companionPicker } from '../components.js';

const copy = (value) => JSON.parse(JSON.stringify(value));

const view = {
  ui: {},

  enter() {
    const { user, companion: look } = app.state.profile;
    view.ui = { user: copy(user), companion: copy(look), saved: false, confirming: false };
    refreshProfiles().then(() => { if (app.route.view === 'you' && app.state) render(); });
  },

  render() {
    const { ui } = view;
    const preview = { ...app.state.look, ...ui.companion };
    const others = app.profiles.filter((profile) => profile.id !== app.state.profile.id);
    return html`<div class="page you">
      <header class="page-head"><h1>You and ${name()}</h1>
        <p class="lede">Colour, eyes, and names are yours to choose. Everything else about how ${name()} looks comes from what it has learned.</p></header>
      <div class="cols">
        <section class="card">
          <header class="card-head"><h2>You</h2>${avatar(ui.user.avatar, 56)}</header>
          <div class="form" data-live>${avatarPicker(ui.user, 'user')}</div>
        </section>
        <section class="card">
          <header class="card-head"><h2>${name()}</h2>${companion(preview, { size: 72, still: true })}</header>
          <div class="form" data-live>${companionPicker(ui.companion, 'companion')}</div>
        </section>
      </div>
      <div class="card-actions save-bar">
        <span class="muted">${ui.saved ? 'Saved.' : ''}</span>
        <button class="btn primary" data-action="save" ${busy('save') ? 'disabled' : ''}>Save changes</button>
      </div>

      <section class="card">
        <header class="card-head"><h2>Switch teacher</h2><button class="btn ghost small" data-action="signOut">${icon('plus', 15)} Someone new</button></header>
        ${others.length
          ? html`<ul class="profiles compact">${others.map((profile) => html`<li><button class="profile" data-action="open" data-id="${profile.id}">
              <span class="profile-pip">${companion(profile.look, { size: 56, still: true })}</span>
              <span class="profile-text"><strong>${profile.look.name}</strong><span>${profile.stageName} · ${profile.lessons} ${profile.lessons === 1 ? 'lesson' : 'lessons'}</span></span>
              <span class="profile-user">${avatar(profile.avatar, 28)}${profile.userName}</span>
            </button></li>`)}</ul>`
          : html`<p class="muted">You're the only one here. A second profile puts a second companion in the world.</p>`}
      </section>

      <section class="card danger-zone">
        <header class="card-head"><div><h2>Delete ${name()}</h2><p class="muted">Removes this profile, its lesson memory, journal, and training file from this computer.</p></div>
          ${ui.confirming
            ? html`<div><button class="btn danger small" data-action="remove" ${busy('remove') ? 'disabled' : ''}>Delete everything</button> <button class="btn ghost small" data-action="cancelRemove">Keep</button></div>`
            : html`<button class="btn ghost small" data-action="askRemove">Delete…</button>`}</header>
      </section>
    </div>`;
  },

  actions: {
    async save() {
      const result = await act('save', () => api.patch(api.p(''), { user: view.ui.user, companion: view.ui.companion }));
      if (result) view.ui.saved = true;
    },
    async open(element) {
      await act('open', async () => { await loadProfile(element.dataset.id); });
      go('home');
    },
    signOut() { leaveProfile(); go('welcome/new'); },
    askRemove() { view.ui.confirming = true; },
    cancelRemove() { view.ui.confirming = false; },
    async remove() {
      const id = app.state.profile.id;
      await act('remove', async () => { await api.del(`/api/p/${id}`); await refreshProfiles(); });
      if (!app.error) { leaveProfile(); go('welcome'); }
    },
  },
};

export default view;

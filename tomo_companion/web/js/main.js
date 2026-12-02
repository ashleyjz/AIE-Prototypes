// Boot, routing, the app shell, and event wiring.

import { app, api, onRender, render, loadProfile, leaveProfile, refreshProfiles, name } from './core.js';
import { html } from './lib.js';
import { icon, avatar, companion, changeRow, modelNotice } from './components.js';
import welcome from './views/welcome.js';
import home from './views/home.js';
import teach from './views/teach.js';
import play from './views/play.js';
import world from './views/world.js';
import journal from './views/journal.js';
import inside from './views/inside.js';
import bench from './views/bench.js';
import you from './views/you.js';

const VIEWS = { welcome, home, teach, play, world, journal, inside, bench, you };
const root = document.getElementById('app');

const NAV = [
  { group: () => `With ${name()}`, items: [
    { id: 'home', label: 'Home', icon: 'home' },
    { id: 'teach', label: 'Teach', icon: 'teach' },
    { id: 'play', label: 'Play', icon: 'play' },
    { id: 'world', label: 'World', icon: 'world' },
    { id: 'journal', label: 'Journal', icon: 'journal' },
  ] },
  { group: () => 'Under the hood', items: [
    { id: 'inside', label: () => `Inside ${name()}`, short: 'Inside', icon: 'inside' },
    { id: 'bench', label: 'Test bench', short: 'Test', icon: 'bench' },
  ] },
];

const text = (value) => (typeof value === 'function' ? value() : value);

function currentView() {
  if (!app.state) return welcome;
  return VIEWS[app.route.view] || home;
}

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  let view = parts[0] || 'home';
  if (!VIEWS[view]) view = 'home';
  if (!app.state) view = 'welcome';
  else if (view === 'welcome') view = 'home';
  app.route = { view, rest: parts.slice(1) };
}

function sidebar() {
  const { user } = app.state.profile;
  const model = app.health && app.health.configured
    ? html`<span class="status-dot on"></span>${app.health.model}`
    : html`<span class="status-dot"></span>No model connected`;
  return html`<aside class="side">
    <a class="brand" href="#/home" aria-label="Tomo home">tomo</a>
    <nav class="nav" aria-label="Sections">
      ${NAV.map((section) => html`<div class="nav-group">
        <div class="nav-label">${section.group()}</div>
        ${section.items.map((item) => html`<a class="nav-item ${app.route.view === item.id ? 'active' : ''}" href="#/${item.id}" ${app.route.view === item.id ? 'aria-current="page"' : ''}>
          ${icon(item.icon)}<span class="nav-text">${text(item.label)}</span><span class="nav-short">${item.short || text(item.label)}</span>
        </a>`)}
      </div>`)}
    </nav>
    <div class="side-foot">
      <div class="model-status" title="The model that plays ${name()}">${model}</div>
      <a class="who ${app.route.view === 'you' ? 'active' : ''}" href="#/you">
        ${avatar(user.avatar, 34)}
        <span class="who-text"><strong>${user.name}</strong><span>and ${name()}</span></span>
      </a>
    </div>
  </aside>`;
}

function receipt() {
  if (!app.receipt) return '';
  const fresh = !app.receipt.shown;
  app.receipt.shown = true;
  return html`<aside class="receipt ${fresh ? 'fresh' : ''}" aria-live="polite">
    <header>
      <span class="receipt-face">${companion(app.state.look, { size: 34, still: true })}</span>
      <strong>What just changed in ${name()}</strong>
      <button class="icon-btn" data-action="dismissReceipt" aria-label="Dismiss">${icon('close', 16)}</button>
    </header>
    <ul class="changes">${app.receipt.changes.map((entry) => changeRow(entry))}</ul>
    <a class="receipt-link" href="#/inside">See it inside ${name()} ${icon('arrow', 14)}</a>
  </aside>`;
}

function shell() {
  const view = currentView();
  if (!app.state) return html`<div class="solo">${view.render(app.route.rest)}</div>`;
  return html`<div class="shell">
    ${sidebar()}
    <main class="main" id="main">
      ${app.error ? html`<div class="banner banner-error" role="alert"><span>${app.error.message}</span><button class="icon-btn" data-action="dismissError" aria-label="Dismiss">${icon('close', 16)}</button></div>` : ''}
      ${view.usesModel ? modelNotice() : ''}
      ${view.render(app.route.rest)}
    </main>
    ${receipt()}
  </div>`;
}

onRender(() => {
  const active = document.activeElement;
  const focus = active && active.id ? { id: active.id, start: active.selectionStart, end: active.selectionEnd } : null;
  root.innerHTML = shell().__html;
  if (focus) {
    const element = document.getElementById(focus.id);
    if (element) {
      element.focus({ preventScroll: true });
      if (focus.start !== undefined && element.setSelectionRange) {
        try { element.setSelectionRange(focus.start, focus.end); } catch { /* not a text field */ }
      }
    }
  }
  const view = currentView();
  if (view.after) view.after();
});

// ---- events ------------------------------------------------------------------

function setPath(target, path, value) {
  const keys = path.split('.');
  let node = target;
  keys.slice(0, -1).forEach((key) => { node = node[key]; });
  node[keys[keys.length - 1]] = value;
}

const GLOBAL_ACTIONS = {
  dismissReceipt() { app.receipt = null; },
  dismissError() { app.error = null; },
  pick(element) { setPath(currentView().ui, element.dataset.group, element.dataset.value); },
};

function run(actionName, element, event) {
  const view = currentView();
  const handler = (view.actions && view.actions[actionName]) || GLOBAL_ACTIONS[actionName];
  if (!handler) return;
  const result = handler(element, event);
  if (result && typeof result.then === 'function') result.then(render);
  else render();
}

root.addEventListener('click', (event) => {
  const element = event.target.closest('[data-action]');
  if (!element || element.disabled || element.dataset.on === 'change') return;
  if (element.tagName === 'A') event.preventDefault();
  run(element.dataset.action, element, event);
});

function bind(event) {
  const element = event.target.closest('[data-bind]');
  if (!element) return;
  const value = element.type === 'checkbox' ? element.checked : element.value;
  setPath(currentView().ui, element.dataset.bind, value);
  if (event.type === 'change' && 'rerender' in element.dataset) render();
  else if (event.type === 'input' && element.closest('[data-live]')) render();
}
root.addEventListener('input', bind);
root.addEventListener('change', bind);
root.addEventListener('change', (event) => {
  const element = event.target.closest('[data-action][data-on="change"]');
  if (element) run(element.dataset.action, element, event);
});

root.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  const element = event.target.closest('[data-enter]');
  if (!element) return;
  event.preventDefault();
  run(element.dataset.enter, element, event);
});

root.addEventListener('submit', (event) => event.preventDefault());

window.addEventListener('hashchange', () => {
  parseRoute();
  app.error = null;
  const view = currentView();
  if (view.enter) view.enter(app.route.rest);
  render();
  window.scrollTo(0, 0);
});

// ---- boot --------------------------------------------------------------------

async function boot() {
  try {
    [app.content, app.health] = await Promise.all([api.get('/api/content'), api.get('/api/health')]);
    await refreshProfiles();
    if (app.profileId) {
      try { await loadProfile(app.profileId); } catch { leaveProfile(); }
    }
  } catch (error) {
    root.innerHTML = html`<div class="solo"><div class="card boot-error"><h1>Tomo can't start</h1><p>${error.message}</p></div></div>`.__html;
    return;
  }
  parseRoute();
  const view = currentView();
  if (view.enter) view.enter(app.route.rest);
  render();
}

boot();

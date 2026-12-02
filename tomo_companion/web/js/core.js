// Shared app state, the API client, and the action runner every view uses.

export const app = {
  content: null, // authored content and vocabulary, loaded once
  health: null, // { configured, provider, model }
  profiles: [],
  profileId: localStorage.getItem('tomo.profile') || null,
  state: null, // everything about the current profile, as the server sees it
  route: { view: 'home', rest: [] },
  busy: null, // key of the action in flight
  error: null, // { message }
  receipt: null, // { changes } from the last action that changed the companion
};

let renderer = () => {};
export const onRender = (fn) => { renderer = fn; };
export const render = () => renderer();

export function go(path) {
  const target = `#/${path}`;
  if (location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = target;
}
export const name = () => app.state.profile.companion.name;
export const meta = () => app.content.meta;
export const busy = (key) => app.busy === key;

async function request(method, path, body) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('The server is not reachable. Is server.py still running?');
  }
  let data = {};
  try { data = await response.json(); } catch { /* empty body */ }
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body = {}) => request('POST', path, body),
  patch: (path, body = {}) => request('PATCH', path, body),
  del: (path) => request('DELETE', path),
  /** Path under the current profile. */
  p: (path) => `/api/p/${app.profileId}${path}`,
};

/**
 * Run one action against the server. Shows it as busy, takes the new state
 * and any change receipt from the response, and reports errors in place.
 * Returns the response, or null if it failed.
 */
export async function act(key, fn) {
  if (app.busy) return null;
  app.busy = key;
  app.error = null;
  render();
  let result = null;
  try {
    result = await fn();
    if (result && result.state) app.state = result.state;
    if (result && result.changes && result.changes.length) app.receipt = { changes: result.changes };
  } catch (error) {
    app.error = { message: error.message };
  }
  app.busy = null;
  render();
  return result;
}

export async function loadProfile(profileId) {
  const result = await api.get(`/api/p/${profileId}/state`);
  app.profileId = profileId;
  app.state = result.state;
  app.receipt = null;
  localStorage.setItem('tomo.profile', profileId);
}

export function leaveProfile() {
  app.profileId = null;
  app.state = null;
  app.receipt = null;
  localStorage.removeItem('tomo.profile');
}

export async function refreshProfiles() {
  app.profiles = (await api.get('/api/profiles')).profiles;
}

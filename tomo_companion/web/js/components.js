// Pieces shared by more than one view.

import { app, meta, name } from './core.js';
import { html, byId, when } from './lib.js';
import { companion, icon, avatar, COMPANION_COLORS, EYE_NAMES, AVATAR } from './art.js';

export const CHANGE_KIND = {
  lesson_added: { group: 'memory', icon: 'plus' },
  lesson_revised: { group: 'memory', icon: 'edit' },
  lesson_on: { group: 'memory', icon: 'plus' },
  lesson_off: { group: 'memory', icon: 'close' },
  lesson_removed: { group: 'memory', icon: 'trash' },
  demonstration: { group: 'memory', icon: 'check' },
  lesson_blocked: { group: 'safety', icon: 'shield' },
  message_blocked: { group: 'safety', icon: 'shield' },
  output_blocked: { group: 'safety', icon: 'shield' },
  output_adjusted: { group: 'safety', icon: 'shield' },
  lesson_rescoped: { group: 'safety', icon: 'shield' },
  training: { group: 'training', icon: 'file' },
  stage: { group: 'growth', icon: 'growth' },
  feature: { group: 'growth', icon: 'growth' },
};

export const GROUP_LABEL = { memory: 'Lesson memory', safety: 'Safety constraint', training: 'Training file', growth: 'Appearance' };

export const skill = (id) => byId(meta().skills, id) || { label: id };
export const kind = (id) => byId(meta().kinds, id) || { label: id };
export const constraint = (id) => byId(meta().constraints, id) || { title: id };

export const skillChip = (id) => html`<span class="chip chip-${id}">${skill(id).label}</span>`;

export const tag = (group, text) => html`<span class="tag tag-${group}">${text}</span>`;

/** The current companion, small, for use beside its speech. */
export const face = (size = 44, mood = 'calm') => companion(app.state.look, { size, mood, still: true, label: name() });

export function says(content, options = {}) {
  const { mood = 'calm', note = null } = options;
  return html`<div class="says">
    <div class="says-face">${face(48, mood)}</div>
    <div class="says-body"><div class="says-name">${name()}</div><div class="bubble">${content}</div>${note}</div>
  </div>`;
}

export function thinking(label) {
  return html`<div class="says">
    <div class="says-face">${face(48)}</div>
    <div class="says-body"><div class="says-name">${name()}</div>
      <div class="bubble bubble-wait" role="status"><span class="dots"><i></i><i></i><i></i></span>${label}</div>
    </div>
  </div>`;
}

export function changeRow(entry, options = {}) {
  const kindOf = CHANGE_KIND[entry.type] || { group: 'memory', icon: 'dot' };
  return html`<li class="change change-${kindOf.group}">
    <span class="change-icon">${icon(kindOf.icon, 15)}</span>
    <div class="change-body">
      <div class="change-title">${entry.title}</div>
      ${entry.detail ? html`<div class="change-detail">${entry.detail}</div>` : ''}
    </div>
    ${options.time ? html`<time class="change-time">${when(entry.at)}</time>` : html`<span class="change-group">${GROUP_LABEL[kindOf.group]}</span>`}
  </li>`;
}

/** A model reading of a situation: interpretation, alternatives, doubt, question. */
export function reading(response, options = {}) {
  const used = response.usedLessons || [];
  return html`<div class="reading">
    <p class="reading-main">${response.interpretation}</p>
    ${response.otherPossibilities.length
      ? html`<div class="reading-part"><h5>It could also be</h5><ul>${response.otherPossibilities.map((item) => html`<li>${item}</li>`)}</ul></div>`
      : ''}
    ${response.uncertainty ? html`<div class="reading-part"><h5>Doesn't know</h5><p>${response.uncertainty}</p></div>` : ''}
    ${response.question ? html`<div class="reading-part"><h5>Asks</h5><p>${response.question}</p></div>` : ''}
    ${options.showUsed === false
      ? ''
      : html`<div class="reading-used">${used.length
          ? html`<span>Used</span>${used.map((id) => html`<a class="ref" href="#/inside/lessons" title="${lessonText(id)}">${id}</a>`)}`
          : html`<span>No lesson used</span>`}</div>`}
  </div>`;
}

export const lessonText = (id) => (byId(app.state.lessons, id) || { text: '' }).text;

export function guardNote(guard) {
  if (!guard) return '';
  if (guard.blocked) return html`<p class="note note-safety">${icon('shield', 15)} This reply was stopped by a safety constraint: ${constraint(guard.blocked).title}.</p>`;
  if (guard.adjusted.length) {
    return html`<p class="note note-safety">${icon('shield', 15)} Adjusted by a safety constraint: ${guard.adjusted.map((id) => constraint(id).title).join(', ')}.</p>`;
  }
  return '';
}

export function modelNotice() {
  if (!app.health || app.health.configured) return '';
  return html`<div class="banner banner-warn">
    <strong>No model is connected.</strong> ${name()} can't reply until a key is set. Copy <code>.env.example</code> to <code>.env</code>, add a key, and restart <code>server.py</code>.
    Stories, mini-games, and teaching a lesson directly still work.
  </div>`;
}

export function empty(title, body, action = '') {
  return html`<div class="empty"><h4>${title}</h4><p>${body}</p>${action}</div>`;
}

// ---- lesson form -----------------------------------------------------------

/**
 * Fields for writing a lesson. `form` is a plain object the view owns:
 * { text, kind, skill, context }, stored at `prefix` inside the view's ui object.
 */
export function lessonFields(form, prefix, options = {}) {
  const needsContext = form.kind === 'cultural' || form.kind === 'experience';
  const kinds = meta().kinds.filter((item) => item.id !== 'approach');
  return html`
    <label class="field">
      <span class="field-label">${options.label || 'Lesson'}</span>
      <textarea class="input" rows="${options.rows || 3}" maxlength="400" data-bind="${prefix}.text" placeholder="${options.placeholder || 'Before deciding how someone feels, I should…'}">${form.text}</textarea>
    </label>
    ${options.only ? '' : html`<div class="field-row">
      <label class="field">
        <span class="field-label">Kind</span>
        <select class="input" data-bind="${prefix}.kind" data-rerender>
          ${kinds.map((item) => html`<option value="${item.id}" ${form.kind === item.id ? 'selected' : ''}>${item.label}</option>`)}
        </select>
      </label>
      <label class="field">
        <span class="field-label">Skill it grows</span>
        <select class="input" data-bind="${prefix}.skill" ${form.kind === 'cultural' ? 'disabled' : ''}>
          ${meta().skills.map((item) => html`<option value="${item.id}" ${(form.kind === 'cultural' ? 'culture' : form.skill) === item.id ? 'selected' : ''}>${item.label}</option>`)}
        </select>
      </label>
    </div>`}
    ${needsContext
      ? html`<label class="field">
          <span class="field-label">${form.kind === 'cultural' ? 'Whose way is this?' : 'Whose experience?'}</span>
          <input class="input" maxlength="120" data-bind="${prefix}.context" value="${form.context}" placeholder="${form.kind === 'cultural' ? 'In my family' : 'Something that happened to me'}">
          <span class="field-hint">${form.kind === 'cultural' ? `${name()} keeps this as one family's or person's way, never a rule about a group.` : 'Use made-up names. Real names and contact details are not kept.'}</span>
        </label>`
      : ''}`;
}

export const blankLesson = () => ({ text: '', kind: 'idea', skill: 'perspective', context: '' });

// ---- look pickers (onboarding and profile page) ------------------------------

function swatches(group, colors, current, label) {
  return html`<div class="field"><span class="field-label">${label}</span><div class="swatches" role="group" aria-label="${label}">
    ${Object.entries(colors).map(([id, value]) => html`<button type="button" class="swatch ${current === id ? 'on' : ''}" style="--swatch:${typeof value === 'string' ? value : value.base}" data-action="pick" data-group="${group}" data-value="${id}" aria-label="${typeof value === 'string' ? id : value.name}" aria-pressed="${current === id}"></button>`)}
  </div></div>`;
}

function options(group, names, current, label) {
  return html`<div class="field"><span class="field-label">${label}</span><div class="seg" role="group" aria-label="${label}">
    ${Object.entries(names).map(([id, text]) => html`<button type="button" class="seg-item ${current === id ? 'on' : ''}" data-action="pick" data-group="${group}" data-value="${id}" aria-pressed="${current === id}">${text}</button>`)}
  </div></div>`;
}

export function avatarPicker(user, prefix) {
  return html`
    <label class="field"><span class="field-label">Nickname</span>
      <input class="input" id="${prefix}-name" maxlength="20" data-bind="${prefix}.name" value="${user.name}" placeholder="What should we call you?" autocomplete="off">
      <span class="field-hint">A nickname, not your full name.</span>
    </label>
    ${swatches(`${prefix}.avatar.skin`, AVATAR.skin, user.avatar.skin, 'Skin')}
    ${options(`${prefix}.avatar.hair`, AVATAR.hair, user.avatar.hair, 'Hair')}
    ${swatches(`${prefix}.avatar.hairColor`, AVATAR.hairColor, user.avatar.hairColor, 'Hair colour')}
    ${swatches(`${prefix}.avatar.top`, AVATAR.top, user.avatar.top, 'Top')}`;
}

export function companionPicker(look, prefix) {
  return html`
    <label class="field"><span class="field-label">Name</span>
      <input class="input" id="${prefix}-name" maxlength="16" data-bind="${prefix}.name" value="${look.name}" placeholder="Pip" autocomplete="off">
    </label>
    ${swatches(`${prefix}.color`, COMPANION_COLORS, look.color, 'Colour')}
    ${options(`${prefix}.eyes`, EYE_NAMES, look.eyes, 'Eyes')}`;
}

export { avatar, companion, icon };

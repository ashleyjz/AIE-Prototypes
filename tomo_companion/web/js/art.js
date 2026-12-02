// Drawings: the companion, the student's avatar, and icons. All inline SVG.

import { raw } from './lib.js';

export const COMPANION_COLORS = {
  coral: { name: 'Coral', base: '#F08F71', dark: '#B4533A', light: '#FCDDD0' },
  sky: { name: 'Sky', base: '#82B5E0', dark: '#3E719F', light: '#DCEBF8' },
  sun: { name: 'Sun', base: '#F1C255', dark: '#A97A12', light: '#FCEFC9' },
  plum: { name: 'Plum', base: '#A98BCB', dark: '#67488B', light: '#E9DFF4' },
  mint: { name: 'Mint', base: '#7FC8A7', dark: '#3A7F62', light: '#D9F0E5' },
  slate: { name: 'Slate', base: '#93A0B3', dark: '#505D72', light: '#E1E6ED' },
};

export const EYE_NAMES = { round: 'Round', wide: 'Wide', soft: 'Sleepy' };

const SCARF = ['#2E7D7A', '#E0A526', '#C8506B', '#4A5BA8', '#6E9B3A'];
const BODY = [
  { rx: 44, ry: 40, cy: 132 },
  { rx: 50, ry: 48, cy: 124 },
  { rx: 54, ry: 54, cy: 118 },
  { rx: 56, ry: 60, cy: 114 },
  { rx: 58, ry: 64, cy: 112 },
];
const CX = 100;
const INK = '#2A2622';

function blob(rx, ry, cy) {
  const left = CX - rx;
  const right = CX + rx;
  const mid = cy + ry * 0.3;
  return `M${left} ${mid} C${left} ${cy - ry * 1.02} ${right} ${cy - ry * 1.02} ${right} ${mid} C${right} ${cy + ry * 1.12} ${left} ${cy + ry * 1.12} ${left} ${mid}Z`;
}

function eye(x, y, level, style, tint) {
  const r = [5.4, 6.6, 7.8, 9][level];
  const ry = style === 'wide' ? r * 1.25 : r;
  let out = `<g class="pip-eye" style="transform-origin:${x}px ${y}px">`;
  out += `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${ry}" fill="${INK}"/>`;
  if (level >= 3) out += `<ellipse cx="${x}" cy="${y}" rx="${r - 2.4}" ry="${ry - 2.4}" fill="none" stroke="${tint}" stroke-width="1.6"/>`;
  out += `<circle cx="${x - r * 0.32}" cy="${y - ry * 0.36}" r="${r * 0.3}" fill="#fff"/>`;
  if (level >= 2) out += `<circle cx="${x + r * 0.36}" cy="${y + ry * 0.3}" r="${r * 0.16}" fill="#fff"/>`;
  if (style === 'soft') {
    out += `<path d="M${x - r - 1.5} ${y - ry * 0.25} Q${x} ${y - ry * 1.5} ${x + r + 1.5} ${y - ry * 0.25}" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`;
  }
  return out + '</g>';
}

function mouth(x, y, mood) {
  if (mood === 'puzzled') return `<path d="M${x - 6} ${y + 2} q4 -4 7 0 t6 0" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`;
  if (mood === 'happy') return `<path d="M${x - 8} ${y - 1} Q${x} ${y + 10} ${x + 8} ${y - 1}Z" fill="${INK}"/>`;
  return `<path d="M${x - 6} ${y} Q${x} ${y + 6} ${x + 6} ${y}" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`;
}

function heart(x, y, level) {
  const s = [0, 0.62, 0.84, 1.08][level];
  return `<path transform="translate(${x} ${y}) scale(${s})" d="M0 9 C-14 -1 -9 -12 0 -5 C9 -12 14 -1 0 9Z" fill="#E2546B" stroke="#B23A50" stroke-width="${1.2 / s}" stroke-linejoin="round"/>`;
}

function scarf(rx, y, count) {
  const left = CX - rx * 0.95;
  const right = CX + rx * 0.95;
  const d = `M${left} ${y} Q${CX} ${y + 15} ${right} ${y}`;
  const share = 100 / count;
  let out = `<path d="${d}" fill="none" stroke="#1F5E5B" stroke-width="13" stroke-linecap="round"/>`;
  for (let i = 0; i < count; i += 1) {
    out += `<path d="${d}" pathLength="100" fill="none" stroke="${SCARF[i]}" stroke-width="10.5" stroke-linecap="${count === 1 ? 'round' : 'butt'}" stroke-dasharray="${share} 100" stroke-dashoffset="${-i * share}"/>`;
  }
  const tx = CX + rx * 0.52;
  out += `<path d="M${tx} ${y + 9} l5 20 l-12 2 l-3 -19Z" fill="${SCARF[count - 1]}" stroke="#1F5E5B" stroke-width="1.5" stroke-linejoin="round"/>`;
  return out;
}

function patch(x, y, level, color) {
  const s = [0, 13, 17, 21][level];
  return `<g transform="rotate(-14 ${x} ${y})"><rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" rx="3" fill="${color.light}" stroke="${color.dark}" stroke-width="1.6" stroke-dasharray="3 2.4"/>${
    level >= 2 ? `<path d="M${x - s / 4} ${y} h${s / 2} M${x} ${y - s / 4} v${s / 2}" stroke="${color.dark}" stroke-width="1.6" stroke-linecap="round"/>` : ''
  }</g>`;
}

function ears(rx, ry, cy, level, color) {
  const r = [0, 9, 13, 17][level];
  const y = cy - ry * 0.74;
  return [-1, 1]
    .map((side) => {
      const x = CX + side * rx * 0.7;
      return `<circle cx="${x}" cy="${y}" r="${r}" fill="${color.base}" stroke="${color.dark}" stroke-width="2.5"/>${
        level >= 2 ? `<circle cx="${x}" cy="${y}" r="${r * 0.5}" fill="${color.light}"/>` : ''
      }`;
    })
    .join('');
}

function sprout(top, stage) {
  let out = `<g class="pip-sprout" style="transform-origin:${CX}px ${top}px">`;
  out += `<path d="M${CX} ${top + 2} v-17" stroke="#4F8A4B" stroke-width="3" stroke-linecap="round"/>`;
  out += `<path d="M${CX} ${top - 12} c2 -11 13 -13 18 -11 c-1 9 -8 14 -18 11Z" fill="#7DB96B" stroke="#4F8A4B" stroke-width="2" stroke-linejoin="round"/>`;
  if (stage >= 3) out += `<path d="M${CX} ${top - 8} c-2 -9 -11 -11 -15 -9 c1 8 7 11 15 9Z" fill="#9CCB7E" stroke="#4F8A4B" stroke-width="2" stroke-linejoin="round"/>`;
  if (stage >= 4) {
    out += `<circle cx="${CX}" cy="${top - 22}" r="11" fill="#F7D774" opacity=".35"/>`;
    out += `<circle cx="${CX}" cy="${top - 22}" r="6" fill="#F7D774" stroke="#C99A1E" stroke-width="2"/>`;
  }
  return out + '</g>';
}

function shell(rx, ry, cy) {
  const top = cy + ry * 0.38;
  const bottom = cy + ry * 1.02;
  const left = CX - rx - 4;
  const right = CX + rx + 4;
  const step = (right - left) / 8;
  let zig = `M${left} ${top}`;
  for (let i = 1; i <= 8; i += 1) zig += ` L${left + step * i} ${top + (i % 2 ? -9 : 0)}`;
  return `<path d="${zig} C${right} ${bottom + 8} ${left} ${bottom + 8} ${left} ${top}Z" fill="#FBF7EC" stroke="#C9BFAB" stroke-width="2.5" stroke-linejoin="round"/>`;
}

/**
 * Draw a companion.
 * look: { color, eyes, stage, features: { eyes, ears, heart, scarf, patch } }
 */
export function companion(look, options = {}) {
  const { size = 200, mood = 'calm', still = false, label = '' } = options;
  const color = COMPANION_COLORS[look.color] || COMPANION_COLORS.coral;
  const stage = Math.max(0, Math.min(4, look.stage ?? 0));
  const f = { eyes: 0, ears: 0, heart: 0, scarf: 0, patch: 0, ...(look.features || {}) };
  const { rx, ry, cy } = BODY[stage];
  const top = cy - ry * 0.74;
  const bottom = cy + ry * 0.94;
  const eyeY = cy - ry * 0.2;
  const eyeX = rx * 0.38;

  let svg = `<svg class="pip ${still ? 'pip-still' : ''} pip-${mood}" viewBox="0 0 200 200" width="${size}" height="${size}" role="img" aria-label="${label}">`;
  svg += `<ellipse cx="${CX}" cy="${bottom + 5}" rx="${rx * 0.86}" ry="6" fill="#000" opacity=".07"/>`;
  svg += '<g class="pip-body">';
  if (f.ears) svg += ears(rx, ry, cy, f.ears, color);
  if (stage >= 1) {
    svg += `<ellipse cx="${CX - rx * 0.4}" cy="${bottom + 1}" rx="13" ry="7.5" fill="${color.dark}"/>`;
    svg += `<ellipse cx="${CX + rx * 0.4}" cy="${bottom + 1}" rx="13" ry="7.5" fill="${color.dark}"/>`;
  }
  if (stage >= 2) {
    svg += `<path d="M${CX - rx + 5} ${cy + ry * 0.2} q-13 6 -12 20" fill="none" stroke="${color.dark}" stroke-width="15" stroke-linecap="round"/>`;
    svg += `<path d="M${CX - rx + 5} ${cy + ry * 0.2} q-13 6 -12 20" fill="none" stroke="${color.base}" stroke-width="10" stroke-linecap="round"/>`;
    svg += `<g class="pip-arm" style="transform-origin:${CX + rx - 5}px ${cy + ry * 0.2}px"><path d="M${CX + rx - 5} ${cy + ry * 0.2} q13 6 12 20" fill="none" stroke="${color.dark}" stroke-width="15" stroke-linecap="round"/><path d="M${CX + rx - 5} ${cy + ry * 0.2} q13 6 12 20" fill="none" stroke="${color.base}" stroke-width="10" stroke-linecap="round"/></g>`;
  }
  if (stage >= 1) svg += sprout(top, stage);
  svg += `<path d="${blob(rx, ry, cy)}" fill="${color.base}" stroke="${color.dark}" stroke-width="3"/>`;
  svg += `<ellipse cx="${CX}" cy="${cy + ry * 0.52}" rx="${rx * 0.6}" ry="${ry * 0.4}" fill="${color.light}" opacity=".85"/>`;
  svg += `<ellipse cx="${CX - eyeX - 9}" cy="${eyeY + 13}" rx="6.5" ry="4" fill="#E8607A" opacity=".28"/>`;
  svg += `<ellipse cx="${CX + eyeX + 9}" cy="${eyeY + 13}" rx="6.5" ry="4" fill="#E8607A" opacity=".28"/>`;
  svg += eye(CX - eyeX, eyeY, f.eyes, look.eyes, color.base);
  svg += eye(CX + eyeX, eyeY, f.eyes, look.eyes, color.base);
  svg += mouth(CX, eyeY + 15, mood);
  if (f.patch) svg += patch(CX - rx * 0.56, cy + ry * 0.6, f.patch, color);
  if (f.heart) svg += heart(CX + (f.patch ? 4 : 0), cy + ry * 0.62, f.heart);
  if (f.scarf) svg += scarf(rx, cy + ry * 0.22, f.scarf);
  svg += '</g>';
  if (stage === 0) svg += shell(rx, ry, cy);
  return raw(svg + '</svg>');
}

// ---- student avatar --------------------------------------------------------

export const AVATAR = {
  skin: { s1: '#F7DAC4', s2: '#ECC3A1', s3: '#D7A47C', s4: '#B98258', s5: '#8E5C3D', s6: '#5F3C28' },
  hairColor: { h1: '#2A2320', h2: '#5B3B23', h3: '#9C6C3B', h4: '#D8B56E', h5: '#B34A30', h6: '#2F7F86' },
  top: { t1: '#2F5D50', t2: '#D9532B', t3: '#3D4F8F', t4: '#E0A526', t5: '#8A3B5C', t6: '#5A6472' },
  hair: { short: 'Short', bob: 'Bob', curls: 'Curls', bun: 'Bun', long: 'Long', buzz: 'Buzz' },
};

function hair(style, color) {
  const cap = `<path d="M31 43 C29 20 71 20 69 43 C66 32 58 28 50 28 C42 28 34 32 31 43Z" fill="${color}"/>`;
  switch (style) {
    case 'buzz':
      return ['', `<path d="M32.5 40 C32 23 68 23 67.5 40 C63 31 37 31 32.5 40Z" fill="${color}" opacity=".8"/>`];
    case 'bob':
      return [`<path d="M29 44 C27 18 73 18 71 44 L72 62 L28 62Z" fill="${color}"/>`, cap];
    case 'long':
      return [`<path d="M29 44 C27 18 73 18 71 44 L75 84 L25 84Z" fill="${color}"/>`, cap];
    case 'bun':
      return [`<circle cx="50" cy="19" r="9" fill="${color}"/>`, cap];
    case 'curls': {
      const dots = [[33, 34], [38, 26], [46, 22], [55, 22], [62, 26], [67, 34], [31, 43], [69, 43]];
      return [dots.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7.5" fill="${color}"/>`).join(''), ''];
    }
    default:
      return ['', cap];
  }
}

export function avatar(look = {}, size = 40) {
  const skin = AVATAR.skin[look.skin] || AVATAR.skin.s1;
  const top = AVATAR.top[look.top] || AVATAR.top.t1;
  const [back, front] = hair(look.hair || 'short', AVATAR.hairColor[look.hairColor] || AVATAR.hairColor.h1);
  const id = `clip${Math.random().toString(36).slice(2, 8)}`;
  return raw(
    `<svg class="avatar" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">` +
      `<defs><clipPath id="${id}"><circle cx="50" cy="50" r="50"/></clipPath></defs>` +
      `<g clip-path="url(#${id})"><rect width="100" height="100" fill="#ECE6D8"/>${back}` +
      `<path d="M14 104 C14 80 34 72 50 72 C66 72 86 80 86 104Z" fill="${top}"/>` +
      `<rect x="43.5" y="58" width="13" height="18" rx="6" fill="${skin}"/>` +
      `<rect x="43.5" y="62" width="13" height="8" fill="#000" opacity=".1"/>` +
      `<ellipse cx="50" cy="45" rx="17.5" ry="19.5" fill="${skin}"/>${front}` +
      `<circle cx="43.5" cy="46" r="2" fill="#2A2622"/><circle cx="56.5" cy="46" r="2" fill="#2A2622"/>` +
      `<path d="M45 54 Q50 58 55 54" fill="none" stroke="#2A2622" stroke-width="1.8" stroke-linecap="round"/></g></svg>`,
  );
}

// ---- icons -----------------------------------------------------------------

const PATHS = {
  home: '<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5.5h4V20"/>',
  teach: '<path d="M4 5.5h16v10.5H10.5L6 20v-4H4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  play: '<circle cx="6" cy="6" r="2.25"/><circle cx="6" cy="18" r="2.25"/><circle cx="18" cy="8" r="2.25"/><path d="M6 8.25v7.5M18 10.25c0 4-12 1.5-12 5.5"/>',
  world: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17"/>',
  journal: '<path d="M6 3.5h12.5v17H6a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 6 3.5z"/><path d="M8.5 3.5v17M12 8h3.5M12 11.5h3.5"/>',
  inside: '<path d="M12 3.5 20 8l-8 4.5L4 8z"/><path d="m4 12 8 4.5 8-4.5M4 16l8 4.5 8-4.5"/>',
  bench: '<path d="M9.5 3.5h5M10.5 3.5v6L5 19a1 1 0 0 0 .9 1.5h12.2A1 1 0 0 0 19 19l-5.5-9.5v-6"/><path d="M7.5 15h9"/>',
  shield: '<path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.6 7 9 4.1-1.4 7-4.7 7-9V6z"/><path d="m9 12 2.2 2.2L15.2 10"/>',
  file: '<path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4M9 12.5h6M9 16h6"/>',
  memory: '<path d="M12 20.5c-4.5-1-7.5-4-7.5-8.5 3 0 5.5 1 7.5 3.5 2-2.5 4.5-3.5 7.5-3.5 0 4.5-3 7.5-7.5 8.5z"/><path d="M12 15.5V8M12 8c0-2 1.2-3.5 3-4.5M12 8c0-2-1.2-3.5-3-4.5"/>',
  growth: '<path d="M12 20.5v-9"/><path d="M12 11.5c0-4 3-6.5 7.5-6.5 0 4.5-3 7-7.5 6.5zM12 14.5c0-3-2.5-5-6.5-5 0 3.5 2.5 5.5 6.5 5z"/>',
  scarf: '<path d="M4 7.5c4 3 12 3 16 0v4c-4 3-12 3-16 0z"/><path d="M14 13.5 16 20.5l3.5-1-1.5-7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
  replay: '<path d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4"/><path d="M4.5 4.5v4h4"/>',
  edit: '<path d="m4.5 19.5 1-4L16 5l3 3L8.5 18.5z"/><path d="m14 7 3 3"/>',
  trash: '<path d="M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7"/>',
  send: '<path d="M4 12 20 4.5 16 20l-4-6z"/><path d="m12 14 8-9.5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.75"/>',
  user: '<circle cx="12" cy="8.5" r="3.75"/><path d="M4.5 20c1-4 4-5.5 7.5-5.5s6.5 1.5 7.5 5.5"/>',
  dot: '<circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>',
};

export function icon(name, size = 18) {
  return raw(
    `<svg class="icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || ''}</svg>`,
  );
}

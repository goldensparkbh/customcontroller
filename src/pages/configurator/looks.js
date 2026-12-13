/*
 * Ready-made colour themes and "surprise me" builds for the configurator.
 * A theme names a colour per part; it is matched against the live catalog by name first,
 * then by the nearest hex, so it keeps working when the admin adds or renames colours.
 */
import { isOut } from './catalog.js';

/* custom (textured) colours carry #ffffff in the DB: give them their real tone for matching + UI */
export const NAMED_HEX = {
  crimson: '#9b1b30', gold: '#c9a227', charcoal: '#3a3f47', 'carbon fiber': '#231f1f',
};

const norm = (s) => String(s || '').trim().toLowerCase();
const plain = (s) => norm(s).replace(/^(matte|original)\s+/, '');

export function entryHex(entry) {
  if (!entry) return null;
  const named = NAMED_HEX[plain(entry.name)];
  if (named) return named;
  return /^#?[0-9a-f]{6}$/i.test(String(entry.hex || '')) ? (entry.hex.startsWith('#') ? entry.hex : `#${entry.hex}`) : null;
}

function rgb(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function dist(a, b) {
  const [r1, g1, b1] = rgb(a); const [r2, g2, b2] = rgb(b);
  const rm = (r1 + r2) / 2;
  return Math.sqrt((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2);
}

/** Best colour entry of `part` for a wanted colour name (and hex fallback). */
export function findColor(part, name, hex) {
  if (!part) return null;
  const pool = part.colors.filter((c) => !isOut(c));
  if (!pool.length) return null;
  const want = plain(name);
  const wantTrans = /^transparent\s/.test(want);
  const exact = pool.find((c) => plain(c.name) === want);
  if (exact) return exact;
  const loose = pool.find((c) => plain(c.name).replace(/^transparent\s+/, '') === want.replace(/^transparent\s+/, '') && /^transparent\s/.test(plain(c.name)) === wantTrans);
  if (loose) return loose;
  if (!hex) return null;
  let best = null; let bestD = Infinity;
  pool.forEach((c) => {
    const h = entryHex(c);
    if (!h || (/^transparent\s/.test(plain(c.name)) !== wantTrans)) return;
    const d = dist(h, hex);
    if (d < bestD) { best = c; bestD = d; }
  });
  return bestD < 160 ? best : null;
}

/* name per part, hex used for matching fallback and for the chip dots */
export const LOOKS = [
  {
    id: 'midnight', ar: 'منتصف الليل', en: 'Midnight', dots: ['#171717', '#781fa8', '#ffffff'],
    parts: { shell: 'Black', trimpiece: 'Purple', Buttons: 'White', 'Touch Pad': 'Black', 'PS Logo': 'Purple', Sticks: 'Purple', Triggers: 'Purple', backshell: 'Black' },
  },
  {
    id: 'arctic', ar: 'الجليد', en: 'Arctic', dots: ['#ffffff', '#3fbad9', '#e0e0e0'],
    parts: { shell: 'White', trimpiece: 'Sky Blue', Buttons: 'Sky Blue', 'Touch Pad': 'White', 'PS Logo': 'Sky Blue', Sticks: 'White', Triggers: 'Sky Blue', backshell: 'Sky Blue' },
  },
  {
    id: 'crimson', ar: 'قرمزي', en: 'Crimson', dots: ['#9b1b30', '#171717', '#ec1818'],
    parts: { shell: 'Crimson', trimpiece: 'Black', Buttons: 'Black', 'Touch Pad': 'Black', 'PS Logo': 'Red', Sticks: 'Red', Triggers: 'Red', backshell: 'Crimson' },
  },
  {
    id: 'gold', ar: 'ذهبي ملكي', en: 'Royal Gold', dots: ['#c9a227', '#171717', '#efca16'],
    parts: { shell: 'Gold', trimpiece: 'Black', Buttons: 'Black', 'Touch Pad': 'Black', 'PS Logo': 'Yellow', Sticks: 'Black', Triggers: 'Black', backshell: 'Gold' },
  },
  {
    id: 'sakura', ar: 'ساكورا', en: 'Sakura', dots: ['#ff1a62', '#ffffff', '#ff7aa8'],
    parts: { shell: 'Pink', trimpiece: 'White', Buttons: 'White', 'Touch Pad': 'Pink', 'PS Logo': 'White', Sticks: 'White', Triggers: 'Pink', backshell: 'Pink' },
  },
  {
    id: 'royal', ar: 'أزرق ملكي', en: 'Royal Blue', dots: ['#111c98', '#ffffff', '#3fbad9'],
    parts: { shell: 'Royal Blue', trimpiece: 'White', Buttons: 'White', 'Touch Pad': 'Royal Blue', 'PS Logo': 'White', Sticks: 'Royal Blue', Triggers: 'White', backshell: 'Royal Blue' },
  },
  {
    id: 'toxic', ar: 'سام', en: 'Toxic', dots: ['#171717', '#70e147', '#303030'],
    parts: { shell: 'Black', trimpiece: 'Green', Buttons: 'Green', 'Touch Pad': 'Black', 'PS Logo': 'Green', Sticks: 'Green', Triggers: 'Green', backshell: 'Black' },
  },
  {
    id: 'ghost', ar: 'شفاف', en: 'Ghost', dots: ['#303030', '#d9d9d9', '#7d28c3'],
    parts: { shell: 'Transparent Black', trimpiece: 'Transparent Black', Buttons: 'Transparent White', 'Touch Pad': 'Transparent Black', 'PS Logo': 'Transparent Vibrant Purple', Sticks: 'Transparent Black', Triggers: 'Transparent Black', backshell: 'Transparent Black' },
  },
];

const HEX_OF = {
  black: '#171717', white: '#ffffff', purple: '#781fa8', 'sky blue': '#3fbad9', crimson: '#9b1b30', red: '#ec1818',
  gold: '#c9a227', yellow: '#efca16', pink: '#ff1a62', 'royal blue': '#111c98', green: '#70e147',
  'transparent black': '#303030', 'transparent white': '#d9d9d9', 'transparent vibrant purple': '#7d28c3',
};

/** colours map { partId: entryId } for a theme against this catalog */
export function buildLook(look, cat) {
  const colors = {};
  Object.entries(look.parts).forEach(([pid, name]) => {
    const e = findColor(cat.partsById[pid], name, HEX_OF[norm(name)]);
    if (e) colors[pid] = e.id;
  });
  return colors;
}

/* "surprise me": a main colour + an accent, spread the way real custom builds look */
const SURPRISE_NAMES = ['Black', 'White', 'Red', 'Purple', 'Pink', 'Royal Blue', 'Sky Blue', 'Yellow', 'Green', 'Crimson', 'Gold', 'Charcoal'];
const ACCENT_NAMES = ['White', 'Black', 'Red', 'Purple', 'Pink', 'Sky Blue', 'Yellow', 'Green', 'Royal Blue'];
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function surpriseBuild(cat) {
  const shell = cat.partsById.shell;
  const mains = SURPRISE_NAMES.filter((n) => findColor(shell, n));
  const main = pick(mains.length ? mains : SURPRISE_NAMES);
  const accents = ACCENT_NAMES.filter((n) => n !== main && !(main === 'Crimson' && n === 'Red') && !(main === 'Gold' && n === 'Yellow'));
  const accent = pick(accents);
  const neutral = main === 'Black' || main === 'Charcoal' ? accent : (Math.random() < 0.5 ? 'Black' : accent);
  const plan = {
    shell: main, backshell: Math.random() < 0.75 ? main : accent, trimpiece: Math.random() < 0.5 ? neutral : accent,
    Buttons: accent, Sticks: Math.random() < 0.6 ? accent : neutral, Triggers: accent, 'Touch Pad': Math.random() < 0.5 ? main : neutral,
    'PS Logo': accent,
  };
  const colors = {};
  Object.entries(plan).forEach(([pid, name]) => {
    const e = findColor(cat.partsById[pid], name, HEX_OF[norm(name)]);
    if (e) colors[pid] = e.id;
  });
  return colors;
}

/** the colour that should tint the stage light: shell first, then the most visible parts */
export function accentHex(selection) {
  const order = ['shell', 'backshell', 'trimpiece', 'Buttons', 'Sticks', 'Triggers', 'Touch Pad', 'PS Logo'];
  for (const id of order) {
    const s = selection.find((x) => x.part.id === id);
    const h = s && s.color ? entryHex(s.color) : null;
    if (h && h.toLowerCase() !== '#ffffff' && h.toLowerCase() !== '#171717' && h.toLowerCase() !== '#000000') return h;
  }
  return null;
}

/* tap targets on the controller image (percent of the 16:11 frame) */
export const HOTSPOTS = {
  front: [
    { part: 'Touch Pad', x: 50, y: 13 },
    { part: 'Buttons', x: 83, y: 24 },
    { part: 'Sticks', x: 36.5, y: 40 },
    { part: 'PS Logo', x: 50, y: 43.5 },
    { part: 'trimpiece', x: 50, y: 56 },
    { part: 'shell', x: 12, y: 52 },
  ],
  back: [
    { part: 'Triggers', x: 20, y: 9 },
    { part: 'backshell', x: 50, y: 38 },
  ],
};

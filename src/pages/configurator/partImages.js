/*
 * Light copies of the part pictures. The originals in storage are 1-3 MB PNGs, so a full theme
 * was ~15 MB on a phone. partImages.json maps an original file name to its webp copy in
 * /assets/parts (l = stage size, s = thumbnail). Pictures uploaded later are not in the map
 * and simply load from their original address.
 */
import MAP from './partImages.json';

const slugOf = (url) => MAP[String(url || '').split('?')[0].split('/').pop()];

export function stageSrc(url) {
  const s = slugOf(url);
  return s ? `/assets/parts/l/${s}.webp` : url;
}
export function thumbSrc(url) {
  const s = slugOf(url);
  return s ? `/assets/parts/s/${s}.webp` : url;
}
export const THUMB_BASE = '/assets/parts/s/base-front.webp';

/* ---------- which part is under the finger ---------- */

/* top-most first; r = extra reach around small parts, in percent of the picture width */
const HITS = {
  front: [
    { part: 'PS Logo', mask: 'ps-logo', r: 3 },
    { part: 'Sticks', mask: 'sticks', r: 1.5 },
    { part: 'Buttons', mask: 'buttons', r: 3 },
    { part: 'Touch Pad', mask: 'touch-pad', r: 0 },
    { part: 'trimpiece', mask: 'trimpiece', r: 0 },
    { part: 'shell', mask: 'shell', r: 1.5 },
  ],
  back: [
    { part: 'Triggers', mask: 'triggers-back', r: 2 },
    { part: 'backshell', mask: 'backshell-back', r: 1.5 },
  ],
};

export const maskUrl = (partId, side) => {
  const h = HITS[side].find((x) => x.part === partId);
  if (h) return `/assets/parts/mask/${h.mask}.webp`;
  return partId === 'Triggers' && side === 'front' ? '/assets/parts/mask/triggers.webp' : null;
};

const alpha = {};
function loadAlpha(name) {
  if (!alpha[name]) {
    alpha[name] = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        resolve({ w: c.width, h: c.height, data: ctx.getImageData(0, 0, c.width, c.height).data });
      };
      img.onerror = () => resolve(null);
      img.src = `/assets/parts/mask/${name}.webp`;
    });
  }
  return alpha[name];
}

export function warmHits() { [...HITS.front, ...HITS.back].forEach((h) => loadAlpha(h.mask)); }

/** Part id at (x, y), both 0..1 of the picture, or null outside the controller. */
export async function partAt(x, y, side) {
  for (const h of HITS[side]) {
    const m = await loadAlpha(h.mask);
    if (!m) continue;
    const cx = x * m.w; const cy = y * m.h; const r = (h.r / 100) * m.w;
    for (let ring = 0; ring <= 2; ring += 1) {
      const steps = ring ? 10 : 1;
      for (let i = 0; i < steps; i += 1) {
        const a = (i / steps) * Math.PI * 2;
        const px = Math.round(cx + Math.cos(a) * r * (ring / 2));
        const py = Math.round(cy + Math.sin(a) * r * (ring / 2));
        if (px >= 0 && py >= 0 && px < m.w && py < m.h && m.data[(py * m.w + px) * 4 + 3] > 90) return h.part;
      }
      if (!r) break;
    }
  }
  return null;
}

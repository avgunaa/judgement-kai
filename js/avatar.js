// Avatars: original cartoon faces drawn as SVG from a short code like "2.0.0.1.1.3.4",
// one number per part, in the order of PARTS. Only the code is stored and shared.
// To add an option, add it at the END of its list so existing avatars keep their look.

const SKIN = ['#fbd7b5', '#eeb98a', '#d99a66', '#b97443', '#8f5530', '#74462a'];
const TINT = ['#1d1a1f', '#4a2c1c', '#8a4b24', '#c0392b', '#e0b04c', '#b9bcc4', '#3d7bd9', '#e667a8'];
const BACK = [['#f2c14e', '#1f7a50'], ['#7cc4ff', '#c22a2f'], ['#f59a8b', '#27407a'], ['#9be0b0', '#7a3fa0'],
  ['#c9a6f2', '#e08a1e'], ['#f7f1df', '#17603f'], ['#ff9f43', '#22313f'], ['#4fc7c0', '#f2c14e']]; // backdrop, shirt
const INK = '#151419';

// Hair and hats: back() is drawn behind the head, front() over it. c is the hair colour; hats take the shirt's colour, w.
const HAIR = [
  { front: (c) => `<path fill="${c}" d="M18 30C16 14 25 9 33 9s15 6 13 21c-2-6-4-9-7-10-6 3-13 3-17 1-2 2-3 5-4 9Z"/>` }, // short
  { front: (c) => `<path fill="${c}" d="M18 31C15 15 24 8 34 9c9 0 14 8 12 21-1-5-3-8-5-10-8 0-15-2-19-6 1 5-3 9-4 17Z"/>` }, // side part
  { front: (c) => `<g fill="${c}"><circle cx="20" cy="21" r="6"/><circle cx="26" cy="14" r="6.5"/><circle cx="35" cy="12" r="6.5"/><circle cx="42" cy="17" r="6"/><circle cx="45" cy="24" r="4.5"/><circle cx="18" cy="27" r="3.5"/></g>` }, // curly
  { back: (c) => `<path fill="${c}" d="M15 52C13 40 14 26 18 18c5-10 23-10 28 0 4 8 5 22 3 34Z"/>`, front: (c) => `<path fill="${c}" d="M18 31c-2-13 5-21 14-21s16 8 14 21c-1-6-6-10-14-14-3 6-12 7-14 14Z"/>` }, // long
  { front: (c) => `<circle cx="32" cy="7.5" r="6" fill="${c}"/><path fill="${c}" d="M18 29c-1-12 5-18 14-18s15 6 14 18c-3-7-8-10-14-10s-11 3-14 10Z"/>` }, // bun
  { back: (c) => `<path fill="${c}" d="M43 20c9 3 11 14 8 22-1 4 1 8-3 12-3-3-5-6-4-11 1-7 1-13-3-18Z"/>`, front: (c) => `<path fill="${c}" d="M18 30c-2-13 5-20 14-20s16 7 14 20c-2-7-4-9-8-11-6 3-16 2-20 11Z"/>` }, // ponytail
  { front: (c) => `<path fill="${c}" d="M18 29 15 17l7 2 1-9 7 5 5-8 4 8 7-3-1 8 5 1-4 9c-3-7-7-9-14-9s-11 2-14 8Z"/>` }, // spiky
  { front: () => '' }, // bald
  { hat: true, front: (c, w) => `<path fill="${w}" d="M16 27C13 12 23 6 32 6s19 6 16 21c-3-4-9-7-16-7s-13 3-16 7Z"/><path fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.6" d="M18 22c8-2 16-6 22-13M17 17c7-1 13-4 17-10M25 20c8-1 16-4 21-8"/><circle cx="32" cy="15" r="2.2" fill="#f2c14e"/>` }, // turban
  { hat: true, front: (c, w) => `<path fill="${w}" d="M17 23c0-9 6-14 15-14s15 5 15 14Z"/><path fill="${w}" d="M15 22h38c2 0 2 4-1 4H16Z"/><path fill="rgba(0,0,0,.22)" d="M17 22h36c1 0 1 2 0 2H17Z"/><circle cx="32" cy="9" r="1.7" fill="#fff"/>` }, // cap
];
const eye = (x) => `<circle cx="${x}" cy="30" r="2.2" fill="${INK}"/>`;
const line = (d, w = 2) => `<path fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" d="${d}"/>`;
const EYES = [
  eye(26) + eye(38), // plain
  line('M23 31c1-3 5-3 6 0M35 31c1-3 5-3 6 0'), // happy
  `<g fill="#fff" stroke="${INK}" stroke-width="1"><circle cx="26" cy="30" r="4"/><circle cx="38" cy="30" r="4"/></g><circle cx="26.5" cy="30.5" r="1.8" fill="${INK}"/><circle cx="38.5" cy="30.5" r="1.8" fill="${INK}"/>`, // wide
  line('M23 30h6M35 30h6'), // sleepy
  eye(26) + line('M35 31c1-3 5-3 6 0'), // wink
  eye(26) + eye(38) + line('M22 25l6 2M42 25l-6 2'), // fierce
  eye(26) + eye(38) + line('M22 25.5c2-2 5-2 6-1M36 22.5c2-2 5-1 6 1'), // raised eyebrow
];
const MOUTH = [
  line('M27 38c2 3 8 3 10 0'), // smile
  `<path fill="#fff" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round" d="M26 37h12c0 8-12 8-12 0Z"/>`, // grin
  line('M28 39h8'), // straight
  line('M27 39c4 1 8 0 10-3'), // smirk
  `<ellipse cx="32" cy="39.5" rx="2.8" ry="3.2" fill="${INK}"/>`, // surprised
  `<path fill="${INK}" d="M26 37h12c0 8-12 8-12 0Z"/><path fill="#f0707a" d="M29 41c1-2 5-2 6 0 0 5-6 5-6 0Z"/>`, // tongue out
  line('M27 40c2-3 8-3 10 0'), // frown
];
const EXTRA = [
  () => '', // nothing
  () => `<g fill="rgba(255,255,255,.25)" stroke="${INK}" stroke-width="1.7"><circle cx="25.5" cy="30" r="5"/><circle cx="38.5" cy="30" r="5"/></g>${line('M30.5 30h3M18 29l2.5 1M46 29l-2.5 1', 1.7)}`, // glasses
  () => `<path fill="${INK}" d="M18 26h28v2c-1 0-1 7-7 7-4 0-5-4-6-6h-2c-1 2-2 6-6 6-6 0-6-7-7-7Z"/><path stroke="rgba(255,255,255,.5)" stroke-width="1.3" stroke-linecap="round" d="M23 28.5l-1.5 3M36.5 28.5l-1.5 3"/>`, // sunglasses
  (c) => `<path fill="${c}" d="M32 35c-3-2-7-1-9 1-1 1-3 1-4-1 0 4 4 5 7 4 2 0 5-1 6-2 1 1 4 2 6 2 3 1 7 0 7-4-1 2-3 2-4 1-2-2-6-3-9-1Z"/>`, // big moustache
  (c) => `<path fill="${c}" d="M19 32c0 15 6 18 13 18s13-3 13-18c-2 3-4 3-6 3-4-2-10-2-14 0-2 0-4 0-6-3Zm8 7c2-2 8-2 10 0-1 4-9 4-10 0Z" fill-rule="evenodd"/>`, // beard
  () => `<circle cx="32" cy="23.5" r="1.8" fill="#c22a2f"/>`, // pottu
  () => `<g fill="#f2c14e"><circle cx="18" cy="36.5" r="2"/><circle cx="46" cy="36.5" r="2"/></g>`, // earrings
  () => `<path fill="none" stroke="#33343d" stroke-width="3" d="M17 30C15 3 49 3 47 30"/><rect x="13" y="26" width="6" height="11" rx="3" fill="#c22a2f"/><rect x="45" y="26" width="6" height="11" rx="3" fill="#c22a2f"/>`, // headphones
];

export const PARTS = [
  { id: 'skin', label: 'Skin', n: SKIN.length }, { id: 'hair', label: 'Hair or hat', n: HAIR.length }, { id: 'tint', label: 'Hair colour', n: TINT.length },
  { id: 'eyes', label: 'Eyes', n: EYES.length }, { id: 'mouth', label: 'Mouth', n: MOUTH.length }, { id: 'extra', label: 'Extras', n: EXTRA.length },
  { id: 'back', label: 'Colours', n: BACK.length },
];
/** Ready-made looks to start from. */
export const PRESETS = ['3.0.0.0.0.3.0', '2.3.0.1.0.5.2', '1.1.1.4.3.1.1', '4.8.0.6.1.4.1', '3.5.0.1.1.6.3', '5.2.0.0.1.7.4', '0.4.4.2.4.0.7', '4.7.0.5.2.2.5', '2.9.6.4.5.0.0', '1.6.2.5.3.0.3'];

/** Read a code into numbers, or null if it isn't a valid avatar (it may come from another player). */
function parse(code) {
  const v = typeof code === 'string' && /^\d{1,2}(\.\d{1,2}){6}$/.test(code) ? code.split('.').map(Number) : null;
  return v && v.every((x, i) => x < PARTS[i].n) ? v : null;
}
export const isAvatar = (code) => !!parse(code);
export const randomAvatar = () => PARTS.map((p) => Math.floor(Math.random() * p.n)).join('.');
/** Step one part forwards or backwards, round and round. */
export function step(code, part, by) {
  const v = parse(code) || parse(PRESETS[0]);
  v[part] = (v[part] + by + PARTS[part].n) % PARTS[part].n;
  return v.join('.');
}
/** Would changing this part do anything? (Hair colour doesn't for a bald or hatted head without a beard or moustache.) */
export function matters(code, part) {
  const v = parse(code);
  return !v || PARTS[part].id !== 'tint' || !(HAIR[v[1]].hat || v[1] === 7) || v[5] === 3 || v[5] === 4;
}
/** A steady stand-in for someone without an avatar, picked from their id. */
export function fallback(id) {
  let h = 7;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PRESETS[h % PRESETS.length];
}

const cache = new Map();
export function avatarSvg(code) {
  if (cache.has(code)) return cache.get(code);
  const [skin, hair, tint, eyes, mouth, extra, back] = parse(code) || parse(PRESETS[0]);
  const s = SKIN[skin], c = TINT[tint], [bg, shirt] = BACK[back], H = HAIR[hair];
  const svg = `<svg class="av" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect width="64" height="64" fill="${bg}"/>${H.back ? H.back(c) : ''}
    <path fill="${shirt}" d="M8 66c0-13 10-18 24-18s24 5 24 18Z"/><path fill="${s}" d="M27 42h10v8c0 5-10 5-10 0Z"/><path fill="rgba(0,0,0,.14)" d="M27 45c3 3 7 3 10 0v2c-3 3-7 3-10 0Z"/>
    <g fill="${s}"><circle cx="18.5" cy="31" r="3.3"/><circle cx="45.5" cy="31" r="3.3"/><path d="M18.5 27C18.5 16 24 12 32 12s13.5 4 13.5 15c0 12-6 19-13.5 19s-13.5-7-13.5-19Z"/></g>
    ${extra === 4 ? EXTRA[4](c) : ''}${EYES[eyes]}${MOUTH[mouth]}${H.front(c, shirt)}${extra === 4 ? '' : EXTRA[extra](c)}</svg>`;
  if (cache.size > 400) cache.clear();
  cache.set(code, svg);
  return svg;
}

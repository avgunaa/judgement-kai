// Reactions: a 😀 button that opens a picker of emojis and your own GIF pack.
// Whatever someone sends pops up over their seat on everyone's screen.
//
// GIFs come from gifs/gifs.json (see the README): only files listed there can
// be shown, so nobody can make the table display an image from elsewhere.

export const EMOJIS = [
  '😂', '🤣', '🔥', '😎', '😱', '😭', '🤯', '💀', '👏', '🙏', '🤡', '😡',
  '🤦', '🧨', '👋', // facepalm, matchstick (closest emoji: firecracker), wave
  '🙄', '😤', '🥲', '🫡', '🤫', '👀', '🤝', '🎉', '😈',
  '❤️', '😘', '😨', '🍿', '🥊', '😮', // heart, kiss, scared, popcorn, fight, surprise
  '🫳', '🎯', '🤔', '🤞', '😴', '💪', // palm down, bullseye, thinking, fingers crossed, asleep, strong
];
// Word reactions, by table type (chosen when the table is created). Edit these lists to change
// them (keep each under 20 characters). They travel like emojis, so no Firebase changes are needed.
export const WORDS_BY_MODE = {
  private: ['Sekar', 'Blitz', 'Cut', 'Douglas'], // Tam version: your group's own
  public: ['Sketch', 'Blitz', 'Cut', 'Aces'], // Gen version
};
let WORDS = WORDS_BY_MODE.private;

/** Use the word reactions for this table type ('private' or 'public'). */
export function setMode(m) {
  const next = WORDS_BY_MODE[m === 'public' ? 'public' : 'private'];
  if (next === WORDS) return;
  WORDS = next;
  if (picker && !picker.hidden) paint();
}
const COOLDOWN = 2000; // ms between reactions from one player
export const MAX_TEXT = 20; // characters in a custom message

/** A custom message as it may be sent and shown: one line, no hidden control characters, at most MAX_TEXT characters. */
export const cleanText = (s) => Array.from(String(s ?? '')
  .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
  .replace(/\s+/g, ' ').trim()).slice(0, MAX_TEXT).join('');
const FILE_OK = /^[\w.-]+\.(gif|webp|png|jpe?g)$/i;

let gifs = []; // [{file, label}]
let send = null; // (kind, value) => void, set by init()
let ui, picker, layer;
const GIF_EMPTY = '<p class="react-empty">No GIFs yet. Upload one to the <code>gifs</code> folder on GitHub and list it in <code>gifs/gifs.json</code> (see <code>gifs/README.md</code>).</p>';
let tab = 'emoji'; // 'emoji' | 'text' | 'gif' (GIFs only if the pack has any)
let draft = ''; // the message being typed, kept if the picker closes
let lastSent = 0;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

export function init(onSend) {
  send = onSend;
  ui = document.createElement('div');
  ui.className = 'react-ui';
  ui.hidden = true;
  ui.innerHTML = `<div class="react-pick" role="dialog" aria-label="Send a reaction" hidden></div>
    <button class="react-btn" type="button" aria-label="Send a reaction" aria-expanded="false">😀</button>`;
  picker = ui.querySelector('.react-pick');
  layer = document.createElement('div');
  layer.className = 'react-layer';
  layer.setAttribute('aria-live', 'polite');
  document.body.append(ui, layer);

  ui.querySelector('.react-btn').addEventListener('click', () => toggle());
  picker.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) { tab = t.dataset.tab; paint(); return; }
    if (e.target.closest('[data-send-text]')) { sendText(); return; }
    const b = e.target.closest('[data-kind]');
    if (b) trySend(b.dataset.kind, b.dataset.v);
  });
  // The message box: at most MAX_TEXT characters (emoji count as one), with a live counter.
  picker.addEventListener('input', (e) => {
    if (!e.target.matches('.react-text')) return;
    const chars = Array.from(e.target.value);
    if (chars.length > MAX_TEXT) e.target.value = chars.slice(0, MAX_TEXT).join('');
    draft = e.target.value;
    const n = picker.querySelector('.react-count');
    if (n) n.textContent = `${Array.from(draft).length}/${MAX_TEXT}`;
  });
  picker.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.react-text')) { e.preventDefault(); sendText(); } });
  document.addEventListener('pointerdown', (e) => { if (!picker.hidden && !ui.contains(e.target)) toggle(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !picker.hidden) toggle(false); });

  fetch('gifs/gifs.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : []))
    .then((list) => {
      gifs = (Array.isArray(list) ? list : [])
        .filter((g) => g && typeof g.file === 'string' && FILE_OK.test(g.file))
        .map((g) => ({ file: g.file, label: String(g.label || g.file) }))
        .slice(0, 60);
      if (!picker.hidden) paint();
    })
    .catch(() => {});
}

function trySend(kind, v) {
  const now = Date.now();
  if (now - lastSent < COOLDOWN) { picker.classList.add('wait'); setTimeout(() => picker.classList.remove('wait'), 400); return false; }
  lastSent = now;
  toggle(false);
  send(kind, v);
  return true;
}

function sendText() {
  const v = cleanText(draft);
  if (!v) { picker.querySelector('.react-text')?.focus(); return; }
  if (trySend('text', v)) draft = '';
}

function toggle(force) {
  const open = force ?? picker.hidden;
  picker.hidden = !open;
  ui.querySelector('.react-btn').setAttribute('aria-expanded', String(open));
  if (open) paint();
}

function paint() {
  const tabs = `<div class="react-tabs"><button type="button" data-tab="emoji" class="${tab === 'emoji' ? 'on' : ''}">Reactions</button>
    <button type="button" data-tab="text" class="${tab === 'text' ? 'on' : ''}">Message</button>
    <button type="button" data-tab="gif" class="${tab === 'gif' ? 'on' : ''}">GIFs</button></div>`;
  let body;
  if (tab === 'text') {
    body = `<div class="react-msg"><input class="react-text" type="text" value="${esc(draft)}" placeholder="Say something…" aria-label="Message, up to ${MAX_TEXT} characters" autocomplete="off" enterkeyhint="send">
      <button type="button" class="btn slim" data-send-text>Send</button></div>
      <p class="react-hint"><span class="react-count">${Array.from(draft).length}/${MAX_TEXT}</span> · pops up over your seat for everyone</p>`;
  } else if (tab === 'emoji') {
    body = `<div class="react-words">${WORDS.map((w) => `<button type="button" class="react-word" data-kind="emoji" data-v="${esc(w)}" aria-label="Send ${esc(w)}">${esc(w)}</button>`).join('')}</div>`
      + `<div class="react-grid">${EMOJIS.map((e) => `<button type="button" class="react-emoji" data-kind="emoji" data-v="${e}" aria-label="Send ${e}">${e}</button>`).join('')}</div>`;
  } else if (!gifs.length) {
    body = GIF_EMPTY;
  } else {
    body = `<div class="react-grid gifs">${gifs.map((g) => `<button type="button" class="react-gif" data-kind="gif" data-v="${esc(g.file)}" title="${esc(g.label)}" aria-label="Send GIF: ${esc(g.label)}"><img src="gifs/${esc(g.file)}" alt="" loading="lazy"></button>`).join('')}</div>`;
  }
  picker.innerHTML = tabs + body;
  // A GIF listed in gifs.json whose file hasn't been uploaded yet: hide it rather than show a broken picture.
  for (const img of picker.querySelectorAll('.react-gif img')) {
    img.addEventListener('error', () => {
      img.closest('.react-gif')?.remove();
      const grid = picker.querySelector('.react-grid.gifs');
      if (grid && !grid.children.length) grid.outerHTML = GIF_EMPTY;
    });
  }
  if (tab === 'text') { const t = picker.querySelector('.react-text'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
}

/** Show or hide the 😀 button. */
export function setAvailable(on) {
  if (!ui) return;
  ui.hidden = !on;
  if (!on) toggle(false);
}

/**
 * Pop a reaction over seat i (the .seat[data-p=i] element), or as a toast at the
 * bottom of the screen when there's no seat to point at (e.g. in the lobby).
 */
export function show(i, kind, v, name) {
  if (!layer) return;
  let inner;
  if (kind === 'emoji' && EMOJIS.includes(v)) inner = `<span class="r-emoji">${v}</span>`;
  else if (kind === 'text' && cleanText(v) === v && v) inner = `<span class="r-text">${esc(v)}</span>`;
  else if (kind === 'emoji' && WORDS.includes(v)) { inner = `<span class="r-word">${esc(v)}</span>`; kind = 'word'; }
  else if (kind === 'gif' && FILE_OK.test(v) && gifs.some((g) => g.file === v)) {
    const g = gifs.find((x) => x.file === v);
    inner = `<img class="r-gif" src="gifs/${esc(v)}" alt="${esc(g.label)}">`;
  } else return; // unknown reaction: ignore it

  const el = document.createElement('div');
  const seat = i >= 0 ? document.querySelector(`.seat[data-p="${i}"]`) : null;
  if (seat) {
    const r = seat.getBoundingClientRect();
    el.className = `bubble ${kind}`;
    el.innerHTML = inner;
    // Emojis rise from the top of the seat; GIFs pop up centred on it so they never leave the screen.
    el.style.top = `${(kind === 'gif' ? r.top + r.height / 2 : r.top) + window.scrollY}px`;
    layer.appendChild(el);
    // Keep the whole bubble on screen, however wide it turned out (long messages are wider).
    const half = Math.min(el.offsetWidth / 2, document.documentElement.clientWidth / 2 - 8);
    const x = Math.min(Math.max(r.left + r.width / 2, half + 8), document.documentElement.clientWidth - half - 8);
    el.style.left = `${x + window.scrollX}px`;
  } else {
    el.className = `bubble toast ${kind}`;
    el.innerHTML = `${inner}<span class="r-name">${esc(name || 'Someone')}</span>`;
    layer.appendChild(el);
  }
  setTimeout(() => el.remove(), kind === 'gif' ? 4200 : 3000);
}

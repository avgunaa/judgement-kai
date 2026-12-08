// Reactions: a 😀 button that opens a picker of emojis and your own GIF pack.
// Whatever someone sends pops up over their seat on everyone's screen.
//
// GIFs come from gifs/gifs.json (see the README): only files listed there can
// be shown, so nobody can make the table display an image from elsewhere.

export const EMOJIS = ['😂', '🤣', '🔥', '😎', '😱', '😭', '🤯', '💀', '👏', '🙏', '🤡', '😡'];
// Your group's own word reactions. Edit this list to add more (keep each under 20 characters).
// They travel exactly like emojis, so changing the list needs no Firebase changes.
export const WORDS = ['Sekar', 'Blitz', 'Cut', 'Douglas'];
const COOLDOWN = 2000; // ms between reactions from one player
const FILE_OK = /^[\w.-]+\.(gif|webp|png|jpe?g)$/i;

let gifs = []; // [{file, label}]
let send = null; // (kind, value) => void, set by init()
let ui, picker, layer;
let tab = 'emoji';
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
    const b = e.target.closest('[data-kind]');
    if (!b) return;
    const now = Date.now();
    if (now - lastSent < COOLDOWN) { picker.classList.add('wait'); setTimeout(() => picker.classList.remove('wait'), 400); return; }
    lastSent = now;
    toggle(false);
    send(b.dataset.kind, b.dataset.v);
  });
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

function toggle(force) {
  const open = force ?? picker.hidden;
  picker.hidden = !open;
  ui.querySelector('.react-btn').setAttribute('aria-expanded', String(open));
  if (open) paint();
}

function paint() {
  const tabs = `<div class="react-tabs"><button type="button" data-tab="emoji" class="${tab === 'emoji' ? 'on' : ''}">Reactions</button>
    <button type="button" data-tab="gif" class="${tab === 'gif' ? 'on' : ''}">GIFs</button></div>`;
  let body;
  if (tab === 'emoji') {
    body = `<div class="react-words">${WORDS.map((w) => `<button type="button" class="react-word" data-kind="emoji" data-v="${esc(w)}" aria-label="Send ${esc(w)}">${esc(w)}</button>`).join('')}</div>`
      + `<div class="react-grid">${EMOJIS.map((e) => `<button type="button" class="react-emoji" data-kind="emoji" data-v="${e}" aria-label="Send ${e}">${e}</button>`).join('')}</div>`;
  } else if (!gifs.length) {
    body = '<p class="react-empty">No GIFs yet. Add your own to the <code>gifs</code> folder (see the README).</p>';
  } else {
    body = `<div class="react-grid gifs">${gifs.map((g) => `<button type="button" class="react-gif" data-kind="gif" data-v="${esc(g.file)}" title="${esc(g.label)}" aria-label="Send GIF: ${esc(g.label)}"><img src="gifs/${esc(g.file)}" alt="" loading="lazy"></button>`).join('')}</div>`;
  }
  picker.innerHTML = tabs + body;
}

/** Show or hide the 😀 button (only people seated at a table can react). */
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
    const half = kind === 'gif' ? 84 : kind === 'word' ? 72 : 32; // keep the whole bubble on screen
    const x = Math.min(Math.max(r.left + r.width / 2, half + 8), document.documentElement.clientWidth - half - 8);
    el.style.left = `${x + window.scrollX}px`;
    // Emojis rise from the top of the seat; GIFs pop up centred on it so they never leave the screen.
    el.style.top = `${(kind === 'gif' ? r.top + r.height / 2 : r.top) + window.scrollY}px`;
    el.innerHTML = inner;
  } else {
    el.className = `bubble toast ${kind}`;
    el.innerHTML = `${inner}<span class="r-name">${esc(name || 'Someone')}</span>`;
  }
  layer.appendChild(el);
  setTimeout(() => el.remove(), kind === 'gif' ? 4200 : 3000);
}

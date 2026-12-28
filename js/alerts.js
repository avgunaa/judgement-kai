// Alerts while the game is open: a chime when someone joins the table or it's your turn,
// a short message for joins, and a buzz on phones that support it.
// Phones pause pages in the background, so these don't reach a locked phone.

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
let on = store.get('judgement.alerts') !== 'off';
let ctx = null;
let box = null;
const pageTitle = document.title;

export const isOn = () => on;
export function setOn(v) {
  on = v;
  store.set('judgement.alerts', v ? 'on' : 'off');
  if (v) chime('turn'); else document.title = pageTitle;
}

// Browsers only allow sound after a tap or key press, so get the audio ready then.
// Phones can also suspend it (a call, locking the screen); the next tap brings it back.
function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try {
    if (!ctx) {
      if (navigator.audioSession) navigator.audioSession.type = 'ambient'; // mix with the table music
      ctx = new AC();
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { /* no sound on this device */ }
}
for (const ev of ['pointerup', 'touchend', 'keydown']) document.addEventListener(ev, unlock, { capture: true, passive: true });

const TUNES = { join: [523.25, 783.99], turn: [880, 1108.73, 1318.51] }; // two notes / three quick notes
function chime(kind) {
  // Muting the table music mutes the chimes too.
  if (!ctx || ctx.state !== 'running' || store.get('judgement.muted') === '1') return;
  TUNES[kind].forEach((freq, i) => {
    const t = ctx.currentTime + 0.02 + i * (kind === 'turn' ? 0.09 : 0.15);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + 0.55);
  });
}
const buzz = (pattern) => { try { if (navigator.vibrate) navigator.vibrate(pattern); } catch { /* not supported */ } };

function toast(text) {
  if (!box) {
    box = document.createElement('div');
    box.className = 'alert-box';
    box.setAttribute('role', 'status');
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  el.className = 'alert-toast';
  el.textContent = text;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

const names = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const myTurn = (st, uid) => !!st && (st.phase === 'bid' || st.phase === 'play') && !st.undo && (st.players || [])[st.turn] === uid;

/**
 * Compare the table before and after an update, and alert if someone joined or it just became
 * your turn. queued: you've already picked the card to play, so there's nothing to alert you to.
 */
export function tableChanged(prev, st, uid, queued) {
  const mine = myTurn(st, uid);
  document.title = on && mine && document.hidden ? `● Your turn · ${pageTitle}` : pageTitle;
  if (!on || !prev || !st) return;
  if (prev.phase === 'lobby' && st.phase === 'lobby') {
    const joined = st.players.map((id, i) => ({ id, name: st.names[i] || 'Someone' })).filter((p) => p.id !== uid && !prev.players.includes(p.id));
    if (joined.length) { toast(`${names(joined.map((p) => p.name))} joined the table`); chime('join'); buzz(80); }
  } else if (mine && !myTurn(prev, uid) && !queued) { chime('turn'); buzz([60, 60, 60]); }
}
export const left = () => { document.title = pageTitle; };
document.addEventListener('visibilitychange', () => { if (!document.hidden) document.title = pageTitle; });

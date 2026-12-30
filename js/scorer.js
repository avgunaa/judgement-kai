// "Keep score": a scoreboard for playing with real cards. One phone, no table code, no internet:
// everything is kept in this browser. Rules (trump order, dealer, points) come from engine.js.
//
// A game is { id, n, names, decks, total, dealer, hist, now, fix, over }.
// `now` is the round being filled in: { r, step: 'bid' | 'won', b, w, at }, where -1 means "not
// entered yet" and `at` is the player being entered. `fix` is the same thing for an earlier round
// that's being corrected. Totals are always added up from `hist`, so corrections just work.
import * as E from './engine.js';

const blank = (n) => Array(n).fill(-1);
const sum = (xs) => xs.reduce((a, b) => a + Math.max(b, 0), 0);
const newEntry = (n, r) => ({ r, step: 'bid', b: blank(n), w: blank(n), at: null });

export const newSetup = (first = '') => ({ n: 4, names: [first], decks: 1, rounds: 0, dealer: 0 });
export const decksFor = (s) => (s.n > E.maxPlayers(1) ? 2 : s.decks);
export const roundsFor = (s) => { const top = E.maxRounds(s.n, decksFor(s)); return s.rounds ? Math.min(s.rounds, top) : top; };

export function startGame(s) {
  const names = Array.from({ length: s.n }, (_, i) => (s.names[i] || '').trim().replace(/\s+/g, ' ') || `Player ${i + 1}`);
  return { id: `m${Date.now()}`, n: s.n, names, decks: decksFor(s), total: roundsFor(s), dealer: s.dealer % s.n, hist: [], now: newEntry(s.n, 1), fix: null, over: false };
}
export const dealerOf = (g, r) => (g.dealer + r - 1) % g.n;
/** Seats in bidding order: left of the dealer first, the dealer last. */
export const orderOf = (g, r) => Array.from({ length: g.n }, (_, k) => (dealerOf(g, r) + 1 + k) % g.n);
export const entryOf = (g) => g.fix || g.now;

/** Hands won, with the rest worked out where there's only one possibility. */
export function wonOf(e) {
  const left = e.r - sum(e.w), open = e.w.filter((x) => x < 0).length;
  if (!open || left < 0 || (left > 0 && open > 1)) return e.w;
  return e.w.map((x) => (x < 0 ? left : x)); // nobody left but one, or no hands left for anyone
}
export const valuesOf = (e) => (e.step === 'bid' ? e.b : wonOf(e));

/** Who is being entered now: whoever was tapped, else the next one without a number (or null). */
export function atOf(g) {
  const e = entryOf(g), v = valuesOf(e);
  if (e.at !== null) return e.at;
  const next = orderOf(g, e.r).find((p) => v[p] < 0);
  return next === undefined ? null : next;
}
/** The bid the dealer may not make once everyone else has bid (-1 if any is fine; round 1 is exempt). */
export function barredBid(g, p) {
  const e = entryOf(g);
  if (e.step !== 'bid' || e.r === 1 || p !== dealerOf(g, e.r) || e.b.some((x, i) => x < 0 && i !== p)) return -1;
  return e.r - sum(e.b.filter((_, i) => i !== p));
}
/** What's stopping this step from being finished: 'missing', 'equal' (bids total R), 'total' (hands don't add up), or ''. */
export function problem(g) {
  const e = entryOf(g), v = valuesOf(e);
  if (e.step === 'won' && sum(v) > e.r) return 'total';
  if (v.some((x) => x < 0)) return 'missing';
  if (e.step === 'bid') return e.r > 1 && sum(v) === e.r ? 'equal' : '';
  return sum(v) === e.r ? '' : 'total';
}
export function enter(g, v) {
  const e = entryOf(g), p = atOf(g);
  if (p === null || !Number.isInteger(v) || v < 0 || v > e.r || v === barredBid(g, p)) return false;
  (e.step === 'bid' ? e.b : e.w)[p] = v;
  e.at = null;
  return true;
}
/** Finish this step: bids lead to hands won, and hands won complete the round. */
export function next(g) {
  if (problem(g)) return false;
  const e = entryOf(g);
  e.at = null;
  if (e.step === 'bid') { e.step = 'won'; return true; }
  const w = wonOf(e).slice();
  g.hist[e.r - 1] = { r: e.r, t: E.SUITS[(e.r - 1) % 4], b: e.b.slice(), w, d: e.b.map((b, i) => E.roundPoints(b, w[i])) };
  if (g.fix) { g.fix = null; return true; }
  if (e.r >= g.total) { g.over = true; g.now = null; } else g.now = newEntry(g.n, e.r + 1);
  return true;
}
export function fixRound(g, r) {
  const h = g.hist[r - 1];
  if (!h) return false;
  g.fix = { r, step: 'bid', b: h.b.slice(), w: h.w.slice(), at: null };
  return true;
}
export const scoresOf = (g) => g.names.map((_, i) => g.hist.reduce((t, h) => t + h.d[i], 0));
/** The game in the shape the scoreboard and results pictures use. */
export const asState = (g) => ({ n: g.n, names: g.names, players: g.names.map((_, i) => `p${i}`), decks: g.decks, total: g.total, hist: g.hist, scores: scoresOf(g), gameId: g.id, phase: g.over ? 'over' : 'bid' });

/** Read what was saved, ignoring anything unusable. */
export function load(text, name) {
  try {
    const s = JSON.parse(text), g = s.game;
    const okSetup = s.setup && s.setup.n >= 2 && s.setup.n <= 12 && Array.isArray(s.setup.names);
    const okGame = g && g.names.length === g.n && Array.isArray(g.hist) && (g.over || g.now.b.length === g.n);
    return { setup: okSetup ? s.setup : newSetup(name), game: okGame ? g : null, setting: !okGame || !!s.setting };
  } catch { return { setup: newSetup(name), game: null, setting: true }; }
}

/* ---------- screens ---------- */
// ui: small renderers shared with app.js { esc, balanceH, scoreTable, errH, resultsH }
const step = (id, label, value, act, lo, hi) => `<div class="stepper" role="group" aria-label="${label}">
  <button id="${id}-m" type="button" data-act="${act}" data-v="-1" aria-label="Fewer ${label.toLowerCase()}" ${value <= lo ? 'disabled' : ''}>−</button><b aria-live="polite">${value}</b>
  <button id="${id}-p" type="button" data-act="${act}" data-v="1" aria-label="More ${label.toLowerCase()}" ${value >= hi ? 'disabled' : ''}>+</button></div>`;

function setupH(S, { esc }) {
  const s = S.setup, decks = decksFor(s), top = E.maxRounds(s.n, decks);
  return `<section class="panel"><h2>Score a game with real cards</h2>
    <p class="small mute" style="margin-top:0">Use one phone as the scoreboard. It’s saved in this browser and works without a table or friends joining.</p>
    <div class="set-row"><span>Players</span>${step('ms-n', 'Players', s.n, 'ms-n', 2, E.maxPlayers(2))}</div>
    <p class="small mute" style="margin:12px 0 6px">Names in seating order, going around the way you deal. Tap <b>D</b> for whoever deals first.</p>
    <ol class="ms-names">${Array.from({ length: s.n }, (_, i) => `<li><span class="mute">${i + 1}</span>
      <input id="ms-name-${i}" data-ms-name="${i}" maxlength="16" value="${esc(s.names[i] || '')}" placeholder="Player ${i + 1}" aria-label="Name of player ${i + 1}" autocomplete="off" enterkeyhint="${i < s.n - 1 ? 'next' : 'done'}">
      <button id="ms-d-${i}" type="button" class="ms-d ${s.dealer === i ? 'on' : ''}" data-act="ms-dealer" data-v="${i}" aria-pressed="${s.dealer === i}" aria-label="Player ${i + 1} deals first">D</button></li>`).join('')}</ol>
    <div class="set-row"><span>Decks</span><div class="seg" role="group" aria-label="Number of decks">${[1, 2].map((d) => `<button id="ms-deck-${d}" type="button" data-act="ms-decks" data-v="${d}" class="${decks === d ? 'on' : ''}" aria-pressed="${decks === d}" ${d === 1 && s.n > E.maxPlayers(1) ? 'disabled' : ''}>${d} deck${d > 1 ? 's' : ''}</button>`).join('')}</div></div>
    <div class="set-row"><span>Rounds</span>${step('ms-r', 'Rounds', roundsFor(s), 'ms-rounds', 1, top)}<span class="small mute">up to ${top}</span></div>
    <div class="row" style="margin-top:16px"><button id="ms-start" class="btn" data-act="ms-start">Start scoring</button>
      ${S.game ? '<button class="btn ghost" data-act="ms-back">Back to the last game</button>' : ''}</div>
    ${S.game ? '<p class="small mute" style="margin-bottom:0">Starting a new game replaces the last one’s scoreboard.</p>' : ''}</section>`;
}

function roundH(S, ui) {
  const { esc } = ui, g = S.game, e = entryOf(g), R = e.r, D = dealerOf(g, R), t = E.SUITS[(R - 1) % 4];
  const bidding = e.step === 'bid', v = valuesOf(e), at = atOf(g), scores = scoresOf(g), why = problem(g), barred = at === null ? -1 : barredBid(g, at);
  const nm = (i) => esc(g.names[i]), order = orderOf(g, R), hands = (k) => `${k} hand${k === 1 ? '' : 's'}`;
  const tiles = order.map((p) => {
    const val = v[p], auto = !bidding && e.w[p] < 0 && val >= 0, pts = !bidding && val >= 0 ? E.roundPoints(e.b[p], val) : null;
    return `<button id="ms-t-${p}" type="button" class="ms-tile ${at === p ? 'at' : ''}" data-act="ms-at" data-v="${p}" aria-pressed="${at === p}" aria-label="${nm(p)}: ${val < 0 ? 'not entered' : `${bidding ? 'bid' : 'won'} ${val}`}">
      <span class="ms-who"><span class="ms-nm">${nm(p)}</span>${p === D ? '<span class="tag">D</span>' : ''}</span>
      <span class="ms-sub">${bidding ? `${scores[p]} pts` : `Bid ${e.b[p]}${pts === null ? '' : ` · <span class="${pts > 0 ? 'pos' : 'neg'}">${pts > 0 ? '+' : '−'}${Math.abs(pts)}</span>`}`}</span>
      <span class="ms-val ${auto ? 'auto' : ''}">${val < 0 ? '–' : val}</span></button>`;
  }).join('');
  const left = R - sum(v);
  const ask = at !== null ? `${bidding ? `What did <b>${nm(at)}</b> bid?` : `How many hands did <b>${nm(at)}</b> win?`}`
    : bidding ? 'All bids are in.' : 'Everyone’s hands are in.';
  const tip = why === 'equal' ? `Bids add up to ${R}, which isn’t allowed. ${nm(D)} deals, so that’s the bid to change.`
    : why === 'total' ? `The hands add up to ${sum(v)}, but this round has ${R}. Tap a player to correct it.`
    : barred >= 0 && barred <= R ? `${nm(at)} deals, so can’t bid ${barred}: the bids would add up to ${R}.`
    : bidding ? (R === 1 ? 'Blind round: bids are allowed to add up to 1.' : why === 'missing' ? `Bids so far: ${sum(v)} of ${R}.` : `Bids total ${sum(v)} for ${hands(R)}.`)
    : left > 0 ? `${hands(left)} left to give out.` : 'Tap a player to change a number.';
  const pad = Array.from({ length: R + 1 }, (_, k) => `<button id="ms-k-${k}" type="button" class="${!bidding && at !== null && k === e.b[at] ? 'bid' : ''} ${at !== null && v[at] === k ? 'on' : ''}" data-act="ms-key" data-v="${k}" ${at === null || k === barred ? 'disabled' : ''}>${k}</button>`).join('');
  return `<section class="panel ms-round"><div class="bar"><h2>${g.fix ? `Correcting round ${R}` : `Round ${R} <span class="mute" style="font-size:.7em">of ${g.total}</span>`}</h2>
      ${bidding ? '' : ui.balanceH(e.b, R)}</div>
    <p class="ms-info"><span class="ms-trump ${E.isRed(t) ? 'red' : ''}">${E.SYM[t]}&#xFE0E;</span> <b>${E.SUIT_NAME[t]}</b> trump · ${R} card${R === 1 ? '' : 's'} each · ${nm(D)} deals</p>
    <div class="ms-steps"><span class="${bidding ? 'on' : ''}">1. Bids</span><span class="${bidding ? '' : 'on'}">2. Hands won</span></div>
    <div class="ms-tiles">${tiles}</div>
    <p class="ms-ask" aria-live="polite">${ask}</p>
    <div class="ms-pad" role="group" aria-label="${bidding ? 'Bid' : 'Hands won'}">${pad}</div>
    <p class="small ${why === 'equal' || why === 'total' ? 'ms-bad' : 'mute'} ms-tip">${tip}${!bidding && at !== null && !why.startsWith('t') ? ' The outlined number is their bid.' : ''}</p>
    <div class="row ms-go"><button id="ms-next" class="btn" data-act="ms-next" ${why ? 'disabled' : ''}>${bidding ? 'Bids are in' : g.fix ? 'Save correction' : R >= g.total ? 'Save and finish' : 'Save round'}</button>
      ${bidding ? '' : '<button id="ms-bids" class="btn ghost" data-act="ms-bids">Change bids</button>'}
      ${g.fix ? '<button class="btn ghost" data-act="ms-fix-cancel">Cancel</button>' : ''}</div></section>`;
}

export function scorerH(S, ui) {
  if (S.setting || !S.game) return ui.errH() + setupH(S, ui);
  const g = S.game, st = asState(g);
  let h = ui.errH();
  if (g.over && !g.fix) {
    h += `<section class="panel ms-over">${ui.resultsH(st)}
      <div class="row ms-end"><button class="btn" data-act="ms-new">New game</button>${g.now ? '<button class="btn ghost" data-act="ms-resume">Keep scoring</button>' : ''}</div></section>`;
  } else h += roundH(S, ui);
  if (g.hist.length) h += `<section class="panel"><h2>Scoreboard</h2>${ui.scoreTable(st, true)}</section>`;
  if (!g.fix && !g.over) {
    h += `<div class="row footlinks">${g.hist.length ? '<button class="btn ghost slim" data-act="ms-finish">Finish the game now</button>' : '<button class="btn ghost slim" data-act="ms-new">Back to setup</button>'}</div>`;
  }
  return h;
}

/** Handle a tap. Returns false if it isn't one of ours. */
export function scorerClick(S, act, v) {
  const s = S.setup, g = S.game;
  switch (act) {
    case 'ms-n': s.n = Math.max(2, Math.min(E.maxPlayers(2), s.n + v)); if (s.dealer >= s.n) s.dealer = 0; break;
    case 'ms-dealer': s.dealer = v; break;
    case 'ms-decks': s.decks = v; break;
    case 'ms-rounds': { const top = E.maxRounds(s.n, decksFor(s)), r = Math.max(1, Math.min(top, roundsFor(s) + v)); s.rounds = r === top ? 0 : r; break; }
    case 'ms-start': S.game = startGame(s); S.setting = false; break;
    case 'ms-back': S.setting = false; break;
    case 'ms-new': S.setting = true; if (g.hist.length) s.dealer = dealerOf(g, g.hist.length + 1); break;
    case 'ms-at': entryOf(g).at = v; break;
    case 'ms-key': enter(g, v); break;
    case 'ms-next': next(g); break;
    case 'ms-bids': Object.assign(entryOf(g), { step: 'bid', at: null }); break;
    case 'ms-fix': fixRound(g, v); break;
    case 'ms-fix-cancel': g.fix = null; break;
    case 'ms-finish': g.over = true; break;
    case 'ms-resume': g.over = false; break;
    default: return false;
  }
  return true;
}

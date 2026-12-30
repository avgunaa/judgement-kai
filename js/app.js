// Judgement UI: home screen, invite screen, online lobby and the table.
import * as E from './engine.js';
import { firebaseConfig } from './firebase-config.js';
import * as music from './music.js';
import * as react from './reactions.js';
import * as alerts from './alerts.js';
import * as A from './avatar.js';
import * as scorer from './scorer.js';
import { animateDeal, stopDeal } from './deal.js';
import { resultsPicture } from './picture.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
const configured = !!(firebaseConfig && firebaseConfig.apiKey && !/^PASTE/.test(firebaseConfig.apiKey));

const M = {
  view: 'home', // home | invite | online
  tab: store.get('judgement.tab') === 'score' ? 'score' : 'play', score: scorer.load(store.get('judgement.score'), store.get('judgement.name') || ''),
  net: null, netState: configured ? 'connecting' : 'off', // off | connecting | ready | failed
  uid: null, name: store.get('judgement.name') || '', codeIn: '', err: '', note: '', busy: false,
  code: null, st: null, snap: null, optimistic: null, unsub: null, unsubR: null, pre: null, inviteInfo: null, watching: false, rounds: 0,
  shareText: '', newMode: 'private', avatar: '', avOpen: false, draft: '', panel: '', stats: null, recorded: {}, fbOpen: false, fbText: '', fbName: '', fbSent: false,
};

/* ---------- small renderers ---------- */
function cardH(c, { cls = '', act = false, style = '', attrs = '' } = {}) {
  const s = E.suit(c);
  // One suit symbol per card: the big one in the middle. The corner shows just the rank.
  const inner = `<span class="ix">${esc(E.rankLabel(c))}</span><span class="pip">${E.SYM[s] || ''}</span>`;
  const k = `card${E.isRed(s) ? ' red' : ''} ${cls}`;
  return act
    ? `<button class="${k}" data-act="${act === true ? 'play' : act}" data-c="${esc(c)}" aria-label="${esc(E.rankLabel(c) + ' of ' + E.SUIT_NAME[s])}" style="${style}">${inner}</button>`
    : `<div class="${k}" style="${style}" ${attrs}>${inner}</div>`;
}
const backH = (cls = '', style = '') => `<div class="card back ${cls}" style="${style}" aria-hidden="true"></div>`;

const RULES = `<details class="panel"><summary>How to play</summary><ul>
<li>Round R deals R cards each. Trump goes Clubs, Diamonds, Hearts, Spades and repeats. The dealer moves one seat each round. There are min(10, 52 ÷ players) rounds.</li>
<li><b>Round 1 is blind.</b> You can see everyone’s card except your own, and bid on that. When bidding ends, everyone’s card is turned over. Because it’s down to luck, the bids in round 1 are allowed to add up to 1.</li>
<li><b>Bid:</b> starting left of the dealer, everyone bids 0 to R hands. From round 2 on, the dealer bids last and can’t make the bids add up to R. You can change your bid until the next player bids (the dealer can’t).</li>
<li><b>Play:</b> the first bidder leads. Follow the led suit if you can; otherwise play anything. Highest trump wins, else the highest card of the led suit (ace high). The winner leads the next hand. <b>With 2 decks</b>, if two identical cards tie for the highest, the one played second wins.</li>
<li><b>Undo:</b> right after playing, you can ask to take your card back. Play pauses until everyone else agrees; one “No” keeps it on the table. It’s too late once the next card is played, so whoever completes a hand can’t undo.</li>
<li><b>Score:</b> hit your bid exactly for 10 × bid (a bid of 0 made is 5). Miss by X and lose 10 × X. Highest total at the end wins. <b>Play again</b> shuffles everyone into new seats.</li></ul></details>`;

const errH = () => (M.err ? `<div class="err" role="alert">${esc(M.err)}</div>` : '') + (M.note ? `<div class="note">${esc(M.note)}</div>` : '');

/* ---------- home ---------- */
const tabsH = () => `<div class="tabs" role="tablist" aria-label="Ways to play">${[['play', 'Play online'], ['score', 'Keep score']].map(([v, label]) =>
  `<button type="button" id="tab-${v}" role="tab" data-act="tab" data-v="${v}" aria-selected="${M.tab === v}" class="${M.tab === v ? 'on' : ''}">${label}</button>`).join('')}</div>`;
function homeH() {
  if (M.tab === 'score') return `${tabsH()}${scorer.scorerH(M.score, { esc, balanceH, scoreTable, errH, resultsH: scorerResultsH })}${RULES}`;
  const fan = ['14C', '14D', '14H', '14S'].map((c, i) => cardH(c, { style: `transform:translateX(-50%) rotate(${i * 14 - 21}deg)` })).join('');
  let online;
  if (M.netState === 'off') {
    online = `<p class="small mute">Online play isn’t set up yet: add your Firebase settings to <code>js/firebase-config.js</code> (see the README).</p>`;
  } else if (M.netState === 'connecting') {
    online = '<p class="mute">Connecting…</p>';
  } else if (M.netState === 'failed') {
    online = '<p class="small mute">Couldn’t connect to the game server. Check your connection and reload.</p>';
  } else {
    online = `<p class="small mute">Start a table and send your friends the link or the four-letter code.</p>
      <div class="row">${myAvatarBtn()}<label for="name">Your name</label><input id="name" maxlength="16" value="${esc(M.name)}" placeholder="e.g. Kaipulla" autocomplete="nickname" style="flex:1;max-width:240px"></div>
      <div style="margin-top:10px">${modeSwitch(M.newMode, 'newmode')}</div>
      <div class="row" style="margin-top:10px"><button class="btn" data-act="create" ${M.busy ? 'disabled' : ''}>Start a table</button>
      <span class="mute">or</span><input id="code" maxlength="4" placeholder="Code" value="${esc(M.codeIn)}" style="width:110px;text-transform:uppercase" autocomplete="off">
      <button class="btn ghost" data-act="join" ${M.busy ? 'disabled' : ''}>Join</button>
      <button class="btn ghost" data-act="watch" ${M.busy ? 'disabled' : ''}>Watch</button></div>`;
  }
  return `${tabsH()}<div class="hero"><div><h1>Judgement</h1><p class="mute" style="margin:10px 0 0">Bid how many hands you’ll win, then win exactly that many. 2 to 8 players, or up to 12 with two decks.</p></div><div class="fan">${fan}</div></div>
  ${errH()}
  <section class="panel"><h2>Play online with friends</h2>${online}</section>
  ${RULES}${M.netState === 'ready' ? `${statsH()}
  <div class="row footlinks"><button class="btn ghost slim" data-act="fb-open">💬 Send feedback</button></div>` : ''}`;
}

/* ---------- invite link: straight to the table ---------- */
function inviteH() {
  let body;
  const info = M.inviteInfo; // null while looking; 'missing' | 'started' | 'lobby'
  if (M.netState === 'connecting' || ((M.busy || !info) && !M.err && M.netState === 'ready')) body = '<p class="mute">Finding the table…</p>';
  else if (M.netState !== 'ready') body = '<p>Couldn’t connect to the game server. Check your connection and reload.</p>';
  else if (info === 'missing') body = `<p style="margin:0">There’s no table with code ${esc(M.codeIn)}. It may have closed, or the link may be wrong.</p>`;
  else if (info === 'started') {
    body = `<p style="margin-top:0">This game has already started, so the seats are taken. You can still watch.</p>
      <div class="row"><button class="btn" data-act="watch" ${M.busy ? 'disabled' : ''}>Watch the game</button></div>`;
  } else {
    body = `<div class="row">${myAvatarBtn()}<label for="name">Your name</label><input id="name" maxlength="16" value="${esc(M.name)}" placeholder="e.g. Kaipulla" autocomplete="nickname" style="flex:1;max-width:240px"></div>
      <div class="row" style="margin-top:12px"><button class="btn" data-act="join" ${M.busy ? 'disabled' : ''}>Join as a player</button>
        <button class="btn ghost" data-act="watch" ${M.busy ? 'disabled' : ''}>Just watch</button></div>
      <p class="small mute" style="margin-bottom:0">Watchers see the table live but nobody’s cards, and don’t need a name.</p>`;
  }
  return `<h1 style="font-size:clamp(40px,7vw,64px)">Judgement</h1>
  <p class="mute" style="margin:8px 0 0">You’re invited to table <b style="color:var(--ink);letter-spacing:.1em">${esc(M.codeIn)}</b>.</p>
  ${errH()}<section class="panel">${body}</section>
  <p class="small"><button class="btn ghost slim" data-act="home">Go to the home page instead</button></p>${RULES}`;
}

// Tam version ('private') / Gen version ('public'): which reactions and music the table gets,
// chosen when it's created. Tam is the default.
const tableModeOf = (st) => (st && st.mode === 'public' ? 'public' : 'private');
const modeSwitch = (mode, act) => `<div class="row deckrow"><span>Version</span>
  <div class="seg" role="group" aria-label="Version">
    <button type="button" data-act="${act}" data-v="private" class="${mode === 'public' ? '' : 'on'}" aria-pressed="${mode !== 'public'}">Tam</button>
    <button type="button" data-act="${act}" data-v="public" class="${mode === 'public' ? 'on' : ''}" aria-pressed="${mode === 'public'}">Gen</button></div>
  <span class="small mute">${mode === 'public' ? 'Generic reactions and music, for playing with anyone' : 'Creator’s reactions and playlist'}</span></div>`;

// The 1 deck / 2 decks switch (lobby).
// More than 8 players need two decks, so "1 deck" is unavailable then.
const deckSwitch = (decks, act, disabled = false, players = 0) => `<div class="row deckrow"><span>Cards</span>
  <div class="seg" role="group" aria-label="Number of decks">
    <button type="button" data-act="${act}" data-v="1" class="${decks === 2 ? '' : 'on'}" aria-pressed="${decks !== 2}" ${disabled || players > E.maxPlayers(1) ? 'disabled' : ''}>1 deck</button>
    <button type="button" data-act="${act}" data-v="2" class="${decks === 2 ? 'on' : ''}" aria-pressed="${decks === 2}" ${disabled ? 'disabled' : ''}>2 decks</button></div>
  <span class="small mute">${players > E.maxPlayers(1) ? `More than ${E.maxPlayers(1)} players need two decks · ` : ''}${decks === 2 ? '104 cards, up to 12 players · if two identical cards tie for highest, the one played second wins' : '52 cards, up to 8 players'}</span></div>`;

/* ---------- online lobby ---------- */
function lobbyH(st) {
  const host = st.host === M.uid, n = st.players.length, decks = st.decks === 2 ? 2 : 1, maxR = E.maxRounds(Math.max(n, 2), decks);
  return `<div class="bar"><h2>Table ${esc(M.code)}</h2><span class="row">${bellH()}<button class="btn ghost slim" data-act="leave">Leave</button></span></div>
  ${errH()}
  <section class="panel"><p style="margin-top:0">Friends join with code <b style="font-size:24px;letter-spacing:.12em">${esc(M.code)}</b> or this link:</p>
    <div class="row"><input readonly value="${esc(inviteLink())}" style="flex:1" aria-label="Invite link">${canShare() ? '<button class="btn" data-act="invite">Share invite</button>' : ''}<button class="btn ghost" data-act="copy">Copy invite</button></div></section>
  ${!st.players.includes(M.uid) ? `<section class="panel"><h2>You’re watching</h2>
    ${n < E.maxPlayers(decks) ? `<p class="small mute" style="margin-top:0">Want to play instead? Sit down before the host deals.</p>
    <div class="row">${myAvatarBtn()}<input id="name" maxlength="16" value="${esc(M.name)}" placeholder="e.g. Kaipulla" autocomplete="nickname" aria-label="Your name" style="flex:1;max-width:240px">
      <button class="btn" data-act="sit" ${M.busy ? 'disabled' : ''}>Sit down and play</button></div>` : '<p class="small mute" style="margin:0">The table is full.</p>'}</section>` : ''}
  <section class="panel"><h2>${n} at the table</h2><ul class="seatlist">${st.players.map((id, i) => `<li><span class="who">${id === M.uid ? myAvatarBtn() : `<span class="avc">${avatarOf(st, i)}</span>`}<span>${esc(st.names[i] || 'Player ' + (i + 1))}${id === M.uid ? ' (you)' : ''}${id === st.host ? ' <span class="tag">HOST</span>' : ''}
        ${rematchTag((st.rematch || {})[id])}${readyTag((st.ready || {})[id])}</span></span>
      ${host && id !== st.host ? `<button class="btn ghost slim" data-act="kick" data-uid="${esc(id)}" ${M.busy ? 'disabled' : ''} aria-label="Remove ${esc(st.names[i] || 'player')}">Remove</button>` : ''}</li>`).join('')}</ul>
    ${st.players.includes(M.uid) ? `<div class="row" style="margin:-4px 0 14px">${(st.ready || {})[M.uid]
      ? `<button class="btn ghost" data-act="ready" data-v="0" ${M.busy ? 'disabled' : ''}>✓ You’re ready · undo</button>`
      : `<button class="btn" data-act="ready" data-v="1" ${M.busy ? 'disabled' : ''}>I’m ready</button>`}
      <span class="small mute">${readyCount(st)} of ${n} ready</span></div>` : ''}
    <p class="small mute" style="margin:0 0 10px">${tableModeOf(st) === 'public' ? '<b>Gen version</b>: generic reactions and music.' : '<b>Tam version</b>: creator’s reactions and playlist.'}</p>
    ${host ? deckSwitch(decks, 'decks', M.busy, n) : `<p class="small mute">Playing with ${decks === 2 ? '<b>2 decks</b> (104 cards)' : '1 deck'}.</p>`}
    ${host ? `<div class="row" style="margin-top:12px"><label for="rounds">Rounds</label><input id="rounds" type="number" min="1" max="${maxR}" value="${Math.min(M.rounds || maxR, maxR)}" style="width:90px"><span class="small mute">up to ${maxR} with ${Math.max(n, 2)} players</span></div>
      <div class="row" style="margin-top:12px"><button class="btn" data-act="start" ${n < 2 || M.busy ? 'disabled' : ''}>Deal the first round</button>
      <span class="small mute">${n < 2 ? 'Waiting for at least one more player' : readyCount(st) < n ? `${readyCount(st)} of ${n} ready. You can deal anyway` : 'Everyone’s ready!'}</span></div>`
    : '<p class="mute">Waiting for the host to deal…</p>'}</section>${RULES}`;
}

/* ---------- the table ---------- */
// Once bidding is over: are the bids above (overbid) or below (underbid) the R hands available?
function balanceH(bids, R) {
  const total = bids.reduce((a, b) => a + b, 0), d = total - R;
  const [cls, txt] = d > 0 ? ['over', `Overbid by ${d}`] : d < 0 ? ['under', `Underbid by ${-d}`] : ['even', 'Bids match the hands'];
  return `<span class="balance ${cls}" title="Bids total ${total} for ${R} hand${R === 1 ? '' : 's'}">${txt} <span class="bal-sub">· bids ${total} of ${R}</span></span>`;
}

// ---- Sharing the final scorecard ----
const canShare = () => typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches; // phones and tablets
/** How many bids each player made exactly. */
const hitsOf = (st) => st.scores.map((_, i) => st.hist.filter((r) => r.b[i] === r.w[i]).length);
/** The best hit rate of the game: who (ties share it) and how many. Null if nobody stood out. */
function sharpest(st) {
  const made = hitsOf(st), top = Math.max(...made), who = made.map((_, i) => i).filter((i) => made[i] === top);
  return top > 0 && who.length < st.n ? { who, top, rounds: st.hist.length } : null;
}
const listNames = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
/** Seats from highest total score to lowest; more bids hit goes first on a tie. */
function byScore(st) {
  const made = hitsOf(st);
  return st.scores.map((_, i) => i).sort((a, b) => st.scores[b] - st.scores[a] || made[b] - made[a]);
}
// The finished game being shared: the online table, or the one scored by hand.
const sharedGame = () => (M.view === 'online' ? M.st : scorer.asState(M.score.game));
const cleanName = (st, i) => (st.names[i] || `Player ${i + 1}`).replace(/\s+/g, ' ');
const siteLink = () => `${location.origin}${location.pathname.replace(/index\.html$/, '')}`;
/** The final results, highest score first, for the text scorecard and the picture. */
function resultsOf(st) {
  const rounds = st.hist.length, made = hitsOf(st), order = byScore(st), ace = sharpest(st);
  let rank = 0;
  const rows = order.map((i, k) => {
    if (k === 0 || st.scores[i] !== st.scores[order[k - 1]]) rank = k + 1; // ties share a place
    return { badge: rank === 1 ? '👑' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `${rank}.`, name: cleanName(st, i), score: st.scores[i], made: made[i] };
  });
  return {
    rounds, rows,
    sub: `${rounds} round${rounds === 1 ? '' : 's'} · ${st.decks === 2 ? '2 decks' : '1 deck'} · ${st.n} players`,
    ace: ace && { title: `Sharpest bidder${ace.who.length > 1 ? 's' : ''}: ${listNames(ace.who.map((i) => cleanName(st, i)))}`, top: ace.top, each: ace.who.length > 1 },
  };
}
function scorecard(st) {
  const { rounds, rows, sub, ace } = resultsOf(st);
  const lines = [`🃏 Judgement results${M.code ? ` · Table ${M.code}` : ''}`, sub, '',
    ...rows.map((r, k) => `${r.badge} ${r.name}: ${r.score} pts (hit ${r.made} of ${rounds}${k === 0 ? ' bids' : ''})`)];
  if (ace) lines.push('', `🎯 ${ace.title} (${ace.top} of ${rounds} bids, ${pct(ace.top, rounds)})`);
  lines.push('', `Play: ${siteLink()}`);
  return lines.join('\n');
}

// The picture is made as soon as a game ends, so it's ready when someone taps Share
// (phones only allow sharing straight after a tap).
let picture = null; // { id, file, png, ready }
function makePicture(st) {
  const id = `${M.code}:${st.gameId || ''}:${st.scores.join(',')}`;
  if (picture && picture.id === id) return picture;
  const { rounds, rows, sub, ace } = resultsOf(st);
  const winners = rows.filter((r) => r.badge === '👑').map((r) => r.name);
  const p = { id, file: null };
  p.ready = resultsPicture({
    sub: `${sub}${M.code ? ` · Table ${M.code}` : ''}`,
    headline: winners.length > 1 ? 'It’s a tie!' : `${winners[0]} wins`,
    points: winners.length > 1 ? `${winners.length} players on ${rows[0].score} points` : `with ${rows[0].score} points`,
    rows: rows.map((r) => ({ badge: r.badge, name: r.name, score: r.score, hits: `hit ${r.made} of ${rounds}` })),
    ace: ace && { title: ace.title, detail: `Hit ${ace.top} of ${rounds} bids${ace.each ? ' each' : ''} · ${pct(ace.top, rounds)} hit rate` },
    link: siteLink().replace(/^https?:\/\//, '').replace(/\/$/, ''),
  }).then(({ jpeg, png }) => { p.png = png; p.file = new File([jpeg], 'judgement-results.jpg', { type: 'image/jpeg' }); return p.file; });
  p.ready.catch((e) => console.warn('No results picture; sharing falls back to text.', e));
  picture = p;
  return p;
}
/** Phones: open the share menu with the picture, or the text if this browser can't share pictures. */
async function shareResults() {
  const p = makePicture(sharedGame()), text = scorecard(sharedGame());
  const file = p.file || await p.ready.catch(() => null);
  const tries = [];
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) tries.push({ files: [file], text: `Judgement results. Play: ${siteLink()}` });
  tries.push({ text });
  for (const data of tries) {
    try { await navigator.share(data); return; } catch (e) { if (e && e.name === 'AbortError') return; } // closed the menu
  }
  copyScore();
}
/** Laptops: copy the picture to paste into a chat, or save it if the browser can't copy pictures. */
async function copyPicture() {
  const p = makePicture(sharedGame());
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': p.ready.then(() => p.png) })]);
    M.note = 'Picture copied. Paste it into your group chat.';
  } catch {
    const file = await p.ready.catch(() => null);
    if (!file) M.err = 'Couldn’t make the picture. Use Copy scorecard instead.';
    else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      M.note = 'Picture saved to your downloads.';
    }
  }
  render();
}
async function copyScore() {
  const text = scorecard(sharedGame());
  try {
    await navigator.clipboard.writeText(text);
    M.shareText = ''; M.note = 'Scorecard copied. Paste it into your group chat.';
  } catch {
    M.shareText = text; // show it so it can be copied by hand
  }
  render();
}

// ---- Rematch (after a game) and Ready (in the lobby) ----
const rematchTag = (v) => (v === true ? ' <span class="tag ok">↻ Rematch</span>' : v === false ? ' <span class="tag no">✕ No rematch</span>' : '');
const readyTag = (v) => (v ? ' <span class="tag ok">Ready</span>' : ' <span class="tag wait">Not ready</span>');
const readyCount = (st) => st.players.filter((id) => (st.ready || {})[id]).length;
function rematchSummary(st) {
  const r = st.rematch || {}, yes = st.players.filter((id) => r[id] === true).length, no = st.players.filter((id) => r[id] === false).length;
  const left = st.players.length - yes - no;
  return `Rematch: ${yes} yes · ${no} no${left ? ` · ${left} still deciding` : ''}`;
}

const bellH = () => `<button id="bell" class="btn ghost slim bell" data-act="alerts" aria-pressed="${alerts.isOn()}" aria-label="Alerts when someone joins or it’s your turn" title="Alerts: ${alerts.isOn() ? 'on' : 'off'}">${alerts.isOn() ? '🔔' : '🔕'}</button>`;
// ---- Avatars ----
/** A seated player's avatar. Codes come from other browsers, so avatar.js checks them before drawing. */
const avatarOf = (st, i) => { const id = st.players[i], a = (st.avatars || {})[id]; return A.avatarSvg(A.isAvatar(a) ? a : A.fallback(id)); };
const myAvatarBtn = () => `<button type="button" class="avc avbtn" data-act="av-open" aria-label="Change your avatar" title="Change your avatar">${A.avatarSvg(M.avatar)}</button>`;
function avatarH() {
  return `<div class="fb-backdrop" data-act="av-cancel"></div>
  <section class="panel fb avedit" role="dialog" aria-modal="true" aria-labelledby="av-h"><h2 id="av-h">Your avatar</h2>
    <div class="avtop"><span class="avc big">${A.avatarSvg(M.draft)}</span><button id="av-random" class="btn ghost" data-act="av-random">🎲 Surprise me</button></div>
    <div class="avpresets" role="group" aria-label="Ready-made avatars">${A.PRESETS.map((c, k) => `<button id="av-p${k}" class="avc ${c === M.draft ? 'on' : ''}" data-act="av-preset" data-v="${c}" aria-label="Ready-made avatar ${k + 1}" aria-pressed="${c === M.draft}">${A.avatarSvg(c)}</button>`).join('')}</div>
    <div class="avparts">${A.PARTS.map((p, k) => { const off = A.matters(M.draft, k) ? '' : 'disabled'; return `<div class="avpart" role="group" aria-label="${p.label}">
      <button id="av-${k}-p" data-act="av-step" data-part="${k}" data-v="-1" aria-label="${p.label}: previous" ${off}>‹</button><span>${p.label}</span>
      <button id="av-${k}-n" data-act="av-step" data-part="${k}" data-v="1" aria-label="${p.label}: next" ${off}>›</button></div>`; }).join('')}</div>
    <div class="row"><button id="av-save" class="btn" data-act="av-save">Use this avatar</button><button id="av-cancel" class="btn ghost" data-act="av-cancel">Cancel</button></div></section>`;
}
function saveAvatar() {
  M.avatar = M.draft; M.avOpen = false;
  store.set('judgement.avatar', M.avatar);
  const st = M.st;
  if (M.view === 'online' && st && (st.players || []).includes(M.uid)) {
    st.avatars = { ...st.avatars, [M.uid]: M.avatar }; // show it straight away
    M.net.setAvatar(M.code, M.avatar).catch((e) => { M.err = errText(e); render(); });
  }
  render();
}

const isHostHere = (st) => M.view === 'online' && !!st && st.host === M.uid;
const cardName = (c) => esc(E.rankLabel(c)) + E.SYM[E.suit(c)];

// me: whose cards this screen may show (-1 for nobody). anchor: who sits at the bottom.
/** Shout-out for the best hit rate. */
function shoutH(st) {
  const ace = sharpest(st);
  return ace ? `<p class="shout"><span aria-hidden="true">🎯</span> <b>Sharpest bidder${ace.who.length > 1 ? 's' : ''}: ${esc(listNames(ace.who.map((i) => cleanName(st, i))))}</b>
    <span class="shout-sub">Hit ${ace.top} of ${ace.rounds} bids${ace.who.length > 1 ? ' each' : ''} · ${pct(ace.top, ace.rounds)} hit rate</span></p>` : '';
}
const shareH = () => `<div class="bids share-row">${canShare() ? '<button class="btn ghost" data-act="share">Share results</button>' : '<button class="btn ghost" data-act="copy-pic">Copy picture</button>'}
  <button class="btn ghost" data-act="copy-score">Copy text</button>
  ${M.netState === 'ready' ? '<button class="btn ghost" data-act="fb-open">💬 Send feedback</button>' : ''}</div>
  ${M.shareText ? `<textarea class="share-text" readonly rows="${M.shareText.split('\n').length}" aria-label="Scorecard">${esc(M.shareText)}</textarea>
    <p class="small mute" style="text-align:center">Couldn’t copy automatically: select the text above and copy it.</p>` : ''}`;
const winLine = (st) => { const w = E.leaders(st).map((i) => cleanName(st, i)); return `👑 ${esc(w.join(' and '))} ${w.length > 1 ? 'tie' : 'wins'} with ${Math.max(...st.scores)} points`; };
const scorerResultsH = (st) => `<p class="status">${winLine(st)}</p>${shoutH(st)}${shareH()}`;
/** Every round so far, leader first. With fix, each round can be tapped to correct it. */
function scoreTable(st, fix = false) {
  const order = byScore(st), winners = st.phase === 'over' ? E.leaders(st) : [];
  return `<div class="scroll${fix ? ' ms-board' : ''}"><table><tr><th>Round</th>${order.map((i) => `<th>${winners.includes(i) ? '<span class="crown" role="img" aria-label="Winner">👑</span>' : ''}<span class="ms-col">${esc(cleanName(st, i))}</span></th>`).join('')}</tr>
    ${st.hist.map((r) => `<tr><td>${fix ? `<button id="ms-fix-${r.r}" type="button" class="ms-fix" data-act="ms-fix" data-v="${r.r}" aria-label="Correct round ${r.r}">${r.r} ${E.SYM[r.t]} ✎</button>` : `${r.r} ${E.SYM[r.t]}`}</td>${order.map((i) => `<td><span class="small mute">${r.b[i]}/${r.w[i]}</span> <span class="${r.d[i] > 0 ? 'pos' : 'neg'}">${r.d[i] > 0 ? '+' : ''}${r.d[i]}</span></td>`).join('')}</tr>`).join('')}
    <tr><th>Total</th>${order.map((i) => `<th>${st.scores[i]}</th>`).join('')}</tr></table></div><p class="small mute">Each cell is bid/won, then that round’s points.${fix ? ' Tap a round to correct it.' : ''}</p>`;
}
function tableH(st, me, anchor) {
  const n = st.n, R = st.round, live = st.phase === 'bid' || st.phase === 'play', blind = E.isBlind(st);
  const narrow = window.innerWidth < 680; // keep side seats on screen on phones
  // Big tables (9-12 players, two decks) use smaller seats and cards, spaced on wider rings.
  const many = n > 8;
  const seatR = narrow ? [many ? 41 : 38, many ? 46 : 45] : [46, 45];
  const cardR = narrow ? [many ? 22 : 18, many ? 26 : 21] : [many ? 25 : 22, many ? 26 : 21];
  const nm = (i) => st.names[i] || 'Player ' + (i + 1);
  // When the game is over, the winner(s) get a crown.
  const winners = st.phase === 'over' ? E.leaders(st) : [];
  const crown = (i) => (winners.includes(i) ? '<span class="crown" role="img" aria-label="Winner">👑</span>' : '');
  const you = (i) => (M.view === 'online' && st.players[i] === M.uid ? ' (you)' : '');
  const pos = (i, rx, ry) => {
    const a = ((90 + ((i - anchor + n) % n) * 360 / n) * Math.PI) / 180;
    return `left:${(50 + rx * Math.cos(a)).toFixed(2)}%;top:${(50 + ry * Math.sin(a)).toFixed(2)}%`;
  };

  let h = `<div class="bar"><h2>Round ${R} <span class="mute" style="font-size:20px">of ${st.total}</span>${st.decks === 2 ? ' <span class="tag deck-tag">2 decks</span>' : ''}</h2>
    ${st.phase !== 'bid' ? balanceH(st.bids, R) : ''}
    <span class="row">${M.view === 'online' ? `<span class="small mute">Table ${esc(M.code)}</span>${bellH()}` : ''}${isHostHere(st) && live || isHostHere(st) && st.phase === 'done' ? '<button class="btn ghost slim" data-act="end-ask">End game</button>' : ''}<button class="btn ghost slim" data-act="leave">Leave</button></span></div>${errH()}
    ${M.confirmEnd && isHostHere(st) && st.phase !== 'over' ? `<section class="panel confirm"><p style="margin-top:0"><b>End this game for everyone?</b> Scores so far will be lost. Everyone goes back to the lobby, where people can join or leave and you can deal a new game.</p>
      <div class="row"><button class="btn" data-act="end-yes" ${M.busy ? 'disabled' : ''}>End game</button><button class="btn ghost" data-act="end-no">Keep playing</button></div></section>` : ''}`;

  // Seats around the table
  const seats = st.scores.map((score, i) => {
    const cnt = (st.hands[i] || []).length;
    let hold = '';
    if (blind && st.phase === 'bid') {
      // Blind round: you see everyone's card but your own. Nobody's card shows on the hand-over screen.
      hold = me >= 0 && i !== me ? cardH(st.hands[i][0], { cls: 'sm' }) : backH('sm blindback');
    } else if (live && cnt && i !== me) {
      hold = Array.from({ length: cnt }, () => backH('sm')).join(''); // every card, overlapping more as the hand grows
    }
    const meta = st.bids[i] >= 0 ? `Bid ${st.bids[i]} · Won ${st.won[i]}` : st.phase === 'bid' ? (st.turn === i ? 'Bidding…' : 'No bid yet') : '';
    return `<div class="seat ${live && st.turn === i ? 'on' : ''}" data-p="${i}" style="${pos(i, seatR[0], seatR[1])}">
      <div class="nm">${crown(i)}<span class="nm-text" title="${esc(nm(i) + you(i))}">${esc(nm(i))}${esc(you(i))}</span>${st.dealer === i ? '<span class="tag" title="Dealer">D</span>' : ''}</div>
      <div class="meta">${meta}</div><div class="face">${i === me ? myAvatarBtn() : `<span class="avc">${avatarOf(st, i)}</span>`}<div class="sc">${score}</div></div>${st.phase === 'over' && M.view === 'online' && (st.rematch || {})[st.players[i]] !== undefined ? `<div class="rm">${rematchTag(st.rematch[st.players[i]])}</div>` : ''}${hold ? `<div class="hold" style="--n:${cnt}">${hold}</div>` : ''}</div>`;
  }).join('');

  // Cards on the table, each in front of the player who played it
  const shown = st.trick.length ? st.trick : st.last ? st.last.cards : [];
  const winner = !st.trick.length && st.last ? st.last.w : -1;
  const played = shown.map((t) => cardH(t.c, { cls: 'played' + (t.p === winner ? ' win' : ''), style: pos(t.p, cardR[0], cardR[1]), attrs: `data-p="${t.p}"` })).join('');
  const sum = st.bids.filter((b) => b >= 0).reduce((a, b) => a + b, 0);
  const centre = winner >= 0 ? `${esc(nm(winner))} took the hand` : st.phase === 'bid' ? `Bids ${sum} of ${R}` : st.trick.length ? `Lead: ${E.SYM[E.suit(st.trick[0].c)]}` : '';
  const trump = `<div class="trump-mark ${E.isRed(st.trump) ? 'red' : ''}" role="img" aria-label="Trump: ${E.SUIT_NAME[st.trump]}">${E.SYM[st.trump]}\uFE0E</div>`;
  h += `<div class="table${many ? ' many' : ''}" style="--n:${n}" data-n="${n}" data-anchor="${anchor}"><div class="felt"></div>${trump}<div class="centre"><span class="trump-name">Trump · ${E.SUIT_NAME[st.trump]}</span>${centre ? `<br>${centre}` : ''}</div>${played}${seats}</div>`;

  // Status and controls
  let status = '', ctl = '', under = ''; // under: shown right below the status line
  if (st.phase === 'play' && st.undo) {
    // Someone asked to take their card back: play pauses until everyone agrees.
    const u = st.undo, card = cardName(u.c), agreed = `${u.yes.length} of ${n} agreed`;
    if (me === u.p) {
      status = `Asking to take back your ${card}… <span class="small mute">· ${agreed}</span>`;
      ctl = `<div class="bids"><button class="btn ghost slim" data-act="undo-cancel">Never mind</button></div>`;
    } else if (me >= 0 && !u.yes.includes(me)) {
      status = `${esc(nm(u.p))} wants to take back their ${card}`;
      ctl = `<div class="bids"><button class="btn" data-act="undo-yes">Agree</button><button class="btn ghost" data-act="undo-no">No</button></div>
        <p class="small mute" style="text-align:center">Play is paused until everyone agrees. One “No” keeps the card on the table.</p>`;
    } else {
      status = `Waiting for everyone to agree to ${esc(nm(u.p))}’s undo <span class="small mute">· ${agreed}</span>`;
    }
  } else if (st.phase === 'bid') {
    status = st.turn === me ? 'Your bid' : `Waiting for ${esc(nm(st.turn))} to bid`;
    if (blind && st.turn === me) status += ' <span class="small mute">· you can’t see your own card</span>';
    if (st.turn === me) {
      const f = E.forbiddenBid(st);
      ctl = `<div class="bids">${Array.from({ length: R + 1 }, (_, b) => `<button class="btn ${b === f ? 'ghost' : ''}" data-act="bid" data-v="${b}" ${b === f || M.busy ? 'disabled' : ''}>${b}</button>`).join('')}</div>`
        + (f >= 0 ? `<p class="small mute" style="text-align:center">As dealer you can’t bid ${f}: the bids can’t add up to ${R}.</p>` : '');
    }
  } else if (st.phase === 'play') {
    if (st.turn === me) {
      const led = st.trick.length ? E.suit(st.trick[0].c) : '';
      const follows = led && (st.hands[me] || []).some((c) => E.suit(c) === led);
      status = 'Your turn' + (!led ? ' · you lead' : follows ? ` · follow ${E.SYM[led]}` : ` · no ${E.SUIT_NAME[led]}, play anything`);
    } else {
      status = `Waiting for ${esc(nm(st.turn))}`;
      if (M.view === 'online' && me >= 0) {
        status += M.pre
          ? ` <span class="small mute">· your ${esc(E.rankLabel(M.pre) + E.SYM[E.suit(M.pre)])} plays automatically on your turn</span>`
          : ' <span class="small mute">· tap a card to play it automatically on your turn</span>';
      }
    }
  } else {
    const last = st.hist[st.hist.length - 1];
    ctl = `<section class="panel"><div class="row" style="justify-content:space-between;margin-bottom:8px"><h2 style="margin:0">Round ${last.r} results</h2>${balanceH(last.b, last.r)}</div><div class="scroll"><table><tr><th>Player</th><th>Bid</th><th>Won</th><th>Points</th><th>Total</th></tr>
      ${byScore(st).map((i) => `<tr><td>${crown(i)}${esc(nm(i))}</td><td>${last.b[i]}</td><td>${last.w[i]}</td><td class="${last.d[i] > 0 ? 'pos' : 'neg'}">${last.d[i] > 0 ? '+' : ''}${last.d[i]}</td><td>${st.scores[i]}</td></tr>`).join('')}</table></div>`;
    const canAct = me >= 0;
    if (st.phase === 'done') {
      status = (last.r === 1 ? 'Everyone’s card is turned over · ' : '') + `Round ${R + 1} in <b class="cdn">${cdLeft}</b>…`;
      ctl += `<div class="bids cd-row"><span class="cd">Round ${R + 1} in <b class="cdn">${cdLeft}</b>… <span class="mute">${esc(nm((st.dealer + 1) % n))} deals</span></span>
        ${canAct ? `<button class="btn ghost slim" data-act="next" ${M.busy ? 'disabled' : ''}>Deal now</button>` : ''}</div></section>`;
    } else {
      status = winLine(st);
      // The game never restarts on its own: online, the host decides (Play again or Back to lobby).
      const hostIdx = M.view === 'online' ? (st.players || []).indexOf(st.host) : -1;
      // Rematch? Everyone seated says yes or no; it shows under their name and in the lobby.
      if (M.view === 'online') {
        const mine = (st.rematch || {})[M.uid];
        under = `<div class="rematch-row">${me >= 0 ? `<span class="rm-q">Rematch?</span>
          <div class="seg" role="group" aria-label="Rematch">
            <button type="button" data-act="rematch" data-v="1" class="${mine === true ? 'on' : ''}" aria-pressed="${mine === true}" ${M.busy ? 'disabled' : ''}>Yes</button>
            <button type="button" data-act="rematch" data-v="0" class="${mine === false ? 'on' : ''}" aria-pressed="${mine === false}" ${M.busy ? 'disabled' : ''}>No</button></div>` : ''}
          <span class="small mute">${rematchSummary(st)}</span></div>`;
      }
      // Shout-out for the best hit rate, below Rematch so that stays right under the winner line.
      under += shoutH(st);
      // Share the final scorecard to a group chat (everyone at the table, watchers too).
      ctl += shareH();
      ctl += isHostHere(st)
        ? `<div class="bids"><button class="btn" data-act="again" ${M.busy ? 'disabled' : ''}>Play again</button>
        ${isHostHere(st) ? `<button class="btn ghost" data-act="to-lobby" ${M.busy ? 'disabled' : ''}>Back to lobby</button>` : ''}</div>`
        : `<p class="mute" style="text-align:center">Waiting for ${hostIdx >= 0 ? esc(nm(hostIdx)) + ', the host,' : 'the host'} to start the next game…</p>`;
      ctl += `
        ${isHostHere(st) ? '<p class="small mute" style="text-align:center">Back to lobby lets new people join, and lets you remove anyone, before the next game.</p>' : ''}</section>`;
    }
  }
  // Change your bid until the next player bids.
  if (st.phase === 'bid') {
    const p = me;
    if (p >= 0 && E.canChangeBid(st, p)) {
      const who = `You bid ${st.bids[p]}.`;
      ctl += `<div class="rebid"><span class="small">${who} Change it before ${esc(nm(st.turn))} bids:</span>
        ${Array.from({ length: R + 1 }, (_, b) => `<button class="btn ghost slim" data-act="rebid" data-v="${b}" ${b === st.bids[p] || M.busy ? 'disabled' : ''}>${b}</button>`).join('')}</div>`;
    }
  }
  // Take back the card you just played (only until the next card goes down).
  if (st.phase === 'play' && !st.undo && st.trick.length) {
    const t = st.trick[st.trick.length - 1];
    if (t.p === me) {
      ctl += `<div class="bids"><button class="btn ghost slim" data-act="undo" ${M.busy ? 'disabled' : ''}>↩ Take back my ${cardName(t.c)}</button></div>`;
    }
  }
  if (st.phase === 'play' && st.undoNo && !st.undo) {
    ctl += `<p class="small mute" style="text-align:center">${esc(nm(st.undoNo.by))} said no to ${esc(nm(st.undoNo.p))}’s undo.</p>`;
  }
  if (M.view === 'online' && me < 0) status += ' <span class="small mute">· you’re watching</span>';
  h += `<p class="status" aria-live="polite">${status}</p>${under}${ctl}`;

  // Your hand
  if (me >= 0 && live) {
    if (blind) {
      h += `<div class="hand">${backH()}<span class="small mute">Your card stays hidden until everyone has bid.</span></div>`;
    } else {
      const ok = st.phase === 'play' && st.turn === me && !M.busy && !st.undo ? E.legalCards(st, me) : null;
      // Online, while someone else plays, you can tap a card to queue it for your turn.
      const canQueue = !ok && M.view === 'online' && st.phase === 'play' && st.turn !== me;
      h += `<div class="hand${Date.now() < dealUntil ? ' dealing' : ''}" aria-label="Your hand">${(st.hands[me] || []).map((c, k) => {
        const style = `--i:${k}`;
        if (ok) return ok.includes(c) ? cardH(c, { cls: 'ok', act: true, style }) : cardH(c, { cls: 'no', style });
        if (canQueue) return cardH(c, { cls: 'queue' + (c === M.pre ? ' pre' : ''), act: 'pre', style });
        return cardH(c, { style });
      }).join('')}</div>`;
    }
  }

  if (st.hist.length) {
    h += `<details class="panel"><summary>Scoreboard</summary>${scoreTable(st)}</details>`;
  }
  return h + RULES;
}

/* ---------- stats and feedback ---------- */
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '–');
const tilesH = (tiles) => `<div class="stat-grid">${tiles.map(([k, v]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join('')}</div>`;
function statsH() {
  const s = M.stats, failed = '<p>Couldn’t load this part. If stats were only just added, the game’s owner needs to publish the latest <code>firestore.rules</code> in Firebase.</p>';
  let body;
  if (M.panel !== 'stats') body = '';
  else if (!s || s === 'loading') body = '<p class="mute">Counting games…</p>';
  else {
    const { all, mine, names } = s;
    const personal = !mine ? failed : !mine.games ? '<p class="mute">You haven’t finished a game in this browser yet. Play one to the end and it shows up here.</p>'
      : tilesH([['Games played', mine.games.toLocaleString()], ['Games won', `${mine.won} (${pct(mine.won, mine.games)})`], ['Hit rate', pct(mine.hits, mine.rounds)],
        ['Average score', Math.round(mine.score / mine.games)], ['Best score', mine.best ?? '–']])
        + `<p class="small mute">You’ve played as ${mine.names.map(esc).join(', ')}.</p>`;
    const rows = (names || []).slice().sort((a, b) => b.hits / b.rounds - a.hits / a.rounds || b.wins - a.wins || b.points / b.games - a.points / a.games);
    const summary = !all ? failed : all.games ? tilesH([['Games played', all.games.toLocaleString()], ['Players', rows.length || '–'],
      ['Rounds played', all.rounds.toLocaleString()], ['Hit rate', pct(all.hits, all.bids)]]) : '<p class="mute">No finished games yet.</p>';
    const table = !names ? (all ? failed : '') : !rows.length ? ''
      : `<div class="scroll name-stats"><table><tr><th>Player</th><th>Games</th><th>Won</th><th>Hit rate</th><th>Avg score</th></tr>
        ${rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.games)}</td><td>${esc(r.wins)}</td><td>${pct(r.hits, r.rounds)}</td><td>${Math.round(r.points / r.games)}</td></tr>`).join('')}</table></div>
        <p class="small mute">Players are listed by the name they typed, and anyone who opens this page can see the list. The same name counts as one player.</p>`;
    body = `${s.importFailed ? '<div class="note">Some past games couldn’t be added. If this was only just set up, the game’s owner needs to publish the latest <code>firestore.rules</code> in Firebase.</div>' : ''}<p class="small mute">Hit rate is how often a bid was made exactly.</p>
      <h3>Personal</h3><p class="small mute">Your games in this browser, whatever name you used. Only you can see this. Another device or browser counts separately.</p>${personal}
      <h3>Overall</h3><p class="small mute">Everyone who has finished a game.</p>${summary}${table}`;
  }
  // Folds out like "How to play"; the click handler opens it, because the figures load on demand.
  return `<details class="panel stats" ${M.panel === 'stats' ? 'open' : ''}><summary id="stats-summary" data-act="stats">Stats</summary>
    <div aria-live="polite">${body}</div>${body && s !== 'loading' ? '<button class="btn ghost slim" data-act="stats-refresh">Refresh</button>' : ''}</details>`;
}
// Add this browser's past games to the stats: once per visit when Stats is opened, and once
// ever in the background, so friends' past games get counted even if they never open Stats.
let importing = null;
const importFlag = () => `v2:${M.uid}`; // v2: adds everyone at the table, not just yourself
function importPast() {
  importing ||= (async () => {
    try {
      let saved = null; // games already added by this player from this browser
      try { saved = JSON.parse(store.get('judgement.counted')); } catch { /* start again */ }
      const r = await M.net.importPastGames(saved && saved.uid === M.uid && Array.isArray(saved.ids) ? saved.ids : [], store.get('judgement.imported') !== importFlag());
      store.set('judgement.counted', JSON.stringify({ uid: M.uid, ids: r.done }));
      if (r.failed) throw r.failed;
      store.set('judgement.imported', importFlag());
      return true;
    } catch (e) { console.warn('Past games weren’t all added to the stats.', e); importing = null; return false; }
  })();
  return importing;
}
async function openStats(force) {
  if (!M.net) return;
  if (M.panel === 'stats' && !force) { M.panel = ''; render(); return; }
  M.panel = 'stats'; M.stats = 'loading'; render();
  const added = await importPast();
  M.stats = { ...(await M.net.loadStats()), importFailed: !added };
  render();
}
function feedbackH() {
  const ready = M.netState === 'ready';
  return `<div class="fb-backdrop" data-act="fb-close"></div>
  <section class="panel fb" role="dialog" aria-modal="true" aria-labelledby="fb-h"><h2 id="fb-h">Send feedback</h2>
  ${M.fbSent ? '<p>Thanks! Your feedback was sent.</p><div class="row"><button class="btn" data-act="fb-close">Close</button></div>'
    : !ready ? '<p>Feedback needs a connection to the game server. Check your connection and try again.</p><div class="row"><button class="btn ghost" data-act="fb-close">Close</button></div>'
    : `<p class="small mute" style="margin-top:0">Ideas, bugs, anything at all. It goes straight to whoever runs this game. No email needed.</p>
    <textarea id="fbtext" maxlength="1000" rows="5" placeholder="What should they know?">${esc(M.fbText)}</textarea>
    <div class="row" style="margin-top:8px"><input id="fbname" maxlength="40" placeholder="Your name (optional)" value="${esc(M.fbName)}" style="flex:1">
      <span class="small mute fb-count">${M.fbText.length}/1000</span></div>
    ${errH()}
    <div class="row" style="margin-top:10px"><button class="btn" data-act="fb-send" ${M.busy || !M.fbText.trim() ? 'disabled' : ''}>Send</button>
      <button class="btn ghost" data-act="fb-close">Cancel</button></div>`}</section>`;
}
let lastFeedback = 0;
async function sendFeedback() {
  const text = M.fbText.trim().slice(0, 1000), name = M.fbName.trim().slice(0, 40);
  if (!text || !M.net) return;
  if (Date.now() - lastFeedback < 20000) { M.err = 'You just sent feedback. Give it a few seconds before sending more.'; render(); return; }
  await guard(async () => {
    await M.net.sendFeedback({ text, name, where: M.view === 'online' ? 'table' : 'home' });
    lastFeedback = Date.now();
    Object.assign(M, { fbSent: true, fbText: '' });
  });
}

/* ---------- table layout ---------- */
// Seats and table cards are placed in pixels after each redraw, from the real size of the table,
// so nothing overlaps whatever the screen, the number of players or the length of names:
// 1. seats go round the edge; the table grows taller (and seats narrower) until no two touch;
// 2. each player's card spot slides toward their seat as far as it can without touching any seat;
//    if card spots would still collide with each other or the centre text, the cards get smaller.
// Card spots are worked out for every seat, so cards don't move as more are played.
let layoutCache = null;
function layoutTable() {
  const table = document.querySelector('.table');
  if (!table) return;
  const seats = [...table.querySelectorAll('.seat')];
  if (!seats.length) return;
  const n = Number(table.dataset.n) || seats.length;
  const anchor = Number(table.dataset.anchor) || 0;
  const cards = [...table.querySelectorAll('.played')];
  const centre = table.querySelector('.centre');
  for (const s of seats) s.style.width = '';
  if (centre) centre.hidden = false;
  table.parentElement.querySelector('.table-caption')?.remove();
  table.style.height = ''; table.style.aspectRatio = '';
  const W = table.clientWidth, H0 = table.clientHeight, cssW = seats[0].offsetWidth;
  const cw0 = cards.length ? cards[0].offsetWidth : 60, ch0 = cards.length ? cards[0].offsetHeight : 86;
  const cW = centre ? centre.offsetWidth : 0, cH = centre ? centre.offsetHeight : 0;
  const seatH0 = Math.max(...seats.map((s) => s.offsetHeight));
  const angle = (p) => ((90 + ((p - anchor + n) % n) * 360 / n) * Math.PI) / 180;
  const box = (c, w, h, g = 0) => ({ l: c.x - w / 2 - g, r: c.x + w / 2 + g, t: c.y - h / 2 - g, b: c.y + h / 2 + g });
  const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  const anyHit = (xs) => xs.some((a, i) => xs.some((b, j) => j > i && hit(a, b)));
  const maxH = Math.round(W * (n > 8 && W < 500 ? 2.1 : 1.7)); // big tables on phones may be tall

  // Same table, same sizes as last time? Reuse that layout.
  const key = [W, H0, n, anchor, cssW, seatH0, cw0, ch0, cW, cH].join(',');
  let pick = layoutCache && layoutCache.key === key ? layoutCache.pick : null;

  if (!pick) {
    const setWidth = (w) => { for (const s of seats) s.style.width = w === cssW ? '' : `${w}px`; };
    const place = (H, sw, sh) => Array.from({ length: n }, (_, p) => { const a = angle(p); return { x: W / 2 + (W / 2 - sw / 2 - 2) * Math.cos(a), y: H / 2 + (H / 2 - sh / 2 - 2) * Math.sin(a) }; });
    // The shortest table where no two seats touch, for seats of this size.
    const seatHeight = (sw, sh) => { for (let H = H0; H < maxH; H += 12) if (!anyHit(place(H, sw, sh).map((c) => box(c, sw, sh, 3)))) return H; return null; };
    // One card spot per seat, slid toward its seat as far as it goes without touching a seat;
    // spots must not touch each other (or the centre text, if it stays in the middle).
    const fit = (H, sw, sh, scale, useCentre) => {
      const S = place(H, sw, sh), seatBoxes = S.map((c) => box(c, sw, sh, 4));
      const cb = useCentre && centre ? box({ x: W / 2, y: H / 2 }, cW, cH, 2) : null;
      const ax = W / 2 - sw / 2 - 2, ay = H / 2 - sh / 2 - 2, cw = cw0 * scale, ch = ch0 * scale;
      for (let t = 0.96; t >= 0.2; t -= 0.02) {
        const P = Array.from({ length: n }, (_, p) => { const a = angle(p); return { x: W / 2 + t * ax * Math.cos(a), y: H / 2 + t * ay * Math.sin(a) }; });
        const B = P.map((c) => box(c, cw, ch, 2));
        if (B.some((a) => seatBoxes.some((s) => hit(a, s)))) continue;
        return !anyHit(B) && !(cb && B.some((a) => hit(a, cb))) ? { S, P, scale, H, sw, centre: useCentre } : null;
      }
      return null;
    };
    // Preference: full-size seats with the centre text in place; then narrower seats; then the centre
    // text moved below the table; then smaller cards. Within each, the shortest table that works.
    const widths = [...new Set([cssW, cssW - 8, cssW - 16].map((w) => Math.max(56, w)))];
    search:
    for (const useCentre of [true, false]) {
      for (const w of widths) {
        setWidth(w);
        const sw = Math.max(...seats.map((s) => s.offsetWidth)), sh = Math.max(...seats.map((s) => s.offsetHeight));
        const Hs = seatHeight(sw, sh);
        if (Hs === null) continue;
        if (!cards.length) { pick = { S: place(Hs, sw, sh), P: null, scale: 1, H: Hs, sw, centre: true }; break search; }
        for (let h = Hs; h <= maxH; h += 12) for (const scale of [1, 0.9, 0.8, 0.7]) if ((pick = fit(h, sw, sh, scale, useCentre))) break search;
      }
    }
    if (!pick) { // last resort: narrowest seats, tallest table, smallest cards
      const w = widths[widths.length - 1]; setWidth(w);
      const sw = Math.max(...seats.map((s) => s.offsetWidth)), sh = Math.max(...seats.map((s) => s.offsetHeight));
      for (const scale of [0.62, 0.55]) if (!pick) pick = fit(maxH, sw, sh, scale, false);
      if (!pick) pick = { S: place(maxH, sw, sh), P: null, scale: 0.55, H: maxH, sw, centre: false };
    }
    layoutCache = { key, pick };
  }

  for (const s of seats) s.style.width = pick.sw === cssW ? '' : `${pick.sw}px`;
  table.style.aspectRatio = 'auto';
  table.style.height = `${pick.H}px`;
  for (const s of seats) { const q = pick.S[+s.dataset.p]; s.style.left = `${q.x}px`; s.style.top = `${q.y}px`; }
  if (pick.P) for (const c of cards) { const q = pick.P[+c.dataset.p]; c.style.left = `${q.x}px`; c.style.top = `${q.y}px`; c.style.setProperty('--s', pick.scale); }
  if (centre && !pick.centre) { // no room in the middle: show its text just below the table instead
    centre.hidden = true;
    const cap = document.createElement('p');
    cap.className = 'table-caption';
    cap.innerHTML = centre.innerHTML.replace(/<br\s*\/?>/g, ' · ');
    table.after(cap);
  }
}

/* ---------- render ---------- */
function render() {
  countdown();
  // Keep focus and typing position across re-renders (other players' moves re-render the page).
  const f = document.activeElement, fid = f && f.id, fpos = f && f.selectionStart;
  let h;
  if (M.view === 'home') h = homeH();
  else if (M.view === 'invite') h = inviteH();
  else if (!M.st) {
    h = `<div class="bar"><h2>Table ${esc(M.code)}</h2><button class="btn ghost slim" data-act="leave">Leave</button></div>${errH() || '<p class="mute">Reaching the table…</p>'}`;
  } else if (M.st.phase === 'lobby') h = lobbyH(M.st);
  else {
    const me = M.st.players.indexOf(M.uid);
    h = tableH(M.st, me, Math.max(me, 0));
  }
  if (M.fbOpen) h += feedbackH();
  if (M.avOpen) h += avatarH();
  $app.innerHTML = h;
  layoutTable(); // fit seats and table cards to this screen before anything measures them
  // Reactions and music follow the table's type, once we know it.
  if (M.view === 'online' && M.st) {
    react.setMode(tableModeOf(M.st));
    music.start(tableModeOf(M.st));
  }
  autoPlay();
  watchDeals();
  if (M.view === 'online' && M.st && M.st.phase === 'over') makePicture(M.st);
  if (M.view === 'home' && M.tab === 'score' && !M.score.setting && M.score.game.over && !M.score.game.fix) makePicture(sharedGame());
  // Anonymous stats: each seated player's screen offers to record a finished game; the first one wins.
  const fin = M.view === 'online' && M.st && M.st.phase === 'over' ? M.st : null;
  if (fin && fin.gameId && (fin.players || []).includes(M.uid) && !M.recorded[fin.gameId]) {
    M.recorded[fin.gameId] = true;
    setTimeout(() => M.net.recordGame(fin, tableModeOf(fin)).catch((e) => console.warn('This game wasn’t saved to the stats.', e)), Math.random() * 1500);
  }
  // Everyone at a table can send reactions: players and watchers alike.
  react.setAvailable(M.view === 'online' && !!M.st);
  if (fid) {
    const el = document.getElementById(fid);
    if (el) { el.focus(); try { if (fpos != null) el.setSelectionRange(fpos, fpos); } catch { /* number inputs */ } }
  }
}

/* ---------- actions ---------- */
const inviteLink = () => location.origin + location.pathname + '#' + M.code;
// Chat apps show the same preview card for every table (they never see the part after "#"),
// so the message itself carries the table code and the full link.
const inviteText = () => `🃏 Join us for Judgement! Table code: ${M.code}\n${inviteLink()}`;
async function copyInvite() {
  try { await navigator.clipboard.writeText(inviteText()); M.note = `Invite copied, with the code ${M.code} and the link. Paste it into your group chat.`; }
  catch { M.note = 'Couldn’t copy automatically. Select the link below and copy it.'; }
  render();
}
async function shareInvite() {
  try { await navigator.share({ text: inviteText() }); } catch (e) { if (!e || e.name !== 'AbortError') copyInvite(); }
}
const errText = (e) => {
  if (e && ['missing', 'full', 'illegal', 'busy'].includes(e.code)) return e.message;
  if (e && e.code === 'permission-denied') return 'The server refused that change. Check that the rules in firestore.rules are published in Firebase.';
  return 'Connection problem. Try again in a moment.';
};
async function guard(fn) {
  if (M.busy) return;
  M.busy = true; M.err = ''; render();
  try { await fn(); } catch (e) { console.error(e); M.err = errText(e); } finally { M.busy = false; render(); }
}
const needName = () => {
  M.name = M.name.trim();
  if (!M.name) { M.err = 'Type your name first so your friends know who you are.'; render(); document.getElementById('name')?.focus(); return true; }
  store.set('judgement.name', M.name);
  return false;
};
function enterOnline(code, seat) {
  Object.assign(M, { view: 'online', code, st: null, err: '', note: seat === 'watching' ? 'That game had already started, so you’re watching.' : '' });
  try { history.replaceState(null, '', '#' + code); } catch { /* ignore */ }
  M.unsubR = M.net.watchReactions(code, (uid, kind, v, name) => {
    const st = M.st, i = st && st.players ? st.players.indexOf(uid) : -1;
    // Players' reactions pop over their seat; watchers' show at the bottom with their name.
    const who = i >= 0 ? st.names[i] : name ? `${name} (watching)` : 'A watcher';
    react.show(st && st.phase !== 'lobby' ? i : -1, kind, v, who);
  });
  M.unsub = M.net.watch(code, (st) => {
    M.snap = st;
    // Keep showing your own just-made move until the server's copy catches up with it.
    if (st && M.optimistic && (st.seq || 0) < M.optimistic.seq) return;
    M.optimistic = null;
    const prev = M.st;
    M.st = st;
    alerts.tableChanged(prev, st, M.uid, !!M.pre);
    if (!st) M.err = 'This table has closed.';
    else if (prev && prev.phase) {
      const was = (prev.players || []).includes(M.uid), is = (st.players || []).includes(M.uid);
      if (was && !is) M.note = 'The host removed you from the table. You can still watch.';
      else if (st.phase === 'lobby' && prev.phase !== 'lobby' && st.host !== M.uid) {
        M.note = prev.phase === 'over' ? 'The host reopened the table: people can join or leave before the next game.' : 'The host ended the game. You’re back in the lobby.';
      } else if (st.phase !== 'lobby' && prev.phase === 'lobby') M.note = '';
      if (st.phase !== prev.phase) M.confirmEnd = false;
    }
    render();
  },
    (e) => { M.err = errText(e); render(); });
  render();
}
async function leave() {
  if (M.view === 'online') {
    if (M.unsub) M.unsub();
    if (M.unsubR) M.unsubR();
    if (M.st && M.st.phase === 'lobby') M.net.leaveLobby(M.code).catch(() => {});
    try { history.replaceState(null, '', location.pathname + location.search); } catch { /* ignore */ }
  }
  music.stop();
  alerts.left();
  clearInterval(cdTimer); cdTimer = 0; cdKey = null; seenKey = null; stopDeal();
  Object.assign(M, { view: 'home', st: null, code: null, unsub: null, unsubR: null, pre: null, snap: null, optimistic: null, err: '', note: '' });
  render();
}
const DEAL_AFTER = 7; // seconds between a round ending and the next deal
// ---- Between rounds: 7-second countdown, then deal automatically ----
// Online, every seated player's screen counts down; whoever reaches 0 first deals
// (the next dealer's screen goes first). The deal is a transaction, so it happens once.
let cdTimer = 0, cdKey = null, cdLeft = DEAL_AFTER;
const tableKey = () => M.code;
function countdown() {
  const st = M.st;
  const on = st && M.view === 'online' && st.phase === 'done';
  const key = on ? `${tableKey()}:${st.round}:${st.hist.length}` : null;
  if (key === cdKey) return;
  clearInterval(cdTimer); cdTimer = 0; cdKey = key; cdLeft = DEAL_AFTER;
  if (!key) return;
  cdTimer = setInterval(() => {
    cdLeft--;
    for (const el of document.querySelectorAll('.cdn')) el.textContent = String(Math.max(cdLeft, 0));
    if (cdLeft <= 0) { clearInterval(cdTimer); cdTimer = 0; autoNext(); }
  }, 1000);
}
function autoNext() {
  const st = M.st;
  if (!st || st.phase !== 'done') return;
  const me = (st.players || []).indexOf(M.uid);
  if (M.view !== 'online' || me < 0) return;
  const wait = ((me - (st.dealer + 1) + st.n) % st.n) * 250;
  setTimeout(() => {
    if (M.view === 'online' && M.st && M.st.phase === 'done') M.net.apply(M.code, (s) => E.nextRound(s)).catch(() => {}); // someone else dealt first: fine
  }, wait);
}

// ---- Dealing animation whenever a fresh round is dealt at the table you're watching ----
let seenKey = null, dealUntil = 0;
function watchDeals() {
  const st = M.st;
  if (M.view !== 'online') { seenKey = null; return; }
  if (!st) return;
  if (st.phase === 'lobby') { seenKey = 'lobby'; return; }
  const key = `${st.round}:${st.hist.length}`;
  if (key === seenKey) return;
  const prev = seenKey;
  seenKey = key;
  if (prev === null || st.phase !== 'bid') return; // joined mid-game: nothing to animate
  dealUntil = Date.now() + animateDeal(st.dealer, st.n, st.round) + 300;
  const hand = document.querySelector('.hand');
  if (hand) hand.classList.add('dealing');
}

// Pre-selected card: play it as soon as it's your turn, if the rules allow it then.
let autoTimer = 0;
function autoPlay() {
  if (M.view !== 'online' || !M.pre || !M.st) return;
  const st = M.st, me = (st.players || []).indexOf(M.uid);
  if (st.phase !== 'play' || me < 0 || !(st.hands[me] || []).includes(M.pre)) { M.pre = null; return; }
  if (st.turn !== me || M.busy || autoTimer || st.undo) return;
  autoTimer = setTimeout(() => { // a short pause so the card before yours is seen landing
    autoTimer = 0;
    const s = M.st, m = s ? s.players.indexOf(M.uid) : -1, c = M.pre;
    if (!c || !s || s.phase !== 'play' || s.turn !== m || s.undo) return;
    M.pre = null;
    if (!E.legalCards(s, m).includes(c)) {
      const led = E.suit(s.trick[0].c);
      M.note = `Your pre-selected ${E.rankLabel(c)}${E.SYM[E.suit(c)]} couldn’t be played: you have to follow ${E.SUIT_NAME[led]}. Pick again.`;
      render();
      return;
    }
    move((x, mm) => E.play(x, mm, c));
  }, 500);
}

function move(fn, { instant = true } = {}) {
  M.note = '';
  // Online: show the result on your screen straight away, then confirm it with the server.
  // If the server says no (someone else moved first), go back to what the server has.
  if (M.busy) return; // one move at a time
  const mine = JSON.parse(JSON.stringify(M.st));
  if (instant && fn(mine, mine.players.indexOf(M.uid))) {
    mine.seq = (mine.seq || 0) + 1;
    M.optimistic = mine;
    M.st = mine;
  }
  guard(async () => {
    try {
      await M.net.apply(M.code, (s) => fn(s, s.players.indexOf(M.uid)));
    } catch (e) {
      M.optimistic = null;
      if (M.snap) M.st = M.snap;
      throw e;
    }
  });
}

const saveScore = () => store.set('judgement.score', JSON.stringify(M.score));
$app.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'fbtext' || t.id === 'fbname') { // update the count and Send button without redrawing
    if (t.id === 'fbtext') M.fbText = t.value; else M.fbName = t.value;
    const c = $app.querySelector('.fb-count'); if (c) c.textContent = `${M.fbText.length}/1000`;
    const s = $app.querySelector('[data-act=fb-send]'); if (s) s.disabled = M.busy || !M.fbText.trim();
    return;
  }
  if (t.dataset.msName) { M.score.setup.names[Number(t.dataset.msName)] = t.value; saveScore(); return; }
  if (t.id === 'name') M.name = t.value;
  else if (t.id === 'code') M.codeIn = t.value.toUpperCase();
  else if (t.id === 'rounds') M.rounds = Number(t.value) || 0;
});
$app.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.dataset.msName) { const nx = document.getElementById(`ms-name-${Number(e.target.dataset.msName) + 1}`); if (nx) nx.focus(); else e.target.blur(); }
  if (e.key === 'Enter' && e.target.id === 'code') $app.querySelector('[data-act=join]')?.click();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && (M.fbOpen || M.avOpen)) { M.fbOpen = false; M.avOpen = false; M.err = ''; render(); } });
$app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  if (b.dataset.act.startsWith('ms-') && scorer.scorerClick(M.score, b.dataset.act, Number(b.dataset.v))) {
    saveScore(); M.note = ''; M.err = ''; M.shareText = '';
    render();
    if (['ms-start', 'ms-next', 'ms-fix', 'ms-new', 'ms-back', 'ms-finish', 'ms-resume'].includes(b.dataset.act)) window.scrollTo(0, 0);
    return;
  }
  switch (b.dataset.act) {
    case 'create': if (!needName()) guard(async () => enterOnline(await M.net.createTable(M.name, M.newMode, M.avatar), 'seated')); break;
    case 'tab': M.tab = b.dataset.v === 'score' ? 'score' : 'play'; store.set('judgement.tab', M.tab); M.err = ''; M.note = ''; render(); break;
    case 'newmode': M.newMode = b.dataset.v === 'public' ? 'public' : 'private'; render(); break;
    case 'join': {
      if (needName()) break;
      const code = M.codeIn.trim().toUpperCase();
      if (!/^[A-Z]{4}$/.test(code)) { M.err = 'Enter the four-letter table code.'; render(); break; }
      guard(async () => enterOnline(code, await M.net.joinTable(code, M.name, M.avatar)));
      break;
    }
    case 'watch': {
      const code = (M.view === 'invite' ? M.codeIn : M.codeIn.trim().toUpperCase());
      if (!/^[A-Z]{4}$/.test(code)) { M.err = 'Enter the four-letter table code.'; render(); break; }
      guard(async () => {
        if (!(await M.net.peek(code))) throw Object.assign(new Error(`There’s no table with code ${code}.`), { code: 'missing' });
        enterOnline(code, 'chose-watch');
      });
      break;
    }
    case 'sit': if (!needName()) guard(async () => { const r = await M.net.joinTable(M.code, M.name, M.avatar); if (r !== 'seated') M.note = 'The game started before you sat down, so you’re watching.'; }); break;
    case 'kick': { const who = b.dataset.uid; guard(() => M.net.removePlayer(M.code, who)); break; }
    case 'end-ask': M.confirmEnd = true; render(); break;
    case 'end-no': M.confirmEnd = false; render(); break;
    case 'end-yes': M.confirmEnd = false; guard(() => M.net.backToLobby(M.code)); break;
    case 'to-lobby': guard(() => M.net.backToLobby(M.code)); break;
    case 'share': shareResults(); break;
    case 'copy-pic': copyPicture(); break;
    case 'copy-score': copyScore(); break;
    case 'rematch': { const v = b.dataset.v === '1'; guard(() => M.net.apply(M.code, (s) => {
      if (s.phase !== 'over' || !s.players.includes(M.uid)) return false;
      s.rematch = { ...(s.rematch || {}), [M.uid]: v };
      return true;
    })); break; }
    case 'ready': { const v = b.dataset.v === '1'; guard(() => M.net.setReady(M.code, v)); break; }
    case 'stats': e.preventDefault(); openStats(false); break;
    case 'stats-refresh': openStats(true); break;
    case 'av-open': Object.assign(M, { avOpen: true, draft: M.avatar }); render(); document.getElementById('av-random')?.focus(); break;
    case 'av-cancel': M.avOpen = false; render(); break;
    case 'av-random': M.draft = A.randomAvatar(); render(); break;
    case 'av-preset': M.draft = b.dataset.v; render(); break;
    case 'av-step': M.draft = A.step(M.draft, Number(b.dataset.part), Number(b.dataset.v)); render(); break;
    case 'av-save': saveAvatar(); break;
    case 'fb-open': Object.assign(M, { fbOpen: true, fbSent: false, err: '' }); render(); document.getElementById('fbtext')?.focus(); break;
    case 'fb-close': Object.assign(M, { fbOpen: false, err: '' }); render(); break;
    case 'fb-send': sendFeedback(); break;
    case 'alerts': alerts.setOn(!alerts.isOn()); render(); break;
    case 'invite': shareInvite(); break;
    case 'copy': copyInvite(); break;
    case 'start': guard(() => M.net.startGame(M.code, M.rounds || E.maxRounds(M.st.players.length, M.st.decks === 2 ? 2 : 1))); break;
    case 'decks': { const v = Number(b.dataset.v); if (M.st && (M.st.decks || 1) !== v) guard(() => M.net.setDecks(M.code, v)); break; }
    case 'leave': leave(); break;
    case 'home':
      try { history.replaceState(null, '', location.pathname + location.search); } catch { /* ignore */ }
      Object.assign(M, { view: 'home', err: '', note: '', codeIn: '' });
      render();
      break;
    case 'bid': { const v = Number(b.dataset.v); move((s, me) => E.bid(s, me, v)); break; }
    case 'play': { const c = b.dataset.c; move((s, me) => E.play(s, me, c)); break; }
    case 'rebid': { const v = Number(b.dataset.v); move((s, me) => E.changeBid(s, me, v)); break; }
    case 'undo': move((s, me) => E.requestUndo(s, me)); break;
    case 'undo-cancel': move((s, me) => E.cancelUndo(s, me)); break;
    case 'undo-yes': move((s, me) => E.voteUndo(s, me, true)); break;
    case 'undo-no': move((s, me) => E.voteUndo(s, me, false)); break;
    case 'pre': { const c = b.dataset.c; M.pre = M.pre === c ? null : c; M.note = ''; render(); break; }
    case 'next': move((s) => E.nextRound(s), { instant: false }); break; // shuffles: wait for the server's deal
    case 'again':
      // New seats for everyone. If Firebase still has the old rules (which lock seats), restart without shuffling.
      guard(async () => {
        try {
          await M.net.apply(M.code, (s) => E.playAgain(s));
        } catch (e) {
          if (!e || e.code !== 'permission-denied') throw e;
          await M.net.apply(M.code, (s) => E.playAgain(s, undefined, { shuffle: false }));
          M.note = 'New game started with the same seats. To shuffle seats on Play again, publish the latest firestore.rules in Firebase.';
        }
      });
      break;
  }
});

let wasNarrow = window.innerWidth < 680;
window.addEventListener('resize', () => {
  const n = window.innerWidth < 680;
  if (n !== wasNarrow) { wasNarrow = n; render(); return; }
  cancelAnimationFrame(layoutFrame);
  layoutFrame = requestAnimationFrame(layoutTable);
});
let layoutFrame = 0;

// Reactions go through Firebase so everyone at the table sees them.
react.init((kind, v) => {
  if (M.view === 'online' && M.net) {
    const watching = !(M.st && (M.st.players || []).includes(M.uid));
    M.net.sendReaction(M.code, kind, v, watching ? M.name.trim() : undefined).catch((e) => {
      M.err = e && e.code === 'permission-denied' && watching
        ? 'Watchers’ reactions need the latest Firebase rules: ask the table’s owner to publish firestore.rules again.'
        : errText(e);
      render();
    });
  }
});

/* ---------- start ---------- */
// Everyone gets a random ready-made avatar on their first visit, and keeps it until they change it.
M.avatar = store.get('judgement.avatar') || '';
if (!A.isAvatar(M.avatar)) { M.avatar = A.PRESETS[Math.floor(Math.random() * A.PRESETS.length)]; store.set('judgement.avatar', M.avatar); }
// Opened from an invite link (…/#ABCD)? Go straight to that table's join screen.
const invited = location.hash.slice(1).toUpperCase();
if (configured && /^[A-Z]{4}$/.test(invited)) Object.assign(M, { view: 'invite', codeIn: invited });
render();
if (configured) {
  (async () => {
    try {
      M.net = await import('./net.js');
      M.uid = await M.net.connect();
      M.netState = 'ready';
      if (store.get('judgement.imported') !== importFlag()) importPast();
    } catch (e) {
      console.error(e);
      M.netState = 'failed';
    }
    // Invite link: if you already have a seat there (e.g. after a reload), sit straight back down.
    // Otherwise show the invite screen, where you choose to play or just watch.
    if (M.netState === 'ready' && M.view === 'invite') {
      const code = M.codeIn;
      try {
        const st = await M.net.peek(code);
        if (st && (st.players || []).includes(M.uid)) { enterOnline(code, 'seated'); return; }
        M.inviteInfo = !st ? 'missing' : st.phase === 'lobby' ? 'lobby' : 'started';
      } catch (e) { M.err = errText(e); M.inviteInfo = 'lobby'; }
    }
    if (M.view === 'home' || M.view === 'invite') render();
  })();
}

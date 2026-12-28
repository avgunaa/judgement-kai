// Firebase layer: anonymous sign-in plus one Firestore document per table at
// games/{CODE}. Every move runs in a transaction, so two players acting at the
// same moment can never overwrite each other.
import * as E from './engine.js';
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.2.0/';
let fs, db;
export let uid = null;

const fail = (code, message) => Object.assign(new Error(message), { code });

export async function connect() {
  const [appM, authM, fsM] = await Promise.all([
    import(SDK + 'firebase-app.js'),
    import(SDK + 'firebase-auth.js'),
    import(SDK + 'firebase-firestore.js'),
  ]);
  fs = fsM;
  const app = appM.initializeApp(firebaseConfig);
  const auth = authM.getAuth(app);
  db = fs.initializeFirestore(app, { ignoreUndefinedProperties: true });
  await auth.authStateReady(); // reuse the same anonymous player after a reload
  if (!auth.currentUser) await authM.signInAnonymously(auth);
  uid = auth.currentUser.uid;
  return uid;
}

const ref = (code) => fs.doc(db, 'games', code);

// Firestore can't store an array inside an array, so hands go in as a map
// {"0": [...], "1": [...]} and come back out as an array.
const toDb = (st) => (Array.isArray(st.hands)
  ? { ...st, hands: Object.fromEntries(st.hands.map((h, i) => [String(i), h])) } : st);
const fromDb = (d) => {
  if (!d) return null;
  const st = JSON.parse(JSON.stringify(d));
  if (st.hands && !Array.isArray(st.hands)) st.hands = Array.from({ length: st.n }, (_, i) => st.hands[i] || []);
  return st;
};

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const makeCode = () => {
  const a = new Uint32Array(4);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => LETTERS[x % LETTERS.length]).join('');
};

export async function createTable(name, mode, avatar) {
  for (let k = 0; k < 6; k++) {
    const code = makeCode();
    try {
      await fs.runTransaction(db, async (tx) => {
        if ((await tx.get(ref(code))).exists()) throw fail('taken', 'Code taken');
        const now = Date.now();
        tx.set(ref(code), { phase: 'lobby', host: uid, players: [uid], names: [name], avatars: { [uid]: avatar }, mode: mode === 'public' ? 'public' : 'private', created: now, updated: now });
      });
      return code;
    } catch (e) {
      if (e.code !== 'taken') throw e;
    }
  }
  throw fail('busy', 'Couldn’t find a free table code. Try again.');
}

/** Look at a table without joining it: its state, or null if there's no such table. */
export async function peek(code) {
  const s = await fs.getDoc(ref(code));
  return s.exists() ? fromDb(s.data()) : null;
}

/** Sit at a table, or watch if the game has already started. Returns 'seated' or 'watching'. */
export function joinTable(code, name, avatar) {
  return fs.runTransaction(db, async (tx) => {
    const s = await tx.get(ref(code));
    if (!s.exists()) throw fail('missing', `There’s no table with code ${code}.`);
    const d = s.data();
    const i = d.players.indexOf(uid);
    if (i >= 0) {
      if ((name && d.names[i] !== name) || (d.avatars || {})[uid] !== avatar) {
        const names = d.names.slice();
        if (name) names[i] = name;
        tx.update(ref(code), { names, avatars: { ...d.avatars, [uid]: avatar }, updated: Date.now() });
      }
      return 'seated';
    }
    if (d.phase !== 'lobby') return 'watching';
    const seats = E.maxPlayers(d.decks === 2 ? 2 : 1);
    if (d.players.length >= seats) throw fail('full', `That table is full: ${seats} players at most${seats < E.MAX_PLAYERS ? ' with one deck' : ''}.`);
    tx.update(ref(code), { players: [...d.players, uid], names: [...d.names, name], avatars: { ...keepFor(d.avatars, d.players), [uid]: avatar }, updated: Date.now() });
    return 'seated';
  });
}

/** Leave a table that hasn't started. If the host leaves, the table closes. */
export function leaveLobby(code) {
  return fs.runTransaction(db, async (tx) => {
    const s = await tx.get(ref(code));
    if (!s.exists()) return;
    const d = s.data();
    if (d.phase !== 'lobby' || !d.players.includes(uid)) return;
    if (d.host === uid) { tx.delete(ref(code)); return; }
    const keep = d.players.map((p, i) => (p === uid ? -1 : i)).filter((i) => i >= 0);
    tx.update(ref(code), { players: keep.map((i) => d.players[i]), names: keep.map((i) => d.names[i]), updated: Date.now() });
  });
}

// ---- Host controls ----
// A lobby document: the seats and names only. Writing it with set() clears any game in progress.
// Only the entries of a per-player map (avatars, rematch, ready) for people still seated.
const keepFor = (map, players) => Object.fromEntries(Object.entries(map || {}).filter(([id]) => players.includes(id)));
// Rematch answers carry over from a finished game; "ready" starts fresh unless we're already in the lobby.
const lobbyDoc = (d, players, names) => ({ phase: 'lobby', host: d.host, players, names, decks: d.decks === 2 ? 2 : 1, mode: d.mode === 'public' ? 'public' : 'private',
  avatars: keepFor(d.avatars, players), rematch: keepFor(d.rematch, players), ready: d.phase === 'lobby' ? keepFor(d.ready, players) : {}, created: d.created || Date.now(), updated: Date.now() });

/** Change your own avatar, in the lobby or during a game. */
export function setAvatar(code, avatar) {
  return fs.runTransaction(db, async (tx) => {
    const d = (await tx.get(ref(code))).data();
    if (!d || !d.players.includes(uid)) return;
    tx.update(ref(code), { avatars: { ...d.avatars, [uid]: avatar }, updated: Date.now() });
  });
}

/** In the lobby: say you're ready to play (or not). */
export function setReady(code, ready) {
  return fs.runTransaction(db, async (tx) => {
    const d = (await tx.get(ref(code))).data();
    if (!d || d.phase !== 'lobby' || !d.players.includes(uid)) throw fail('illegal', 'You can only get ready in the lobby, at a seat.');
    tx.update(ref(code), { ready: { ...keepFor(d.ready, d.players), [uid]: !!ready }, updated: Date.now() });
  });
}

/** Host: end the game in progress (or reopen the table after one) and go back to the lobby with the same people. */
export function backToLobby(code) {
  return fs.runTransaction(db, async (tx) => {
    const d = (await tx.get(ref(code))).data();
    if (!d || d.host !== uid) throw fail('illegal', 'Only the host can do that.');
    if (d.phase === 'lobby') return;
    tx.set(ref(code), lobbyDoc(d, d.players, d.names));
  });
}

/** Host: remove a player, before a game (in the lobby) or after one (which reopens the lobby). */
export function removePlayer(code, who) {
  return fs.runTransaction(db, async (tx) => {
    const d = (await tx.get(ref(code))).data();
    if (!d || d.host !== uid) throw fail('illegal', 'Only the host can remove people.');
    if (d.phase !== 'lobby' && d.phase !== 'over') throw fail('illegal', 'End the game first to remove someone.');
    if (who === d.host || !d.players.includes(who)) return;
    const keep = d.players.map((p, i) => (p === who ? -1 : i)).filter((i) => i >= 0);
    tx.set(ref(code), lobbyDoc(d, keep.map((i) => d.players[i]), keep.map((i) => d.names[i])));
  });
}

/** Host: play the next game with 1 or 2 decks (lobby only). */
export function setDecks(code, decks) {
  return fs.runTransaction(db, async (tx) => {
    const d = (await tx.get(ref(code))).data();
    if (!d || d.host !== uid) throw fail('illegal', 'Only the host can change the decks.');
    if (d.phase !== 'lobby') throw fail('illegal', 'Change the decks in the lobby, before dealing.');
    if (d.players.length > E.maxPlayers(decks === 2 ? 2 : 1)) throw fail('illegal', `More than ${E.maxPlayers(1)} players need two decks.`);
    tx.update(ref(code), { decks: decks === 2 ? 2 : 1, updated: Date.now() });
  });
}

export function startGame(code, rounds) {
  return fs.runTransaction(db, async (tx) => {
    const s = await tx.get(ref(code));
    const d = s.data();
    if (!d || d.phase !== 'lobby' || d.host !== uid) throw fail('illegal', 'Only the host can deal.');
    if (d.players.length < E.MIN_PLAYERS) throw fail('illegal', 'You need at least 2 players.');
    const st = E.newGame(d.players, d.names, rounds, undefined, d.decks === 2 ? 2 : 1);
    Object.assign(st, { host: d.host, avatars: keepFor(d.avatars, d.players), mode: d.mode === 'public' ? 'public' : 'private', created: d.created, updated: Date.now() });
    tx.set(ref(code), toDb(st));
  });
}

/** Apply a move: fn(state) changes the state and returns true if the move is legal. */
export function apply(code, fn) {
  return fs.runTransaction(db, async (tx) => {
    const st = fromDb((await tx.get(ref(code))).data());
    if (!st || st.phase === 'lobby' || !fn(st)) throw fail('illegal', 'That move isn’t allowed right now.');
    st.seq = (st.seq || 0) + 1;
    st.updated = Date.now();
    tx.set(ref(code), toDb(st));
  });
}

/**
 * Send a reaction (emoji, word or GIF file name). Each person has one reactions document,
 * overwritten each time. Watchers add their name, since they have no seat to show it over.
 */
export function sendReaction(code, kind, v, watcherName) {
  const d = { kind, v, at: Date.now() };
  if (watcherName !== undefined) d.name = String(watcherName).slice(0, 16);
  return fs.setDoc(fs.doc(db, 'games', code, 'reactions', uid), d);
}

/** Call onReaction(uid, kind, value) for each reaction sent after we started listening. */
export function watchReactions(code, onReaction) {
  let first = true; // the first snapshot holds old reactions: skip them
  return fs.onSnapshot(fs.collection(db, 'games', code, 'reactions'), (snap) => {
    if (first) { first = false; return; }
    for (const ch of snap.docChanges()) {
      if (ch.type === 'removed') continue;
      const d = ch.doc.data();
      if (d && typeof d.kind === 'string' && typeof d.v === 'string') onReaction(ch.doc.id, d.kind, d.v, typeof d.name === 'string' ? d.name : '');
    }
  }, () => {});
}

// ---- Feedback and anonymous stats ----

/** Save a feedback message. The site can't read feedback back; the owner reads it in the Firebase console. */
export function sendFeedback({ text, name, where }) {
  const d = { text, where, at: fs.serverTimestamp() };
  if (name) d.name = name;
  return fs.addDoc(fs.collection(db, 'feedback'), d);
}

const has = async (...path) => (await fs.getDoc(fs.doc(db, ...path))).exists();

/** Save once. If it fails because someone else's browser saved it at the same moment, that's fine. */
async function saveOnce(path, write) {
  for (let tries = 1; ; tries++) {
    if (await has(...path)) return;
    try { await write(); return; } catch (e) {
      if (tries >= 4) { if (await has(...path)) return; throw e; }
      await new Promise((r) => setTimeout(r, 150 * tries + Math.random() * 250));
    }
  }
}

/** Add one person's result to the running totals for their name, once per game. */
const addSeat = ({ id, ...r }) => saveOnce(['seats', id], () => fs.runTransaction(db, async (tx) => {
  const seat = fs.doc(db, 'seats', id), total = fs.doc(db, 'totals', r.key);
  const done = await tx.get(seat), old = await tx.get(total);
  if (done.exists()) return;
  const t = old.exists() ? old.data() : { games: 0, wins: 0, rounds: 0, hits: 0, points: 0, best: r.score };
  tx.set(seat, { ...r, at: fs.serverTimestamp() });
  tx.set(total, {
    name: r.name, games: t.games + 1, wins: t.wins + r.won, rounds: t.rounds + r.rounds, hits: t.hits + r.hits,
    points: t.points + r.score, best: Math.max(t.best, r.score), last: id, at: fs.serverTimestamp(),
  });
}));

/**
 * Record a finished game, once however many browsers try:
 * - stats/{gameId}: the anonymous game;
 * - players/{uid}/games: your own result, private to this browser;
 * - seats/ and totals/: everyone's result by name, so nobody has to come back to be counted.
 *   These don't say which browser a name came from.
 */
export async function recordGame(st, mode) {
  if (!st.gameId || st.phase !== 'over') return;
  const gen = mode === 'public' ? 1 : 0, at = fs.serverTimestamp(), i = st.players.indexOf(uid);
  await saveOnce(['stats', st.gameId], () => fs.setDoc(fs.doc(db, 'stats', st.gameId), { ...E.gameSummary(st), gen, at }));
  const name = String((st.names || [])[i] || '').trim();
  if (i >= 0 && name) {
    const path = ['players', uid, 'games', st.gameId];
    await saveOnce(path, () => fs.setDoc(fs.doc(db, ...path), { ...E.playerSummary(st, i), name, key: E.nameKey(name), decks: st.decks === 2 ? 2 : 1, gen, at }));
  }
  for (const r of E.seatResults(st)) await addSeat(r);
}

/**
 * Add finished games still stored in tables this browser sat at: ones from before stats existed,
 * or that ended after the player closed the page. A table only keeps its latest game.
 * done: ids of games already added from here, to skip. Returns the updated list.
 * own: also add this browser's own saved results by name (for games whose table has moved on).
 */
export async function importPastGames(done, own) {
  const mine = await fs.getDocs(fs.query(fs.collection(db, 'games'), fs.where('players', 'array-contains', uid)));
  const added = new Set(done);
  let failed = null;
  for (const t of mine.docs) {
    const d = t.data();
    if (d.phase !== 'over' || !(d.hist || []).length) continue;
    const st = { ...d, n: d.players.length, gameId: d.gameId || E.oldGameId(t.id, d) };
    if (added.has(st.gameId)) continue;
    try { await recordGame(st, d.mode); added.add(st.gameId); } catch (e) { failed = e; } // carry on with the other tables
  }
  if (own) {
    for (const g of (await fs.getDocs(fs.query(fs.collection(db, 'players', uid, 'games'), fs.limit(200)))).docs) {
      if (added.has(g.id)) continue;
      const { name, rounds, hits, won, score } = g.data(), key = E.nameKey(name);
      try { await addSeat({ id: `${g.id}_${key}`, game: g.id, name, key, rounds, hits, won, score }); } catch (e) { failed = e; }
    }
  }
  return { done: [...added], failed };
}

// Totals worked out by Firestore, without downloading every record. Firestore limits how many
// totals one request may hold, so each is its own request.
async function totals(col, fields) {
  const [games, ...sums] = await Promise.all([
    fs.getCountFromServer(col).then((s) => s.data().count),
    ...fields.map((f) => fs.getAggregateFromServer(col, { v: fs.sum(f) }).then((s) => s.data().v || 0)),
  ]);
  return { games, ...Object.fromEntries(fields.map((f, k) => [f, sums[k]])) };
}

const allGames = () => totals(fs.collection(db, 'stats'), ['rounds', 'bids', 'hits']);

async function myGames() {
  const col = fs.collection(db, 'players', uid, 'games');
  const [t, best, recent] = await Promise.all([
    totals(col, ['won', 'rounds', 'hits', 'score']),
    fs.getDocs(fs.query(col, fs.orderBy('score', 'desc'), fs.limit(1))),
    fs.getDocs(fs.query(col, fs.orderBy('at', 'desc'), fs.limit(50))),
  ]);
  const names = new Map(); // the names this browser has used lately, newest first
  for (const d of recent.docs) { const { name } = d.data(), k = E.nameKey(name); if (!names.has(k)) names.set(k, name); }
  return { ...t, best: best.empty ? null : best.docs[0].data().score, names: [...names.values()] };
}

/** Every name with a finished game (up to 300, most games first). */
async function byName() {
  const s = await fs.getDocs(fs.query(fs.collection(db, 'totals'), fs.orderBy('games', 'desc'), fs.limit(300)));
  return s.docs.map((d) => d.data());
}

/** Everything on the stats page. A part that can't be loaded comes back as null. */
export async function loadStats() {
  const part = (p) => p.catch((e) => { console.error(e); return null; });
  const [all, mine, names] = await Promise.all([part(allGames()), part(myGames()), part(byName())]);
  return { all, mine, names };
}

export function watch(code, onState, onError) {
  return fs.onSnapshot(ref(code), (s) => onState(s.exists() ? fromDb(s.data()) : null), onError);
}

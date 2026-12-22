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

export async function createTable(name, mode = 'private') {
  for (let k = 0; k < 6; k++) {
    const code = makeCode();
    try {
      await fs.runTransaction(db, async (tx) => {
        if ((await tx.get(ref(code))).exists()) throw fail('taken', 'Code taken');
        const now = Date.now();
        tx.set(ref(code), { phase: 'lobby', host: uid, players: [uid], names: [name], mode: mode === 'public' ? 'public' : 'private', created: now, updated: now });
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
export function joinTable(code, name) {
  return fs.runTransaction(db, async (tx) => {
    const s = await tx.get(ref(code));
    if (!s.exists()) throw fail('missing', `There’s no table with code ${code}.`);
    const d = s.data();
    const i = d.players.indexOf(uid);
    if (i >= 0) {
      if (name && d.names[i] !== name) {
        const names = d.names.slice();
        names[i] = name;
        tx.update(ref(code), { names, updated: Date.now() });
      }
      return 'seated';
    }
    if (d.phase !== 'lobby') return 'watching';
    const seats = E.maxPlayers(d.decks === 2 ? 2 : 1);
    if (d.players.length >= seats) throw fail('full', `That table is full: ${seats} players at most${seats < E.MAX_PLAYERS ? ' with one deck' : ''}.`);
    tx.update(ref(code), { players: [...d.players, uid], names: [...d.names, name], updated: Date.now() });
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
// Only the entries of a per-player map (rematch, ready) for people still seated.
const keepFor = (map, players) => Object.fromEntries(Object.entries(map || {}).filter(([id]) => players.includes(id)));
// Rematch answers carry over from a finished game; "ready" starts fresh unless we're already in the lobby.
const lobbyDoc = (d, players, names) => ({ phase: 'lobby', host: d.host, players, names, decks: d.decks === 2 ? 2 : 1, mode: d.mode === 'public' ? 'public' : 'private',
  rematch: keepFor(d.rematch, players), ready: d.phase === 'lobby' ? keepFor(d.ready, players) : {}, created: d.created || Date.now(), updated: Date.now() });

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
    Object.assign(st, { host: d.host, mode: d.mode === 'public' ? 'public' : 'private', created: d.created, updated: Date.now() });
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

/** Record a finished game once: the id is the game's random id, and the rules only allow creating it. */
export function recordGame(st, mode) {
  if (!st.gameId || st.phase !== 'over') return Promise.resolve();
  return fs.setDoc(fs.doc(db, 'stats', st.gameId), { ...E.gameSummary(st), gen: mode === 'public' ? 1 : 0, at: fs.serverTimestamp() });
}

/** Totals for the stats page, worked out by Firestore (it doesn't download every game). */
export async function loadStats() {
  const games = fs.collection(db, 'stats');
  const [totals, sizes, best] = await Promise.all([
    fs.getAggregateFromServer(games, {
      games: fs.count(), rounds: fs.sum('rounds'), seats: fs.sum('n'), bids: fs.sum('bids'), hits: fs.sum('hits'), two: fs.sum('two'), gen: fs.sum('gen'),
    }),
    Promise.all(Array.from({ length: 11 }, (_, k) => fs.getCountFromServer(fs.query(games, fs.where('n', '==', k + 2))).then((s) => [k + 2, s.data().count]))),
    fs.getDocs(fs.query(games, fs.orderBy('win', 'desc'), fs.limit(1))),
  ]);
  return { ...totals.data(), sizes: Object.fromEntries(sizes), best: best.empty ? null : best.docs[0].data().win };
}

export function watch(code, onState, onError) {
  return fs.onSnapshot(ref(code), (s) => onState(s.exists() ? fromDb(s.data()) : null), onError);
}

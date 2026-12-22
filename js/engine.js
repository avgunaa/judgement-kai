// Judgement rules engine.
// Pure functions over a plain JSON game state, so the same code runs in the
// browser, inside a Firestore transaction and in tests.
//
// Cards are strings: rank (2-14, where 11=J 12=Q 13=K 14=A) followed by a suit
// letter, e.g. "14S" is the ace of spades and "10H" the ten of hearts.
// With two decks, the second deck's cards end in "*" ("14S*"), so the two copies
// of a card stay distinct. They look and rank exactly the same.

export const SUITS = ['C', 'D', 'H', 'S']; // trump rotation order
export const SYM = { C: '♣', D: '♦', H: '♥', S: '♠' };
export const SUIT_NAME = { C: 'Clubs', D: 'Diamonds', H: 'Hearts', S: 'Spades' };
const FACE = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const HAND_ORDER = { S: 0, H: 1, C: 2, D: 3 }; // alternate colours when sorting a hand

const base = (c) => String(c).replace('*', ''); // the card without its deck marker
export const rank = (c) => Number(base(c).slice(0, -1));
export const suit = (c) => base(c).slice(-1);
export const rankLabel = (c) => FACE[rank(c)] || String(rank(c));
export const isRed = (s) => s === 'D' || s === 'H';
export const sortHand = (a, b) => HAND_ORDER[suit(a)] - HAND_ORDER[suit(b)] || rank(b) - rank(a);

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12; // the most at any table (needs two decks)
/** Seats available: 8 with one deck, 12 with two (104 cards). */
export const maxPlayers = (decks = 1) => (decks === 2 ? 12 : 8);

/** Number of rounds for n players: min(10, floor(cards / n)), with 52 cards per deck. */
export const maxRounds = (n, decks = 1) => Math.min(10, Math.floor((52 * decks) / n));

/** Round 1 is the blind round: you see everyone's card but your own. */
export const isBlind = (st) => st.round === 1;

const cryptoRng = (n) => {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0] % n;
};

export function freshDeck(decks = 1) {
  const d = [];
  for (let k = 0; k < decks; k++) for (const s of SUITS) for (let r = 2; r <= 14; r++) d.push(r + s + (k ? '*' : ''));
  return d;
}

/** Deal round st.round: shuffle, deal R cards each, set trump, open bidding. */
export function deal(st, rng = cryptoRng) {
  const { n, round: R } = st;
  const d = freshDeck(st.decks || 1);
  for (let i = d.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  st.trump = SUITS[(R - 1) % 4];
  st.hands = [];
  for (let i = 0; i < n; i++) st.hands.push(d.slice(i * R, i * R + R).sort(sortHand));
  st.bids = Array(n).fill(-1); // -1 = not bid yet
  st.won = Array(n).fill(0);
  st.first = (st.dealer + 1) % n; // first bidder, and leads the first hand
  st.turn = st.first;
  st.phase = 'bid';
  st.trick = []; // [{p, c}] cards on the table this hand
  st.last = null; // {cards, w} the hand just finished, for display
  st.undo = null; // {p, c, yes: [players who agreed]} while someone asks to take a card back
  st.undoNo = null; // {p, by} the last undo someone said no to (shown until the next card)
}

/**
 * New game for players (array of ids) with display names, played with 1 or 2 decks.
 * total defaults to maxRounds(n, decks); the dealer is picked at random.
 */
export function newGame(players, names, total, rng = cryptoRng, decks = 1) {
  const n = players.length;
  decks = decks === 2 ? 2 : 1;
  if (n < MIN_PLAYERS || n > maxPlayers(decks)) throw new Error(`Judgement needs 2 to ${maxPlayers(decks)} players with ${decks} deck${decks === 2 ? 's' : ''}`);
  const st = {
    v: 2, n, decks, players: players.slice(), names: names.slice(),
    gameId: Array.from({ length: 16 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[rng(36)]).join(''), // anonymous id for stats
    total: Math.max(1, Math.min(total || maxRounds(n, decks), maxRounds(n, decks))),
    round: 1, dealer: rng(n), scores: Array(n).fill(0), hist: [], seq: 0,
  };
  deal(st, rng);
  return st;
}

/**
 * The bid the current bidder may not make (only the last bidder), or -1.
 * Round 1 is exempt: it's blind, so its bids may add up to 1.
 */
export function forbiddenBid(st) {
  if (st.phase !== 'bid' || isBlind(st)) return -1;
  const placed = st.bids.filter((b) => b >= 0);
  if (placed.length !== st.n - 1) return -1;
  const f = st.round - placed.reduce((a, b) => a + b, 0);
  return f >= 0 && f <= st.round ? f : -1;
}

/** Player p bids b. Returns false (and changes nothing) if not allowed. */
export function bid(st, p, b) {
  if (st.phase !== 'bid' || st.turn !== p) return false;
  if (!Number.isInteger(b) || b < 0 || b > st.round || b === forbiddenBid(st)) return false;
  st.bids[p] = b;
  if (st.bids.some((x) => x < 0)) {
    st.turn = (p + 1) % st.n;
    return true;
  }
  st.phase = 'play';
  st.turn = st.first;
  if (isBlind(st)) {
    // Blind round: nobody chooses anything, everyone turns over their one card.
    for (let k = 0; k < st.n; k++) play(st, st.turn, st.hands[st.turn][0]);
  }
  return true;
}

/** Who bid just before the current bidder. */
export const prevBidder = (st) => (st.turn - 1 + st.n) % st.n;

/** You may change your bid until the next player has bid. The dealer bids last, so never gets to. */
export function canChangeBid(st, p) {
  return st.phase === 'bid' && p === prevBidder(st) && p !== st.dealer && st.bids[p] >= 0 && st.bids[st.turn] < 0;
}

export function changeBid(st, p, b) {
  if (!canChangeBid(st, p) || !Number.isInteger(b) || b < 0 || b > st.round || b === st.bids[p]) return false;
  st.bids[p] = b;
  return true;
}

/**
 * Undo: right after playing, you can ask to take your card back. Play pauses until
 * every other player agrees (one "no" cancels it). Once the next card is played it's
 * too late, and the player who completes the hand can't undo (the hand is already won).
 */
export function canRequestUndo(st, p) {
  return st.phase === 'play' && !st.undo && st.trick.length > 0 && st.trick[st.trick.length - 1].p === p;
}

export function requestUndo(st, p) {
  if (!canRequestUndo(st, p)) return false;
  st.undo = { p, c: st.trick[st.trick.length - 1].c, yes: [p] };
  st.undoNo = null;
  return true;
}

export function voteUndo(st, voter, agree) {
  const u = st.undo;
  if (!u || voter === u.p || u.yes.includes(voter) || !(voter >= 0 && voter < st.n)) return false;
  if (!agree) {
    st.undo = null;
    st.undoNo = { p: u.p, by: voter };
    return true;
  }
  u.yes.push(voter);
  if (u.yes.length === st.n) {
    const t = st.trick.pop();
    st.hands[t.p].push(t.c);
    st.hands[t.p].sort(sortHand);
    st.turn = t.p;
    st.undo = null;
  }
  return true;
}

export function cancelUndo(st, p) {
  if (!st.undo || st.undo.p !== p) return false;
  st.undo = null;
  return true;
}

/** Cards player p may play now: must follow the led suit if they can. */
export function legalCards(st, p) {
  const hand = st.hands[p] || [];
  if (!st.trick.length) return hand.slice();
  const led = suit(st.trick[0].c);
  const follow = hand.filter((c) => suit(c) === led);
  return follow.length ? follow : hand.slice();
}

/**
 * Does card a, played after b, beat b (the best so far: led suit or trump)?
 * An identical card (only possible with two decks) beats it: the later of two
 * identical highest cards wins the hand.
 */
export const beats = (a, b, trump) => (suit(a) === suit(b) ? rank(a) >= rank(b) : suit(a) === trump);

export function trickWinner(trick, trump) {
  let best = trick[0];
  for (const t of trick) if (beats(t.c, best.c, trump)) best = t;
  return best.p;
}

/** Points for a round: 10 x bid if exact (5 for a made 0), else -10 per hand off. */
export const roundPoints = (bidN, wonN) =>
  bidN === wonN ? (bidN === 0 ? 5 : 10 * bidN) : -10 * Math.abs(bidN - wonN);

/** Player p plays card c. Returns false if not allowed. */
export function play(st, p, c) {
  if (st.phase !== 'play' || st.turn !== p || st.undo || !legalCards(st, p).includes(c)) return false;
  st.undoNo = null;
  st.hands[p] = st.hands[p].filter((x) => x !== c);
  st.trick.push({ p, c });
  if (st.trick.length < st.n) {
    st.turn = (p + 1) % st.n;
    return true;
  }
  const w = trickWinner(st.trick, st.trump);
  st.won[w]++;
  st.last = { cards: st.trick, w };
  st.trick = [];
  st.turn = w;
  if (st.hands.every((h) => !h.length)) {
    const d = st.bids.map((b, i) => roundPoints(b, st.won[i]));
    d.forEach((x, i) => { st.scores[i] += x; });
    st.hist.push({ r: st.round, t: st.trump, b: st.bids.slice(), w: st.won.slice(), d });
    st.phase = st.round >= st.total ? 'over' : 'done';
  }
  return true;
}

export function nextRound(st, rng = cryptoRng) {
  if (st.phase !== 'done') return false;
  st.round++;
  st.dealer = (st.dealer + 1) % st.n;
  deal(st, rng);
  return true;
}

/**
 * A new seating order (indexes into the old one). It's never the same circle rotated, and
 * with 4 or more players never the same circle mirrored either, so people end up next to
 * someone new. (3 players have only the mirror to choose; 2 players have one arrangement.)
 */
export function reseat(n, rng = cryptoRng) {
  const rotated = (perm) => perm.every((v, i) => v === (perm[0] + i) % n);
  const mirrored = (perm) => perm.every((v, i) => v === (perm[0] - i + n) % n);
  const sameCircle = (perm) => rotated(perm) || (n >= 4 && mirrored(perm));
  let perm;
  for (let tries = 0; tries < 50; tries++) {
    perm = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = rng(i + 1); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    if (n < 3 || !sameCircle(perm)) break;
  }
  return perm;
}

/** Start a new game with the same players. Seats are shuffled unless shuffle is false. */
export function playAgain(st, rng = cryptoRng, { shuffle = true } = {}) {
  if (st.phase !== 'over') return false;
  const order = shuffle ? reseat(st.n, rng) : st.players.map((_, i) => i);
  const g = newGame(order.map((i) => st.players[i]), order.map((i) => st.names[i]), st.total, rng, st.decks || 1);
  g.seq = st.seq;
  Object.assign(st, g);
  delete st.rematch; // the new game starts with a clean slate
  delete st.ready;
  return true;
}

/**
 * Anonymous summary of a finished game, for the stats page: no names or ids.
 * bids = every bid made (players x rounds); hits = bids that were made exactly.
 */
export function gameSummary(st) {
  const rounds = st.hist.length;
  const hits = st.hist.reduce((t, r) => t + r.b.filter((b, i) => b === r.w[i]).length, 0);
  const decks = st.decks === 2 ? 2 : 1;
  return { n: st.n, decks, two: decks === 2 ? 1 : 0, rounds, bids: st.n * rounds, hits, win: Math.max(...st.scores) };
}

/**
 * An id for a finished game saved before games had their own ids. It's worked out from the
 * table code and the bids and hands won, so every browser gets the same id for the same game.
 */
export function oldGameId(code, st) {
  const text = st.hist.map((r) => [r.r, r.t, r.b.join(','), r.w.join(',')].join(':')).join('|');
  return `old-${code}-${hash(text)}`;
}

/** One player's result in a finished game, for their own stats and the stats by name. */
export function playerSummary(st, i) {
  return {
    n: st.n, rounds: st.hist.length, hits: st.hist.filter((r) => r.b[i] === r.w[i]).length,
    won: leaders(st).includes(i) ? 1 : 0, score: st.scores[i],
  };
}

/** Short, fixed fingerprint of a text (64-bit FNV-1a), safe to use in a database path. */
function hash(text) {
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < text.length; i++) h = BigInt.asUintN(64, (h ^ BigInt(text.charCodeAt(i))) * 0x100000001b3n);
  return h.toString(36);
}

/** Id for a name in the stats. Names that differ only in capitals or spacing are the same name. */
export const nameKey = (name) => 'n' + hash(String(name).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase());

/** Everyone's result in a finished game, each with its own id, for the stats by name. */
export function seatResults(st) {
  const seen = {};
  return st.players.map((_, i) => {
    const name = String(st.names[i] || '').trim(), key = nameKey(name);
    seen[key] = (seen[key] || 0) + 1; // two people with the same name in one game both count
    const { rounds, hits, won, score } = playerSummary(st, i);
    return { id: `${st.gameId}_${key}${seen[key] > 1 ? `_${seen[key]}` : ''}`, game: st.gameId, name, key, rounds, hits, won, score };
  }).filter((r) => r.name);
}

/** Indexes of the leader(s) by score. */
export const leaders = (st) => {
  const top = Math.max(...st.scores);
  return st.scores.map((s, i) => (s === top ? i : -1)).filter((i) => i >= 0);
};

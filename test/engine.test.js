import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import * as A from '../js/avatar.js';
import * as S from '../js/scorer.js';

const ids = (n) => Array.from({ length: n }, (_, i) => 'p' + i);

function randomGame(n) {
  let st = E.newGame(ids(n), ids(n));
  for (let guard = 0; st.phase !== 'over' && guard < 100000; guard++) {
    if (st.phase === 'bid') {
      const f = E.forbiddenBid(st);
      let b = Math.floor(Math.random() * (st.round + 1));
      if (b === f) b = (b + 1) % (st.round + 1);
      assert.ok(E.bid(st, st.turn, b));
    } else if (st.phase === 'play') {
      const l = E.legalCards(st, st.turn);
      assert.ok(E.play(st, st.turn, l[Math.floor(Math.random() * l.length)]));
    } else if (st.phase === 'done') {
      assert.ok(E.nextRound(st));
    }
    st = JSON.parse(JSON.stringify(st)); // state must survive a round trip through the database
  }
  return st;
}

test('rounds are min(10, floor(52 / n))', () => {
  assert.deepEqual([2, 3, 4, 5, 6, 7, 8].map((n) => E.maxRounds(n)), [10, 10, 10, 10, 8, 7, 6]);
});

test('full random games keep every rule, for 2 to 8 players', () => {
  for (let n = 2; n <= 8; n++) {
    for (let rep = 0; rep < 20; rep++) {
      const st = randomGame(n);
      assert.equal(st.hist.length, E.maxRounds(n));
      st.hist.forEach((r, i) => {
        assert.equal(r.r, i + 1);
        assert.equal(r.t, E.SUITS[i % 4], 'trump rotates C D H S');
        if (r.r > 1) assert.notEqual(r.b.reduce((a, b) => a + b), r.r, 'bids never total R after round 1');
        assert.equal(r.w.reduce((a, b) => a + b), r.r, 'R hands are won each round');
      });
      const totals = st.hist.reduce((t, r) => t.map((x, i) => x + r.d[i]), Array(n).fill(0));
      assert.deepEqual(totals, st.scores);
    }
  }
});

test('the dealer bids last and cannot make the total equal R', () => {
  const st = E.newGame(ids(3), ids(3), 10, () => 0); // dealer is p0
  E.nextRound(Object.assign(st, { phase: 'done' })); // round 2, dealer p1
  assert.equal(st.dealer, 1);
  assert.equal(st.turn, 2);
  assert.ok(E.bid(st, 2, 1));
  assert.ok(!E.bid(st, 1, 0), 'out of turn');
  assert.ok(E.bid(st, 0, 0));
  assert.equal(E.forbiddenBid(st), 1);
  assert.ok(!E.bid(st, 1, 1));
  assert.ok(E.bid(st, 1, 2));
  assert.equal(st.phase, 'play');
  assert.equal(st.turn, 2, 'first bidder leads');
});

test('must follow suit; trump cuts; highest of led suit otherwise', () => {
  const st = { n: 3, round: 2, total: 10, trump: 'H', phase: 'play', turn: 0, trick: [],
    hands: [['10S', '3D'], ['14S', '2H'], ['2H', '13C']], won: [0, 0, 0], bids: [1, 1, 1],
    scores: [0, 0, 0], hist: [] };
  assert.ok(E.play(st, 0, '10S'));
  assert.deepEqual(E.legalCards(st, 1), ['14S']);
  assert.ok(!E.play(st, 1, '2H'), 'must follow spades');
  assert.ok(E.play(st, 1, '14S'));
  assert.deepEqual(E.legalCards(st, 2), ['2H', '13C'], 'no spades: anything goes');
  assert.ok(E.play(st, 2, '2H'));
  assert.equal(st.last.w, 2, 'the two of trumps cuts the ace');
  assert.equal(st.turn, 2, 'winner leads next');
  assert.equal(E.trickWinner([{ p: 0, c: '5D' }, { p: 1, c: '14C' }, { p: 2, c: '9D' }], 'S'), 2);
});

test('scoring', () => {
  assert.equal(E.roundPoints(0, 0), 5);
  assert.equal(E.roundPoints(3, 3), 30);
  assert.equal(E.roundPoints(3, 1), -20);
  assert.equal(E.roundPoints(0, 2), -20);
});

test('round 1 is blind and reveals itself once bidding ends', () => {
  const st = E.newGame(ids(4), ids(4));
  assert.ok(E.isBlind(st));
  assert.equal(st.hands[0].length, 1);
  const cards = st.hands.map((h) => h[0]);
  // Bids may add up to 1 in the blind round: three 0s then a 1 from the dealer.
  for (let k = 0; k < 4; k++) {
    assert.equal(E.forbiddenBid(st), -1);
    assert.ok(E.bid(st, st.turn, k === 3 ? 1 : 0));
  }
  assert.ok(st.phase === 'done');
  assert.equal(st.last.cards.length, 4);
  assert.equal(st.last.cards[0].p, st.first, 'first bidder’s card is led');
  assert.deepEqual(st.last.cards.map((t) => t.c).sort(), cards.slice().sort());
  assert.equal(st.hist[0].w.reduce((a, b) => a + b), 1);
});

test('you can change your bid until the next player bids; the dealer never can', () => {
  const st = E.newGame(ids(3), ids(3), 10, () => 0);
  E.nextRound(Object.assign(st, { phase: 'done' })); // round 2: dealer p1, bidding order p2, p0, p1
  assert.ok(E.bid(st, 2, 1));
  assert.ok(E.canChangeBid(st, 2));
  assert.ok(!E.changeBid(st, 2, 1), 'same bid is not a change');
  assert.ok(!E.changeBid(st, 2, 3), 'out of range');
  assert.ok(E.changeBid(st, 2, 2));
  assert.equal(st.bids[2], 2);
  assert.equal(st.turn, 0, 'changing a bid does not move the turn');
  assert.ok(!E.changeBid(st, 0, 1), 'p0 has not bid yet');
  assert.ok(E.bid(st, 0, 0));
  assert.ok(!E.canChangeBid(st, 2), 'too late once the next player has bid');
  assert.ok(E.canChangeBid(st, 0));
  assert.ok(E.bid(st, 1, 1), 'dealer bids (2 + 0 + 1 = 3, not 2)');
  assert.equal(st.phase, 'play');
  assert.ok(!E.canChangeBid(st, 1), 'the dealer, last to bid, cannot change');
});

test('undo needs everyone to agree, pauses play, and is gone once the next card is played', () => {
  const st = { n: 3, round: 3, total: 10, trump: 'H', phase: 'play', turn: 0, trick: [], dealer: 2, first: 0, undo: null, undoNo: null,
    hands: [['10S', '3D', '4C'], ['14S', '2H', '5C'], ['2S', '13C', '6D']], won: [0, 0, 0], bids: [1, 1, 0], scores: [0, 0, 0], hist: [] };
  assert.ok(!E.requestUndo(st, 0), 'nothing to undo yet');
  assert.ok(E.play(st, 0, '10S'));
  assert.ok(!E.requestUndo(st, 1), 'only the player who just played');
  assert.ok(E.requestUndo(st, 0));
  assert.ok(!E.play(st, 1, '14S'), 'play is paused while the group decides');
  assert.ok(!E.voteUndo(st, 0, true), 'the asker does not vote');
  assert.ok(E.voteUndo(st, 1, true));
  assert.ok(st.undo, 'still waiting for p2');
  assert.ok(E.voteUndo(st, 2, true));
  assert.equal(st.undo, null);
  assert.deepEqual(st.trick, []);
  assert.ok(st.hands[0].includes('10S'));
  assert.equal(st.turn, 0, 'back to the player who took the card back');
  // one "no" cancels
  assert.ok(E.play(st, 0, '3D'));
  assert.ok(E.requestUndo(st, 0));
  assert.ok(E.voteUndo(st, 2, false));
  assert.equal(st.undo, null);
  assert.deepEqual(st.undoNo, { p: 0, by: 2 });
  assert.equal(st.trick.length, 1, 'card stays on the table');
  // asker can cancel
  assert.ok(E.requestUndo(st, 0));
  assert.ok(E.cancelUndo(st, 0));
  // too late once the next card is played
  assert.ok(E.play(st, 1, '5C'));
  assert.ok(!E.requestUndo(st, 0));
  assert.ok(E.canRequestUndo(st, 1));
  // the player who completes the hand cannot undo
  assert.ok(E.play(st, 2, '6D'));
  assert.equal(st.trick.length, 0);
  assert.ok(!E.requestUndo(st, 2));
});

test('play again shuffles seats into a new arrangement (3+ players)', () => {
  for (let n = 3; n <= 8; n++) {
    for (let rep = 0; rep < 50; rep++) {
      const st = E.newGame(ids(n), ids(n).map((x) => x.toUpperCase()));
      st.phase = 'over';
      const before = st.players.slice();
      assert.ok(E.playAgain(st));
      assert.deepEqual(st.players.slice().sort(), before.slice().sort(), 'same people');
      st.players.forEach((p, i) => assert.equal(st.names[i], p.toUpperCase(), 'names move with their players'));
      const k = before.indexOf(st.players[0]);
      const rotated = st.players.every((p, i) => p === before[(k + i) % n]);
      assert.ok(!rotated, 'not the same circle');
      const mirrored = st.players.every((p, i) => p === before[(k - i + n) % n]);
      if (n >= 4) assert.ok(!mirrored, 'not the same circle reversed');
      assert.equal(st.round, 1);
      assert.deepEqual(st.scores, Array(n).fill(0));
    }
  }
  const two = E.newGame(ids(2), ids(2)); two.phase = 'over';
  assert.ok(E.playAgain(two));
  const keep = E.newGame(ids(4), ids(4)); keep.phase = 'over';
  assert.ok(E.playAgain(keep, undefined, { shuffle: false }));
  assert.deepEqual(keep.players, ids(4));
});

test('two decks: 104 distinct cards, 10 rounds for 2-8 players', () => {
  const d = E.freshDeck(2);
  assert.equal(d.length, 104);
  assert.equal(new Set(d).size, 104, 'the two copies of each card are distinct');
  assert.equal(E.rank('14S*'), 14); assert.equal(E.suit('14S*'), 'S'); assert.equal(E.rankLabel('12H*'), 'Q');
  assert.deepEqual([2, 3, 4, 5, 6, 7, 8].map((n) => E.maxRounds(n, 2)), [10, 10, 10, 10, 10, 10, 10]);
  const st = E.newGame(ids(8), ids(8), undefined, undefined, 2);
  assert.equal(st.decks, 2);
  assert.equal(st.total, 10);
});

test('two decks: the later of two identical highest cards wins', () => {
  // led suit tie: A♠ then A♠* -> the second one wins
  assert.equal(E.trickWinner([{ p: 0, c: '14S' }, { p: 1, c: '14S*' }, { p: 2, c: '13S' }], 'H'), 1);
  assert.equal(E.trickWinner([{ p: 0, c: '14S*' }, { p: 1, c: '9S' }, { p: 2, c: '14S' }], 'H'), 2);
  // trump tie: the later trump wins
  assert.equal(E.trickWinner([{ p: 0, c: '14S' }, { p: 1, c: '2H' }, { p: 2, c: '2H*' }], 'H'), 2);
  // a tie below the highest card doesn't matter
  assert.equal(E.trickWinner([{ p: 0, c: '10S' }, { p: 1, c: '10S*' }, { p: 2, c: '12S' }], 'H'), 2);
  // playing one copy leaves the other in your hand
  const st = { n: 2, round: 2, total: 10, trump: 'H', phase: 'play', turn: 0, trick: [], dealer: 1, first: 0, undo: null, undoNo: null,
    hands: [['14S', '14S*'], ['3S', '4S']], won: [0, 0], bids: [1, 1], scores: [0, 0], hist: [] };
  assert.ok(E.play(st, 0, '14S*'));
  assert.deepEqual(st.hands[0], ['14S']);
});

test('two-deck random games keep every rule, for 2 to 8 players', () => {
  for (let n = 2; n <= 8; n++) {
    for (let rep = 0; rep < 10; rep++) {
      let st = E.newGame(ids(n), ids(n), undefined, undefined, 2);
      for (let g = 0; st.phase !== 'over' && g < 100000; g++) {
        if (st.phase === 'bid') { const f = E.forbiddenBid(st); let b = Math.floor(Math.random() * (st.round + 1)); if (b === f) b = (b + 1) % (st.round + 1); assert.ok(E.bid(st, st.turn, b)); }
        else if (st.phase === 'play') { const l = E.legalCards(st, st.turn); assert.ok(E.play(st, st.turn, l[Math.floor(Math.random() * l.length)])); }
        else assert.ok(E.nextRound(st));
        st = JSON.parse(JSON.stringify(st));
      }
      assert.equal(st.hist.length, 10);
      st.hist.forEach((r) => assert.equal(r.w.reduce((a, b) => a + b), r.r));
      st.phase = 'over'; assert.ok(E.playAgain(st)); assert.equal(st.decks, 2, 'Play again keeps two decks');
    }
  }
});

test('two decks seat up to 12 players; one deck up to 8', () => {
  assert.equal(E.maxPlayers(1), 8); assert.equal(E.maxPlayers(2), 12);
  assert.deepEqual([9, 10, 11, 12].map((n) => E.maxRounds(n, 2)), [10, 10, 9, 8]);
  assert.throws(() => E.newGame(ids(9), ids(9)), /2 to 8/);
  for (const n of [9, 10, 11, 12]) {
    let st = E.newGame(ids(n), ids(n), undefined, undefined, 2);
    assert.equal(st.total, E.maxRounds(n, 2));
    for (let g = 0; st.phase !== 'over' && g < 100000; g++) {
      if (st.phase === 'bid') { const f = E.forbiddenBid(st); let b = Math.floor(Math.random() * (st.round + 1)); if (b === f) b = (b + 1) % (st.round + 1); assert.ok(E.bid(st, st.turn, b)); }
      else if (st.phase === 'play') { const l = E.legalCards(st, st.turn); assert.ok(E.play(st, st.turn, l[Math.floor(Math.random() * l.length)])); }
      else assert.ok(E.nextRound(st));
    }
    const last = st.hist[st.hist.length - 1];
    assert.equal(last.w.reduce((a, b) => a + b), last.r);
    assert.ok(st.total * n <= 104, 'never deals more than 104 cards');
  }
});

test('each game gets a fresh anonymous id, and an anonymous summary', () => {
  const st = E.newGame(ids(3), ids(3), 2);
  assert.match(st.gameId, /^[a-z0-9]{16}$/);
  st.phase = 'over'; const id = st.gameId; E.playAgain(st); assert.notEqual(st.gameId, id, 'Play again is a new game');
  const done = { n: 3, decks: 1, scores: [20, -10, 5], hist: [{ b: [1, 0, 1], w: [1, 1, 0] }, { b: [0, 1, 0], w: [0, 1, 1] }] };
  assert.deepEqual(E.gameSummary(done), { n: 3, decks: 1, two: 0, rounds: 2, bids: 6, hits: 3, win: 20 });
  assert.ok(!('names' in E.gameSummary(done)) && !('players' in E.gameSummary(done)));
});

test('player results and name matching for stats', () => {
  const st = { n: 3, scores: [20, 20, -10], hist: [{ b: [1, 0, 1], w: [1, 0, 0] }, { b: [1, 1, 0], w: [1, 0, 1] }] };
  assert.deepEqual(E.playerSummary(st, 0), { n: 3, rounds: 2, hits: 2, won: 1, score: 20 });
  assert.deepEqual(E.playerSummary(st, 1), { n: 3, rounds: 2, hits: 1, won: 1, score: 20 }, 'a tie for first is a win for both');
  assert.equal(E.playerSummary(st, 2).won, 0);
  assert.equal(E.nameKey(' Kai  Pulla '), E.nameKey('kai pulla'));
  assert.notEqual(E.nameKey('Ben'), E.nameKey('Benn'));
  for (const n of ['a/b', '..', '🔥', '\ud83d', 'கை']) assert.match(E.nameKey(n), /^n[0-9a-z]{1,13}$/);
  const seats = E.seatResults({ ...st, gameId: 'g1', players: ['a', 'b', 'c'], names: ['Ben', 'ben', 'KP'] });
  assert.equal(new Set(seats.map((s) => s.id)).size, 3, 'two Bens in one game both count');
  assert.equal(seats[0].key, seats[1].key);
});

test('games from before game ids get the same id in every browser', () => {
  const g = { hist: [{ r: 1, t: 'C', b: [1, 0], w: [0, 1], d: [-10, -10] }] };
  const same = { hist: [{ d: [-10, -10], w: [0, 1], b: [1, 0], t: 'C', r: 1 }] };
  assert.equal(E.oldGameId('ABCD', g), E.oldGameId('ABCD', same));
  assert.match(E.oldGameId('ABCD', g), /^old-ABCD-[0-9a-z]+$/);
  assert.notEqual(E.oldGameId('ABCD', g), E.oldGameId('ABCE', g));
  assert.notEqual(E.oldGameId('ABCD', g), E.oldGameId('ABCD', { hist: [{ r: 1, t: 'C', b: [1, 0], w: [1, 0] }] }));
});

test('avatars: every option draws, and bad codes from other players are refused', () => {
  assert.ok(A.PRESETS.every(A.isAvatar));
  A.PARTS.forEach((p, i) => {
    let c = '0.0.0.0.0.0.0';
    for (let k = 0; k < p.n; k++) { assert.match(A.avatarSvg(c), /^<svg[\s\S]*<\/svg>$/); assert.ok(!/undefined|NaN/.test(A.avatarSvg(c)), c); c = A.step(c, i, 1); }
    assert.equal(c, '0.0.0.0.0.0.0', 'stepping goes round');
    assert.equal(A.step(A.step(c, i, -1), i, 1), c);
  });
  for (const bad of [undefined, null, 5, '', '1.2.3', '99.0.0.0.0.0.0', '0.0.0.0.0.0.<img>', '-1.0.0.0.0.0.0', {}]) assert.ok(!A.isAvatar(bad));
  assert.equal(A.fallback('abc'), A.fallback('abc'));
});

test('keep score: a whole game by hand, with a correction', () => {
  const g = S.startGame({ n: 3, names: ['Asha', ' ', 'Cy  D'], decks: 1, rounds: 3, dealer: 2 });
  assert.deepEqual(g.names, ['Asha', 'Player 2', 'Cy D']);
  assert.deepEqual(S.orderOf(g, 1), [0, 1, 2]); // left of the dealer first, dealer last
  assert.equal(S.next(g), false, 'needs every bid');
  for (const b of [1, 0, 0]) assert.ok(S.enter(g, b)); // blind round: bids may total 1
  assert.ok(S.next(g));
  S.enter(g, 1); // one hand, so the others are filled in with 0
  assert.deepEqual(S.wonOf(g.now), [1, 0, 0]);
  assert.ok(S.next(g));
  assert.deepEqual(S.scoresOf(g), [10, 5, 5]);
  // Round 2: Asha deals and may not make the bids add up to 2.
  assert.deepEqual(S.orderOf(g, 2), [1, 2, 0]);
  S.enter(g, 1); S.enter(g, 0);
  assert.equal(S.barredBid(g, 0), 1);
  assert.equal(S.enter(g, 1), false);
  assert.ok(S.enter(g, 2));
  g.now.at = 1; S.enter(g, 0); // changing someone else's bid can break the rule too
  assert.equal(S.problem(g), 'equal');
  assert.equal(S.next(g), false);
  g.now.at = 1; S.enter(g, 1); assert.ok(S.next(g));
  S.enter(g, 2); g.now.at = 2; S.enter(g, 2); // 4 hands in a 2-hand round
  assert.equal(S.problem(g), 'total');
  g.now.at = 1; S.enter(g, 0); g.now.at = 2; S.enter(g, 1);
  assert.deepEqual(S.wonOf(g.now), [1, 0, 1]); // last one worked out
  assert.ok(S.next(g));
  assert.deepEqual(S.scoresOf(g), [0, -5, -5]);
  // Correct round 1 while round 3 is under way.
  S.enter(g, 3); S.fixRound(g, 1); assert.ok(S.next(g));
  g.fix.w = [0, 1, 0]; assert.ok(S.next(g));
  assert.deepEqual(S.scoresOf(g), [-20, -20, -5]);
  assert.equal(g.now.b.filter((x) => x === 3).length, 1, 'round 3 untouched');
  S.enter(g, 1); S.enter(g, 1); assert.ok(S.next(g)); S.enter(g, 3); assert.ok(S.next(g));
  assert.ok(g.over); assert.equal(g.hist.length, 3);
  assert.deepEqual(S.load(JSON.stringify({ setup: S.newSetup(), game: g })).game, g);
  for (const bad of [null, '', '{', '{"game":{"n":3}}', '[]']) assert.equal(S.load(bad, 'A').game, null);
});

test('keep score: player and round limits', () => {
  assert.equal(S.decksFor({ n: 9, decks: 1 }), 2);
  assert.equal(S.roundsFor({ n: 12, decks: 2, rounds: 0 }), 8);
  assert.equal(S.roundsFor({ n: 8, decks: 1, rounds: 9 }), 6);
});

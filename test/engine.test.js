import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';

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
  assert.deepEqual([2, 3, 4, 5, 6, 7, 8].map(E.maxRounds), [10, 10, 10, 10, 8, 7, 6]);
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

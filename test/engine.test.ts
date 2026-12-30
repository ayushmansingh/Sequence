import test from 'node:test';
import assert from 'node:assert/strict';
import { boardOf, doubleDeck, isCorner, jackKind, spacesFor as spaces, type Card } from '../src/engine/board.ts';
import {
  applyMove, createGame, HAND_SIZE, isDead, mustPass, RuleError, targets, teamOptions, viewFor,
  type GameState, type Move,
} from '../src/engine/game.ts';

const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const rng = seeded(1);
const spacesFor = (card: Card) => spaces(card, 'official');
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const code = (c: string) => (e: unknown) => e instanceof RuleError && e.code === c;

/** A game where p0 holds exactly `hand` and the chips are set up by team. */
const setup = (hand: Card[], chips: Record<number, number[]> = {}, players = 2, teams = 2): GameState => {
  const g = createGame(ids(players), teams, rng);
  g.players[0].hand = hand.slice();
  for (const [team, cells] of Object.entries(chips)) for (const c of cells) g.chips[c] = Number(team);
  return g;
};
const play = (g: GameState, move: Move) => applyMove(g, 'p0', move, rng);
const wild = (cell: number): Move => ({ type: 'place', card: 'JD', cell });

test('both layouts have four free corners and every non-jack face twice', () => {
  for (const layout of ['official', 'original'] as const) {
    assert.deepEqual(boardOf(layout).flatMap((face, i) => (face ? [] : [i])), [0, 9, 90, 99]);
    for (let i = 0; i < 100; i++) assert.equal(isCorner(i), boardOf(layout)[i] === null);
    for (const card of new Set(doubleDeck())) {
      assert.equal(spaces(card, layout).length, jackKind(card) ? 0 : 2, card);
    }
  }
});

test('the official layout matches the printed board, read from its long side', () => {
  // Read off a photo of the real board, which is this layout given a quarter turn.
  const photo = `- AC KC QC 10C 9C 8C 7C 6C -
    AD 7S 8S 9S 10S QS KS AS 5C 2S
    KD 6S 10C 9C 8C 7C 6C 2D 4C 3S
    QD 5S QC 8H 7H 6H 5C 3D 3C 4S
    10D 4S KC 9H 2H 5H 4C 4D 2C 5S
    9D 3S AC 10H 3H 4H 3C 5D AH 6S
    8D 2S AD QH KH AH 2C 6D KH 7S
    7D 2H KD QD 10D 9D 8D 7D QH 8S
    6D 3H 4H 5H 6H 7H 8H 9H 10H 9S
    - 5D 4D 3D 2D AS KS QS 10S -`.trim().split(/\s+/);
  const turned = photo.map((_, i) => boardOf('official')[(9 - (i % 10)) * 10 + Math.floor(i / 10)] ?? '-');
  assert.deepEqual(turned, photo);
});

test('a game saved before layouts existed finishes on the board it started on', () => {
  const g = setup(['7H']);
  delete g.layout;
  const [cell] = spaces('7H', 'original');
  assert.ok(!spacesFor('7H').includes(cell));
  assert.deepEqual(targets(g, 0, '7H'), spaces('7H', 'original'));
  assert.equal(play(g, { type: 'place', card: '7H', cell }).chips[cell], 0);
  assert.equal(viewFor(g, 'p0').layout, undefined);
});

test('deck has 104 cards with four jacks of each kind', () => {
  const deck = doubleDeck();
  assert.equal(deck.length, 104);
  assert.equal(deck.filter((c) => jackKind(c) === 'wild').length, 4);
  assert.equal(deck.filter((c) => jackKind(c) === 'remove').length, 4);
});

test('tables: hand sizes, team splits, alternating seats and targets to win', () => {
  assert.deepEqual(Object.entries(HAND_SIZE).map(([n]) => [Number(n), teamOptions(Number(n))]), [
    [2, [2]], [3, [3]], [4, [2]], [6, [2, 3]], [8, [2]], [9, [3]], [10, [2]], [12, [2, 3]],
  ]);
  for (const n of [1, 5, 7, 11, 13]) assert.deepEqual(teamOptions(n), []);
  for (const n of [2, 3, 4, 6, 8, 9, 10, 12]) {
    for (const teams of teamOptions(n)) {
      const g = createGame(ids(n), teams, rng);
      assert.ok(g.players.every((p, i) => p.hand.length === HAND_SIZE[n] && p.team === i % teams));
      assert.equal(g.sequencesToWin, teams === 2 ? 2 : 1);
      assert.equal(g.deck.length, 104 - n * HAND_SIZE[n]);
    }
  }
  assert.throws(() => createGame(ids(5), 2, rng), code('bad_table'));
});

test('a normal card goes only on its own open spaces, then a card is drawn', () => {
  const g = setup(['7H', '2S']);
  const [a, b] = spacesFor('7H');
  assert.deepEqual(targets(g, 0, '7H'), [a, b]);
  assert.throws(() => play(g, { type: 'place', card: '7H', cell: spacesFor('2S')[0] }), code('illegal_cell'));
  assert.throws(() => play(g, { type: 'place', card: '9C', cell: a }), code('no_such_card'));
  const next = play(g, { type: 'place', card: '7H', cell: a });
  assert.equal(next.chips[a], 0);
  assert.equal(next.players[0].hand.length, 2);
  assert.equal(next.turn, 1);
  assert.equal(next.version, 1);
  assert.equal(g.chips[a], null, 'the old state is untouched');
  assert.throws(() => play(next, { type: 'place', card: '2S', cell: spacesFor('2S')[0] }), code('not_your_turn'));
});

test('two-eyed jacks place anywhere open except corners', () => {
  const g = setup(['JD'], { 1: [44] });
  assert.equal(targets(g, 0, 'JD').length, 95);
  for (const cell of [0, 44]) assert.throws(() => play(g, wild(cell)), code('illegal_cell'));
});

test('one-eyed jacks remove a rival chip, never your own or one in a finished sequence', () => {
  const g = setup(['JS'], { 0: [22], 1: [44, 60, 61, 62, 63, 64] });
  g.sequences.push({ team: 1, cells: [60, 61, 62, 63, 64] });
  assert.deepEqual(targets(g, 0, 'JS'), [44]);
  const next = play(g, { type: 'remove', card: 'JS', cell: 44 });
  assert.equal(next.chips[44], null);
  assert.equal(next.turn, 1, 'removing uses the whole turn');
  assert.throws(() => play(g, { type: 'place', card: 'JS', cell: 45 }), code('illegal_cell'));
});

test('dead cards: one swap per turn, and the turn continues', () => {
  const g = setup(['7H', '8H', '2S'], { 1: [...spacesFor('7H'), ...spacesFor('8H')] });
  assert.ok(isDead(g, '7H') && !isDead(g, '2S') && !isDead(g, 'JS'));
  assert.throws(() => play(g, { type: 'swapDead', card: '2S' }), code('not_dead'));
  const next = play(g, { type: 'swapDead', card: '7H' });
  assert.equal(next.turn, 0);
  assert.equal(next.players[0].hand.length, 3);
  assert.throws(() => play(next, { type: 'swapDead', card: '8H' }), code('already_swapped'));
});

test('five in a row counts in all directions, and a corner stands in for a chip', () => {
  for (const [cells, last] of [
    [[22, 23, 24, 25], 26], [[22, 32, 42, 52], 62], [[22, 33, 44, 55], 66], [[27, 36, 45, 54], 63],
    [[1, 2, 3], 4], [[11, 22, 33], 44],
  ] as [number[], number][]) {
    assert.equal(play(setup(['JD'], { 0: cells }), wild(last)).sequences.length, 1);
  }
  assert.equal(play(setup(['JD'], { 0: [17, 18, 19, 20] }), wild(21)).sequences.length, 0, 'no wrapping round the edge');
});

test('six to eight in a row is one sequence, nine is two', () => {
  let g = play(setup(['JD'], { 0: [30, 31, 32, 33] }), wild(34));
  for (const [cell, count] of [[35, 1], [36, 1], [37, 1], [38, 2]]) {
    g.turn = 0;
    g.players[0].hand = ['JD'];
    g = play(g, wild(cell));
    assert.equal(g.sequences.length, count);
  }
  assert.deepEqual(g.result, { kind: 'win', team: 0 });
});

test('one chip can finish two crossing sequences and win at once', () => {
  const g = play(setup(['JD'], { 0: [42, 43, 45, 46, 24, 34, 54, 64] }), wild(44));
  assert.equal(g.sequences.length, 2);
  assert.deepEqual(g.result, { kind: 'win', team: 0 });
  assert.throws(() => applyMove(g, 'p1', { type: 'pass' }, rng), code('game_over'));
});

test('three teams need one sequence', () => {
  assert.deepEqual(play(setup(['JD'], { 0: [42, 43, 45, 46] }, 3, 3), wild(44)).result, { kind: 'win', team: 0 });
});

test('an empty draw pile is rebuilt from every discard pile', () => {
  const g = setup(['7H']);
  g.deck = [];
  g.players[1].discards = ['2C', '3C'];
  const next = play(g, { type: 'place', card: '7H', cell: spacesFor('7H')[0] });
  assert.equal(next.players[0].hand.length, 1);
  assert.equal(next.deck.length, 2);
  assert.ok(next.players.every((p) => p.discards.length === 0));
});

test('passing is allowed only when stuck, and a table of passes is a draw', () => {
  assert.throws(() => play(setup(['7H']), { type: 'pass' }), code('can_play'));
  const g = setup(['JS']);
  g.players[1].hand = ['JH'];
  const next = applyMove(play(g, { type: 'pass' }), 'p1', { type: 'pass' }, rng);
  assert.deepEqual(next.result, { kind: 'draw' });
});

test('a view leaks neither other hands nor the draw pile', () => {
  const g = setup(['7H']);
  g.players[1].hand = ['KD', 'KD'];
  const view = viewFor(g, 'p0');
  assert.deepEqual(view.you.hand, ['7H']);
  assert.equal(view.players[1].handCount, 2);
  assert.ok(!('deck' in view) && !JSON.stringify(view).includes('KD'));
  assert.throws(() => viewFor(g, 'stranger'), code('not_seated'));
});

test('400 random games keep all 104 cards and always finish', () => {
  const sizes = [2, 3, 4, 6, 8, 9, 10, 12];
  for (let n = 0; n < 400; n++) {
    const r = seeded(n + 100);
    const pick = <T>(xs: T[]): T => xs[Math.floor(r() * xs.length)];
    const players = sizes[n % sizes.length];
    let g = createGame(ids(players), pick(teamOptions(players)), r);
    let moves = 0;
    while (!g.result) {
      assert.ok(++moves < 5000, 'game did not finish');
      const p = g.players[g.turn];
      const dead = g.swappedThisTurn ? undefined : p.hand.find((c) => isDead(g, c));
      const options = p.hand.flatMap((card) => targets(g, p.team, card).map((cell): Move =>
        ({ type: jackKind(card) === 'remove' ? 'remove' : 'place', card, cell })));
      const move: Move = dead ? { type: 'swapDead', card: dead } : options.length ? pick(options) : { type: 'pass' };
      assert.equal(mustPass(g), move.type === 'pass');
      g = applyMove(g, p.id, move, r);
      const cards = g.deck.length + g.players.reduce((s, q) => s + q.hand.length + q.discards.length, 0);
      assert.equal(cards, 104);
      assert.ok(g.sequences.every((s) => s.cells.every((c) => isCorner(c) || g.chips[c] === s.team)));
    }
  }
});

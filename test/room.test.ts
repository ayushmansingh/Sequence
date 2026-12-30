import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, handle, join, newRoom, roomView, type Env, type Room } from '../worker/room.ts';
import { RuleError, targets } from '../src/engine/game.ts';
import { jackKind } from '../src/engine/board.ts';
import type { ClientMessage } from '../src/net/protocol.ts';

let away = new Set<string>();
const env: Env = { rng: () => 0.42, isAway: (id) => away.has(id), layout: 'official' };
const code = (c: string) => (e: unknown) => e instanceof RuleError && e.code === c;
const table = (n: number): Room => {
  let room = newRoom('ABCDEF');
  for (let i = 0; i < n; i++) room = join(room, `key${i}`, `P${i}`, `p${i}`).room;
  return room;
};
const started = (n = 2) => handle(table(n), 'p0', { t: 'start' }, env);
const anyMove = (room: Room, id = 'm1'): [string, ClientMessage] => {
  const g = room.game!;
  const p = g.players[g.turn];
  for (const card of p.hand) {
    const cell = targets(g, p.team, card)[0];
    if (cell !== undefined) return [p.id, { t: 'move', id, version: g.version, move: { type: jackKind(card) === 'remove' ? 'remove' : 'place', card, cell } }];
  }
  throw new Error('no move');
};

test('the same browser gets its seat back, even mid-game; strangers do not', () => {
  const room = started();
  assert.equal(join(room, 'key1', 'x', 'new').id, 'p1');
  assert.throws(() => join(room, 'other', 'x', 'new'), code('in_progress'));
  assert.throws(() => join(table(12), 'other', 'x', 'new'), code('full'));
});

test('a resent move is played once and a late one is refused', () => {
  const room = started();
  const [who, msg] = anyMove(room);
  const once = handle(room, who, msg, env);
  assert.equal(once.game!.version, 1);
  assert.equal(handle(once, who, msg, env), once);
  assert.throws(() => handle(once, who, { ...msg, id: 'm2' } as ClientMessage, env), code('stale'));
});

test('malformed moves are refused', () => {
  const room = started();
  const who = room.game!.players[room.game!.turn].id;
  for (const move of [null, {}, { type: 'place', card: '7H', cell: '3' }, { type: 'place', card: '__proto__', cell: 1 }]) {
    assert.throws(() => handle(room, who, { t: 'move', id: 'x', version: 0, move } as never, env), RuleError);
  }
});

test('lobby: valid table sizes, team choice, seat swaps, host rights', () => {
  assert.throws(() => handle(table(5), 'p0', { t: 'start' }, env), code('bad_table'));
  assert.equal(table(3).teams, 3);
  assert.equal(handle(table(6), 'p1', { t: 'teams', teams: 3 }, env).teams, 3);
  assert.throws(() => handle(table(4), 'p0', { t: 'teams', teams: 3 }, env), code('bad_table'));
  assert.deepEqual(handle(table(4), 'p1', { t: 'swapSeats', a: 'p0', b: 'p1' }, env).seats.map((s) => s.id), ['p1', 'p0', 'p2', 'p3']);
  assert.throws(() => handle(table(3), 'p1', { t: 'removeSeat', seat: 'p2' }, env), code('host_only'));
  assert.equal(handle(table(3), 'p0', { t: 'leave' }, env).host, 'p1');
  assert.throws(() => handle(started(), 'p0', { t: 'leave' }, env), code('in_progress'));
});

test('only an absent player can be skipped', () => {
  const room = started();
  const [now, other] = room.game!.turn === 0 ? ['p0', 'p1'] : ['p1', 'p0'];
  assert.throws(() => handle(room, other, { t: 'skip' }, env), code('still_here'));
  away = new Set([now]);
  assert.notEqual(handle(room, other, { t: 'skip' }, env).game!.turn, room.game!.turn);
  away = new Set();
});

test('views hide keys and other hands', () => {
  const room = started();
  const text = JSON.stringify(roomView(room, 'p0', () => true));
  assert.ok(!text.includes('key1') && !text.includes('"deck"'));
  assert.equal(text.split('"hand"').length, 2);
  assert.equal(cleanName('  a\u0000\n b  '), 'a b');
  assert.equal(cleanName(''), 'Guest');
});

import { LINES, SIZE, doubleDeck, isCorner, jackKind, spacesFor, type Card, type Layout } from './board.ts';

/** Cards dealt to each player. These are also the only legal player counts. */
export const HAND_SIZE: Readonly<Record<number, number>> = {
  2: 7, 3: 6, 4: 6, 6: 5, 8: 4, 9: 4, 10: 3, 12: 3,
};

/** Team counts a table of this size can split into evenly (never more than 3 teams). */
export const teamOptions = (players: number): number[] =>
  HAND_SIZE[players] === undefined
    ? []
    : [2, 3].filter((t) => players % t === 0);

export interface Player { id: string; team: number; hand: Card[]; discards: Card[] }
export interface Sequence { team: number; cells: readonly number[] }
export type Result = { kind: 'win'; team: number } | { kind: 'draw' };

export type Move =
  | { type: 'place'; card: Card; cell: number }
  | { type: 'remove'; card: Card; cell: number }
  | { type: 'swapDead'; card: Card }
  | { type: 'pass' };

export interface GameState {
  /** Goes up by one per accepted move. Clients use it to spot missed updates. */
  version: number;
  layout?: Layout;
  teams: number;
  sequencesToWin: number;
  players: Player[];
  turn: number;
  swappedThisTurn: boolean;
  chips: (number | null)[];
  sequences: Sequence[];
  deck: Card[];
  passesInARow: number;
  lastMove: { player: string; move: Move } | null;
  result: Result | null;
}

/** Returns a number in [0, 1). The server must pass a cryptographic source. */
export type Rng = () => number;

export class RuleError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const shuffle = <T>(items: T[], rng: Rng): T[] => {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** `ids` is the seating order; teams alternate around the table. */
export function createGame(ids: string[], teams: number, rng: Rng, firstSeat = 0, layout: Layout = 'official'): GameState {
  if (!teamOptions(ids.length).includes(teams)) {
    throw new RuleError('bad_table', `${ids.length} players cannot form ${teams} teams`);
  }
  if (new Set(ids).size !== ids.length) throw new RuleError('bad_table', 'Player ids must be unique');
  if (!Number.isInteger(firstSeat) || firstSeat < 0 || firstSeat >= ids.length) {
    throw new RuleError('bad_table', 'No such first seat');
  }
  const deck = shuffle(doubleDeck(), rng);
  const size = HAND_SIZE[ids.length];
  return {
    version: 0,
    layout,
    teams,
    sequencesToWin: teams === 2 ? 2 : 1,
    players: ids.map((id, seat) => ({ id, team: seat % teams, hand: deck.splice(0, size), discards: [] })),
    turn: firstSeat,
    swappedThisTurn: false,
    chips: Array(SIZE * SIZE).fill(null),
    sequences: [],
    deck,
    passesInARow: 0,
    lastMove: null,
    result: null,
  };
}

type Table = Pick<GameState, 'chips' | 'sequences' | 'layout'>;

export const isDead = (table: Table, card: Card): boolean =>
  jackKind(card) === null && spacesFor(card, table.layout).every((cell) => table.chips[cell] !== null);

const isLocked = (table: Table, cell: number): boolean =>
  table.sequences.some((s) => s.cells.includes(cell));

/** Cells where `card` can be used by `team` right now. */
export function targets(table: Table, team: number, card: Card): number[] {
  const kind = jackKind(card);
  if (kind === 'remove') {
    return table.chips.flatMap((owner, cell) =>
      owner !== null && owner !== team && !isLocked(table, cell) ? [cell] : []);
  }
  const cells = kind === 'wild' ? table.chips.map((_, cell) => cell) : spacesFor(card, table.layout);
  return cells.filter((cell) => !isCorner(cell) && table.chips[cell] === null);
}

/**
 * New sequences made by a chip at `cell`. Two sequences of one team may share
 * at most one space, so nine in a row is two and six in a row is still one.
 */
function newSequences(state: GameState, team: number, cell: number): Sequence[] {
  const owned = state.sequences.filter((s) => s.team === team).map((s) => s.cells);
  const compatible = (a: readonly number[], b: readonly number[]) =>
    a.filter((c) => b.includes(c)).length <= 1;
  const candidates = LINES.filter((line) =>
    line.includes(cell)
    && line.every((c) => isCorner(c) || state.chips[c] === team)
    && owned.every((o) => compatible(line, o)));

  const best = (from: number, chosen: (readonly number[])[]): (readonly number[])[] => {
    let top = chosen;
    for (let i = from; i < candidates.length; i++) {
      if (!chosen.every((c) => compatible(c, candidates[i]))) continue;
      const found = best(i + 1, [...chosen, candidates[i]]);
      if (found.length > top.length) top = found;
    }
    return top;
  };
  return best(0, []).map((cells) => ({ team, cells }));
}

const drawInto = (state: GameState, player: Player, rng: Rng): void => {
  if (state.deck.length === 0) {
    state.deck = shuffle(state.players.flatMap((p) => p.discards), rng);
    for (const p of state.players) p.discards = [];
  }
  const card = state.deck.pop();
  if (card) player.hand.push(card);
};

const canSwap = (state: GameState, player: Player): boolean =>
  !state.swappedThisTurn && player.hand.some((c) => isDead(state, c));

export const mustPass = (state: GameState): boolean => {
  const player = state.players[state.turn];
  return !canSwap(state, player)
    && player.hand.every((c) => targets(state, player.team, c).length === 0);
};

/** Validates and applies one move. The input state is never changed. */
export function applyMove(current: GameState, playerId: string, move: Move, rng: Rng): GameState {
  if (current.result) throw new RuleError('game_over', 'The game has ended');
  if (current.players[current.turn].id !== playerId) throw new RuleError('not_your_turn', 'It is not your turn');

  const state = structuredClone(current);
  const player = state.players[state.turn];
  const spend = (card: Card) => {
    player.hand.splice(player.hand.indexOf(card), 1);
    player.discards.push(card);
  };
  const endTurn = () => {
    state.turn = (state.turn + 1) % state.players.length;
    state.swappedThisTurn = false;
  };

  if (move.type === 'pass') {
    if (!mustPass(state)) throw new RuleError('can_play', 'You still have a legal move');
    state.passesInARow++;
    if (state.passesInARow >= state.players.length) state.result = { kind: 'draw' };
    else endTurn();
  } else {
    if (!player.hand.includes(move.card)) throw new RuleError('no_such_card', 'That card is not in your hand');
    if (move.type === 'swapDead') {
      if (state.swappedThisTurn) throw new RuleError('already_swapped', 'Only one dead card can be swapped per turn');
      if (!isDead(state, move.card)) throw new RuleError('not_dead', 'That card still has an open space');
      spend(move.card);
      drawInto(state, player, rng);
      state.swappedThisTurn = true;
    } else if (move.type === 'place' || move.type === 'remove') {
      const wanted = jackKind(move.card) === 'remove' ? 'remove' : 'place';
      if (move.type !== wanted || !targets(state, player.team, move.card).includes(move.cell)) {
        throw new RuleError('illegal_cell', 'That card cannot be used there');
      }
      spend(move.card);
      state.passesInARow = 0;
      if (move.type === 'remove') {
        state.chips[move.cell] = null;
      } else {
        state.chips[move.cell] = player.team;
        state.sequences.push(...newSequences(state, player.team, move.cell));
      }
      if (state.sequences.filter((s) => s.team === player.team).length >= state.sequencesToWin) {
        state.result = { kind: 'win', team: player.team };
      } else {
        drawInto(state, player, rng);
        endTurn();
      }
    } else {
      throw new RuleError('bad_move', 'Unknown move');
    }
  }
  state.version++;
  state.lastMove = { player: playerId, move };
  return state;
}

/** Moves on without a play, for when the current player has dropped out. */
export function skipTurn(current: GameState): GameState {
  if (current.result) throw new RuleError('game_over', 'The game has ended');
  const state = structuredClone(current);
  state.turn = (state.turn + 1) % state.players.length;
  state.swappedThisTurn = false;
  state.lastMove = null;
  state.version++;
  return state;
}

/** What one player may see. Other hands and the draw pile are counts only. */
export function viewFor(state: GameState, playerId: string) {
  const me = state.players.find((p) => p.id === playerId);
  if (!me) throw new RuleError('not_seated', 'You are not at this table');
  const { deck, players, ...open } = state;
  return structuredClone({
    ...open,
    deckCount: deck.length,
    players: players.map(({ id, team, hand, discards }) => ({
      id, team, handCount: hand.length, topDiscard: discards.at(-1) ?? null,
    })),
    you: { id: me.id, team: me.team, hand: me.hand },
    mustPass: !state.result && state.players[state.turn].id === playerId && mustPass(state),
  });
}
export type PlayerView = ReturnType<typeof viewFor>;

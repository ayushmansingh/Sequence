import {
  applyMove, createGame, RuleError, skipTurn, teamOptions, viewFor, type GameState, type Move, type Rng,
} from '../src/engine/game.ts';
import type { Layout } from '../src/engine/board.ts';
import { MAX_NAME, MAX_SEATS, type ClientMessage, type RoomView } from '../src/net/protocol.ts';

/** `key` is a hash of the secret in that player's browser, never sent to anyone. */
export interface Seat { id: string; key: string; name: string }

export interface Room {
  code: string;
  host: string;
  seats: Seat[];
  teams: number;
  game: GameState | null;
  gamesPlayed: number;
  acks: Record<string, string>;
}

/** `layout` is the board that every connected page is able to draw. */
export interface Env { rng: Rng; isAway: (id: string) => boolean; layout: Layout }

export const newRoom = (code: string): Room =>
  ({ code, host: '', seats: [], teams: 2, game: null, gamesPlayed: 0, acks: {} });

export const cleanName = (raw: unknown): string =>
  String(raw ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, MAX_NAME) || 'Guest';

const fitTeams = (room: Room): void => {
  const options = teamOptions(room.seats.length);
  if (options.length && !options.includes(room.teams)) room.teams = options[0];
};

/** Seats a new player, or finds the seat this browser already has. */
export function join(room: Room, key: string, name: string, newId: string): { room: Room; id: string } {
  const existing = room.seats.find((s) => s.key === key);
  if (existing) return { room, id: existing.id };
  if (room.game) throw new RuleError('in_progress', 'This game has already started');
  if (room.seats.length >= MAX_SEATS) throw new RuleError('full', 'This table is full');
  const next = structuredClone(room);
  next.seats.push({ id: newId, key, name: cleanName(name) });
  next.host ||= newId;
  fitTeams(next);
  return { room: next, id: newId };
}

const cell = (n: unknown): number => {
  if (!Number.isInteger(n)) throw new RuleError('bad_move', 'Unknown move');
  return n as number;
};

/** Rebuilds the move from known fields only, so nothing extra is stored or shared. */
const cleanMove = (raw: Move): Move => {
  switch (raw?.type) {
    case 'place':
    case 'remove': return { type: raw.type, card: raw.card, cell: cell(raw.cell) };
    case 'swapDead': return { type: 'swapDead', card: raw.card };
    case 'pass': return { type: 'pass' };
    default: throw new RuleError('bad_move', 'Unknown move');
  }
};

export function handle(current: Room, actor: string, msg: ClientMessage, env: Env): Room {
  const room = structuredClone(current);
  const seatIndex = (id: string) => {
    const i = room.seats.findIndex((s) => s.id === id);
    if (i < 0) throw new RuleError('no_seat', 'That player is not at the table');
    return i;
  };
  const inLobby = () => {
    if (room.game) throw new RuleError('in_progress', 'This game has already started');
  };
  const dropSeat = (id: string) => {
    room.seats.splice(seatIndex(id), 1);
    delete room.acks[id];
    if (room.host === id) room.host = room.seats[0]?.id ?? '';
    fitTeams(room);
  };
  const isHost = () => {
    if (room.host !== actor) throw new RuleError('host_only', 'Only the host can do that');
  };
  seatIndex(actor);

  switch (msg.t) {
    case 'move': {
      if (!room.game) throw new RuleError('no_game', 'No game is running');
      if (typeof msg.id !== 'string' || msg.id.length > 64) throw new RuleError('bad_move', 'Unknown move');
      if (room.acks[actor] === msg.id) return current;
      if (msg.version !== room.game.version) throw new RuleError('stale', 'The board changed, please choose again');
      room.game = applyMove(room.game, actor, cleanMove(msg.move), env.rng);
      room.acks[actor] = msg.id;
      return room;
    }
    case 'start': {
      if (room.game && !room.game.result) inLobby();
      const ids = room.seats.map((s) => s.id);
      if (!teamOptions(ids.length).length) throw new RuleError('bad_table', 'You need 2, 3, 4, 6, 8, 9, 10 or 12 players');
      const first = room.gamesPlayed === 0 ? Math.floor(env.rng() * ids.length) : room.gamesPlayed % ids.length;
      room.game = createGame(ids, room.teams, env.rng, first, env.layout);
      room.gamesPlayed++;
      room.acks = {};
      return room;
    }
    case 'teams':
      inLobby();
      if (!teamOptions(room.seats.length).includes(msg.teams)) throw new RuleError('bad_table', 'That split does not work');
      room.teams = msg.teams;
      return room;
    case 'swapSeats': {
      inLobby();
      const [a, b] = [seatIndex(msg.a), seatIndex(msg.b)];
      [room.seats[a], room.seats[b]] = [room.seats[b], room.seats[a]];
      return room;
    }
    case 'removeSeat':
      inLobby();
      isHost();
      dropSeat(msg.seat);
      return room;
    case 'leave':
      if (room.game?.result) room.game = null;
      inLobby();
      dropSeat(actor);
      return room;
    case 'skip': {
      if (!room.game) throw new RuleError('no_game', 'No game is running');
      const waitingFor = room.game.players[room.game.turn].id;
      if (waitingFor === actor || !env.isAway(waitingFor)) {
        throw new RuleError('still_here', 'They are still connected');
      }
      room.game = skipTurn(room.game);
      return room;
    }
    case 'toLobby':
      if (room.game && !room.game.result) isHost();
      room.game = null;
      return room;
    default:
      throw new RuleError('bad_message', 'Unknown message');
  }
}

export const roomView = (room: Room, viewer: string, isOnline: (id: string) => boolean): RoomView => ({
  t: 'state',
  code: room.code,
  host: room.host,
  you: viewer,
  teams: room.teams,
  seats: room.seats.map((s, i) => ({ id: s.id, name: s.name, team: i % room.teams, online: isOnline(s.id) })),
  game: room.game && viewFor(room.game, viewer),
  ack: room.acks[viewer] ?? null,
});

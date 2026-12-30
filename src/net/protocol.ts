import type { Move, PlayerView } from '../engine/game.ts';

/** Text frames the platform answers by itself, so an idle room can sleep. */
export const PING = 'ping';
export const PONG = 'pong';
export const PING_EVERY_MS = 15_000;
/** No sign of life for this long counts as away. */
export const AWAY_AFTER_MS = 40_000;
export const MAX_NAME = 16;
export const MAX_SEATS = 12;

/** What this page understands. 2: the table says which board layout it uses. */
export const PROTOCOL = 2;

export type ClientMessage =
  | { t: 'hello'; key: string; name: string; v?: number }
  | { t: 'move'; id: string; version: number; move: Move }
  | { t: 'start' }
  | { t: 'teams'; teams: number }
  | { t: 'swapSeats'; a: string; b: string }
  | { t: 'removeSeat'; seat: string }
  | { t: 'leave' }
  | { t: 'skip' }
  | { t: 'toLobby' };

export interface SeatView { id: string; name: string; team: number; online: boolean }

export interface RoomView {
  t: 'state';
  code: string;
  host: string;
  you: string;
  teams: number;
  seats: SeatView[];
  game: PlayerView | null;
  /** Id of your last accepted move, so a resent one is never played twice. */
  ack: string | null;
}

export type ServerMessage =
  | RoomView
  | { t: 'error'; code: string; message: string; id?: string; fatal?: boolean };

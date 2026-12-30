import type { Move } from '../engine/game.ts';
import { PING, PING_EVERY_MS, PONG, PROTOCOL, type ClientMessage, type RoomView, type ServerMessage } from './protocol.ts';

export interface Snapshot {
  status: 'connecting' | 'online' | 'reconnecting' | 'closed';
  room: RoomView | null;
  pending: { id: string; version: number; move: Move } | null;
  notice: { message: string; at: number } | null;
  /** Set when retrying cannot help, such as a table that no longer exists. */
  ended: { code: string; message: string } | null;
}

const REPLY_WITHIN_MS = 5_000;
const OPEN_WITHIN_MS = 8_000;
const MAX_DELAY_MS = 5_000;

/**
 * Keeps one player attached to one table. Every (re)connection gets the whole
 * table state, so there is nothing to replay. A move made while offline is held
 * and sent again under the same id, which the server plays at most once.
 */
export class RoomConnection {
  private snap: Snapshot = { status: 'connecting', room: null, pending: null, notice: null, ended: null };
  private listeners = new Set<() => void>();
  private ws: WebSocket | null = null;
  private attempt = 0;
  private retryTimer = 0;
  private pingTimer = 0;
  private deadline = 0;
  private url: string;
  private hello: { key: string; name: string };

  constructor(url: string, hello: { key: string; name: string }) {
    this.url = url;
    this.hello = hello;
  }

  open = (): void => {
    document.addEventListener('visibilitychange', this.wake);
    for (const name of ['online', 'pageshow', 'focus']) window.addEventListener(name, this.wake);
    window.addEventListener('offline', this.dropped);
    this.connect();
  };

  close = (): void => {
    document.removeEventListener('visibilitychange', this.wake);
    for (const name of ['online', 'pageshow', 'focus']) window.removeEventListener(name, this.wake);
    window.removeEventListener('offline', this.dropped);
    clearTimeout(this.retryTimer);
    this.detach();
  };

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getSnapshot = (): Snapshot => this.snap;

  play = (move: Move): void => {
    const game = this.snap.room?.game;
    if (!game || this.snap.pending) return;
    const pending = { id: crypto.randomUUID(), version: game.version, move };
    this.set({ pending });
    this.send({ t: 'move', ...pending });
  };

  send = (msg: ClientMessage): boolean => {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    this.probe();
    return true;
  };

  private set(change: Partial<Snapshot>): void {
    this.snap = { ...this.snap, ...change };
    this.listeners.forEach((fn) => fn());
  }

  private connect(): void {
    clearTimeout(this.retryTimer);
    this.detach();
    if (this.snap.ended) return;
    const ws = new WebSocket(this.url);
    this.ws = ws;
    this.expect(OPEN_WITHIN_MS);
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL, ...this.hello } satisfies ClientMessage));
      this.pingTimer = window.setInterval(this.probe, PING_EVERY_MS);
    };
    ws.onmessage = (event) => {
      clearTimeout(this.deadline);
      this.deadline = 0;
      if (event.data !== PONG) this.receive(JSON.parse(event.data));
    };
    ws.onclose = this.dropped;
  }

  private receive(msg: ServerMessage): void {
    if (msg.t === 'error') {
      if (msg.fatal) {
        this.set({ ended: { code: msg.code, message: msg.message }, status: 'closed', pending: null });
        return this.detach();
      }
      this.set({
        notice: { message: msg.message, at: Date.now() },
        pending: msg.id === this.snap.pending?.id ? null : this.snap.pending,
      });
      return;
    }
    const back = this.snap.status !== 'online';
    this.attempt = 0;
    let { pending } = this.snap;
    if (pending && (msg.ack === pending.id || msg.game?.version !== pending.version)) pending = null;
    this.set({ status: 'online', room: msg, pending });
    if (back && pending) this.send({ t: 'move', ...pending });
  }

  /** Asks for a sign of life; silence means the line is dead even if it looks open. */
  private probe = (): void => {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(PING);
    if (!this.deadline) this.expect(REPLY_WITHIN_MS);
  };

  private expect(ms: number): void {
    clearTimeout(this.deadline);
    this.deadline = window.setTimeout(this.dropped, ms);
  }

  /** The phone was unlocked, or the network came back: check now, don't wait. */
  private wake = (): void => {
    if (document.visibilityState === 'hidden' || this.snap.ended) return;
    if (this.ws?.readyState === WebSocket.OPEN) this.probe();
    else if (this.ws?.readyState !== WebSocket.CONNECTING) {
      this.attempt = 0;
      this.connect();
    }
  };

  private dropped = (): void => {
    this.detach();
    if (this.snap.ended) return;
    this.set({ status: this.snap.room ? 'reconnecting' : 'connecting' });
    const delay = Math.min(MAX_DELAY_MS, 250 * 2 ** this.attempt++);
    clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => this.connect(), delay * (0.6 + Math.random() * 0.4));
  };

  private detach(): void {
    clearInterval(this.pingTimer);
    clearTimeout(this.deadline);
    this.deadline = 0;
    const ws = this.ws;
    this.ws = null;
    if (!ws) return;
    ws.onopen = ws.onmessage = ws.onclose = null;
    ws.close();
  }
}

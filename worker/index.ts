import { DurableObject } from 'cloudflare:workers';
import { RuleError } from '../src/engine/game.ts';
import { AWAY_AFTER_MS, PING, PONG, type ClientMessage, type ServerMessage } from '../src/net/protocol.ts';
import { handle, join, newRoom, roomView, type Room } from './room.ts';

interface Env { ROOMS: DurableObjectNamespace<GameRoom> }
interface Attachment { id: string | null; since: number; v?: number }

const KEEP_ROOM_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_MESSAGE = 2048;
const MAX_SOCKETS = 60;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CORS = { 'Access-Control-Allow-Origin': '*' };

const random32 = () => crypto.getRandomValues(new Uint32Array(1))[0];
const rng = () => random32() / 2 ** 32;
const newCode = () => Array.from({ length: 6 }, () => ALPHABET[Math.floor(rng() * ALPHABET.length)]).join('');

const hash = async (text: string) => {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (request.method === 'POST' && pathname === '/rooms') {
      for (let tries = 0; tries < 5; tries++) {
        const code = newCode();
        if (await env.ROOMS.getByName(code).open(code)) return Response.json({ code }, { headers: CORS });
      }
      return Response.json({ error: 'busy' }, { status: 503, headers: CORS });
    }
    const match = pathname.match(/^\/rooms\/([A-Z2-9]{6})$/);
    if (match && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      return env.ROOMS.getByName(match[1]).fetch(request);
    }
    return new Response(pathname === '/' ? 'Game rooms are running.' : 'Not found', {
      status: pathname === '/' ? 200 : 404, headers: CORS,
    });
  },
};

/** One table. It is the only writer for its game, so moves can never race. */
export class GameRoom extends DurableObject<Env> {
  private room: Room | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<Room>('room')) ?? null;
    });
  }

  async open(code: string): Promise<boolean> {
    if (this.room) return false;
    this.save(newRoom(code));
    return true;
  }

  async fetch(): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    if (this.ctx.getWebSockets().length > MAX_SOCKETS) {
      this.fail(server, 'full', 'This table is full', true);
    } else {
      server.serializeAttachment({ id: null, since: Date.now() } satisfies Attachment);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    let msg: ClientMessage | undefined;
    try {
      if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) throw new RuleError('bad_message', 'Unknown message');
      try { msg = JSON.parse(raw); } catch { /* handled below */ }
      if (!msg || typeof msg !== 'object') throw new RuleError('bad_message', 'Unknown message');

      if (msg.t === 'hello') {
        if (typeof msg.key !== 'string' || msg.key.length < 16) throw new RuleError('bad_message', 'Unknown message');
        const key = await hash(msg.key);
        if (!this.room) return this.fail(ws, 'no_room', 'This table does not exist or has closed', true);
        const joined = join(this.room, key, msg.name, crypto.randomUUID().slice(0, 8));
        ws.serializeAttachment({ id: joined.id, since: Date.now(), v: Number(msg.v) || 1 } satisfies Attachment);
        if (joined.room !== this.room) this.save(joined.room);
        return this.broadcast();
      }

      const id = this.idOf(ws);
      if (!this.room || !id) throw new RuleError('no_seat', 'Please rejoin the table');
      const next = handle(this.room, id, msg, { rng, isAway: (p) => !this.isOnline(p), layout: this.allCurrent() ? 'official' : 'original' });
      if (next !== this.room) this.save(next);
      for (const socket of this.ctx.getWebSockets()) {
        const seat = this.idOf(socket);
        if (seat && !next.seats.some((s) => s.id === seat)) {
          this.fail(socket, 'removed', seat === id ? 'You left the table' : 'The host removed you from the table', true);
        }
      }
      this.broadcast();
    } catch (error) {
      if (!(error instanceof RuleError)) console.error(error);
      const known = error instanceof RuleError ? error : new RuleError('server', 'Something went wrong, please try again');
      const fatal = msg?.t === 'hello';
      this.fail(ws, known.code, known.message, fatal, msg?.t === 'move' ? msg.id : undefined);
      // A rejected move usually means this browser is behind, so bring it up to date.
      if (!fatal) this.sendState(ws);
    }
  }

  webSocketClose(ws: WebSocket): void { this.gone(ws); }
  webSocketError(ws: WebSocket): void { this.gone(ws); }

  /** Runs when nobody has touched the room for days. */
  async alarm(): Promise<void> {
    if (this.ctx.getWebSockets().some((ws) => this.alive(ws))) {
      await this.ctx.storage.setAlarm(Date.now() + KEEP_ROOM_MS);
      return;
    }
    this.room = null;
    await this.ctx.storage.deleteAll();
  }

  private save(room: Room): void {
    this.room = room;
    // Outgoing messages wait for these writes, so nobody sees a move that could be lost.
    void this.ctx.storage.put('room', room);
    void this.ctx.storage.setAlarm(Date.now() + KEEP_ROOM_MS);
  }

  private gone(ws: WebSocket): void {
    const id = this.idOf(ws);
    ws.serializeAttachment({ id: null, since: 0 } satisfies Attachment);
    if (id) this.broadcast();
  }

  private idOf(ws: WebSocket): string | null {
    return (ws.deserializeAttachment() as Attachment | null)?.id ?? null;
  }

  /** Pages opened before the official layout existed would draw the wrong cards. */
  private isCurrent(ws: WebSocket): boolean {
    return ((ws.deserializeAttachment() as Attachment | null)?.v ?? 1) >= 2;
  }

  private allCurrent(): boolean {
    return this.ctx.getWebSockets().every((ws) => !this.idOf(ws) || this.isCurrent(ws));
  }

  private alive(ws: WebSocket): boolean {
    const since = (ws.deserializeAttachment() as Attachment | null)?.since ?? 0;
    const pinged = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
    return ws.readyState === WebSocket.OPEN && Date.now() - Math.max(since, pinged) < AWAY_AFTER_MS;
  }

  private isOnline(id: string): boolean {
    return this.ctx.getWebSockets().some((ws) => this.idOf(ws) === id && this.alive(ws));
  }

  private broadcast(): void {
    for (const ws of this.ctx.getWebSockets()) this.sendState(ws);
  }

  private sendState(ws: WebSocket): void {
    const id = this.idOf(ws);
    if (!this.room || !id) return;
    if (this.room.game?.layout === 'official' && !this.isCurrent(ws)) {
      return this.fail(ws, 'outdated', 'The game has been updated. Refresh this page to carry on', true);
    }
    this.send(ws, roomView(this.room, id, (p) => this.isOnline(p)));
  }

  private fail(ws: WebSocket, code: string, message: string, fatal = false, id?: string): void {
    this.send(ws, { t: 'error', code, message, fatal, id });
    if (!fatal) return;
    ws.serializeAttachment({ id: null, since: 0 } satisfies Attachment);
    ws.close(4000, code);
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    try { ws.send(JSON.stringify(msg)); } catch { /* the socket is closing */ }
  }
}

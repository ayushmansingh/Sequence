import { useState } from 'react';
import { teamOptions } from '../engine/game.ts';
import type { RoomConnection, Snapshot } from '../net/connection.ts';
import type { RoomView } from '../net/protocol.ts';
import { Border, Chip, TEAMS } from './Art.tsx';
import { Rules } from './Rules.tsx';
import { Status } from './Status.tsx';

export function Lobby({ room, snap, connection, onExit }: { room: RoomView; snap: Snapshot; connection: RoomConnection; onExit: () => void }) {
  const [copied, setCopied] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [rules, setRules] = useState(false);
  const link = `${location.origin}/t/${room.code}`;
  const options = teamOptions(room.seats.length);
  const solo = room.seats.length === room.teams;
  const pickedSeat = room.seats.find((s) => s.id === picked);

  const share = async () => {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: document.title, url: link }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the link is on screen to copy by hand */ }
  };
  const tapSeat = (id: string) => {
    if (!pickedSeat) return setPicked(id);
    if (picked !== id) connection.send({ t: 'swapSeats', a: pickedSeat.id, b: id });
    setPicked(null);
  };
  return (
    <div className="page">
      <header className="trim"><Border /></header>
      <main className="lobby">
        <section>
          <h1>Table {room.code}</h1>
          <p className="lead">Send this link to your friends. No sign-up needed.</p>
          <div className="share"><span className="share-link">{link}</span><button className="primary" onClick={share}>{copied ? 'Copied' : 'Share link'}</button></div>
          <Status snap={snap} />
        </section>
        <section>
          <h2>{room.seats.length === 1 ? 'You are first here' : `${room.seats.length} players`}</h2>
          <ul className="seats">
            {room.seats.map((s) => (
              <li key={s.id} className={s.online ? '' : 'away'}>
                <button className="seat" aria-pressed={picked === s.id} onClick={() => tapSeat(s.id)} disabled={room.seats.length < 2}>
                  <Chip team={s.team} /><span><strong>{s.name}</strong>{s.id === room.you && ' (you)'}<small>{s.online ? `${TEAMS[s.team].name} team` : 'Away'}{s.id === room.host && ', host'}</small></span>
                </button>
                {room.host === room.you && s.id !== room.you && <button className="link" aria-label={`Remove ${s.name}`} onClick={() => connection.send({ t: 'removeSeat', seat: s.id })}>Remove</button>}
              </li>
            ))}
          </ul>
          {room.seats.length > 1 && <p className="hint">{pickedSeat ? `Now tap who should swap seats with ${pickedSeat.name}.` : solo ? 'Tap two players to swap seats.' : 'Tap two players to swap their teams.'}</p>}
          {options.length > 1 && <div className="choice" role="group" aria-label="Number of teams">{options.map((n) => (
            <button key={n} aria-pressed={room.teams === n} onClick={() => connection.send({ t: 'teams', teams: n })}>{n} teams of {room.seats.length / n}</button>))}</div>}
          <button className="primary wide" disabled={!options.length || snap.status !== 'online'} onClick={() => connection.send({ t: 'start' })}>Start the game</button>
          {!options.length && <p className="hint">{room.seats.length === 1 ? 'You need at least one more player.' : `${room.seats.length} players cannot split into even teams. Add or remove one.`}</p>}
          <div className="links"><button className="link" onClick={() => setRules(true)}>How to play</button><button className="link" onClick={() => { connection.send({ t: 'leave' }); onExit(); }}>Leave table</button></div>
        </section>
      </main>
      <footer className="trim"><Border /></footer>
      {rules && <Rules onClose={() => setRules(false)} />}
    </div>
  );
}

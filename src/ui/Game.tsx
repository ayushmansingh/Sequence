import { useEffect, useMemo, useRef, useState } from 'react';
import { boardOf, jackKind, type Card } from '../engine/board.ts';
import { isDead, targets, type PlayerView } from '../engine/game.ts';
import type { RoomConnection, Snapshot } from '../net/connection.ts';
import { AWAY_AFTER_MS, type RoomView } from '../net/protocol.ts';
import { Border, CardFace, cardName, Chip, isRed, Lotus, rankOf, SuitMark, suitOf, TEAMS } from './Art.tsx';
import { Rules } from './Rules.tsx';
import { Status } from './Status.tsx';
import { canNotify, useTurnAlert } from './turn.ts';

interface Props { room: RoomView; game: PlayerView; snap: Snapshot; connection: RoomConnection }

export function Game({ room, game, snap, connection }: Props) {
  const [slot, setSlot] = useState<number | null>(null);
  const [cell, setCell] = useState<number | null>(null);
  const [rules, setRules] = useState(false);
  const [menu, setMenu] = useState(false);
  const [canSkip, setCanSkip] = useState(false);
  const { you } = game;
  const board = boardOf(game.layout);
  const names = Object.fromEntries(room.seats.map((s) => [s.id, s.id === room.you ? 'You' : s.name]));
  const online = Object.fromEntries(room.seats.map((s) => [s.id, s.online]));
  const current = game.players[game.turn];
  const myTurn = !game.result && current.id === you.id;
  const pending = snap.pending?.move ?? null;
  const card: Card | null = slot === null ? null : you.hand[slot] ?? null;
  const dead = card !== null && isDead(game, card);
  const open = useMemo(() => (card ? targets(game, you.team, card) : []), [game, you.team, card]);
  const chosen = cell !== null && open.includes(cell) ? cell : open.length === 1 ? open[0] : null;
  const finished = useMemo(() => new Set(game.sequences.flatMap((s) => s.cells)), [game]);
  const removing = card !== null && jackKind(card) === 'remove';

  // Any change to the table can invalidate a half-made choice of space, never the card.
  const handKey = you.hand.join();
  useEffect(() => { setSlot(null); setCell(null); }, [handKey]);

  useEffect(() => {
    setCanSkip(false);
    const timer = setTimeout(() => setCanSkip(true), AWAY_AFTER_MS + 5000);
    return () => clearTimeout(timer);
  }, [game.version]);

  const tapCell = (i: number) => {
    if (open.includes(i)) return i === chosen && cell !== null && myTurn ? play() : setCell(i);
    const match = you.hand.findIndex((c) => c === board[i]);
    if (match >= 0 && game.chips[i] === null) { setSlot(match); setCell(i); }
  };
  const play = () => {
    if (!card || pending) return;
    if (dead) return connection.play({ type: 'swapDead', card });
    if (chosen === null) return;
    connection.play({ type: removing ? 'remove' : 'place', card, cell: chosen });
  };

  const say = game.result ? '' : pending ? 'Sending your move…'
    : game.mustPass ? 'You have no possible move this turn.'
    : !card ? (myTurn ? 'Your turn. Choose a card to play.' : `Waiting for ${names[current.id]}.`)
    : dead ? (game.swappedThisTurn && myTurn ? 'Dead card. You already swapped one this turn.' : 'Dead card: both of its spaces are taken.')
    : removing ? (open.length ? 'One-eyed jack: take off a rival chip.' : 'No rival chip can be taken yet.')
    : jackKind(card) === 'wild' ? 'Two-eyed jack: any open space.'
    : `${cardName(card)[0].toUpperCase()}${cardName(card).slice(1)}: ${open.length} open ${open.length === 1 ? 'space' : 'spaces'}.`;

  const last = game.lastMove;
  const lastCell = last && 'cell' in last.move ? last.move.cell : null;
  const lastText = !last ? '' : `${names[last.player]} ${
    last.move.type === 'place' ? `played the ${cardName(last.move.card)}` : last.move.type === 'remove' ? 'took off a chip'
      : last.move.type === 'swapDead' ? 'swapped a dead card' : 'passed'}.`;

  const turn = useTurnAlert(myTurn, lastText);

  const teams = Array.from({ length: game.teams }, (_, t) => t).sort((a, b) => Number(b === you.team) - Number(a === you.team));
  const rows = (t: number) => game.sequences.filter((s) => s.team === t).length;
  const teamLabel = (t: number) => (t === you.team ? (game.players.length === game.teams ? 'You' : 'Your team') : `${TEAMS[t].name}`);
  const actionReady = myTurn && !pending && (dead ? !game.swappedThisTurn : chosen !== null);
  const isHost = room.host === room.you;

  return (
    <div className={`page game ${myTurn ? 'yours' : ''}`}>
      <header className="trim"><Border /></header>
      <main className="play">
        <aside className="info">
          <div className="title"><h1>Regalia</h1><button className="link" aria-expanded={menu} onClick={() => setMenu(!menu)}>Menu</button></div>
          {menu && <div className="menu">
            <button aria-pressed={turn.sound} onClick={() => turn.toggle('sound')}>Turn sound: {turn.sound ? 'on' : 'off'}</button>
            {canNotify() && <button aria-pressed={turn.alerts} onClick={() => turn.toggle('alerts')}>Alerts from other tabs: {turn.alerts ? 'on' : 'off'}</button>}
            <button onClick={() => { setRules(true); setMenu(false); }}>How to play</button>
            {isHost && !game.result && <button onClick={() => connection.send({ t: 'toLobby' })}>End game for everyone</button>}
            <span>Table {room.code}</span>
          </div>}
          <div className="scores">{teams.map((t) => (
            <div key={t} className={`score team${t}`}><b>{rows(t)} of {game.sequencesToWin}</b><span>{teamLabel(t)}</span></div>))}</div>
          <ol className="players">{game.players.map((p, i) => (
            <li key={p.id} className={`${i === game.turn && !game.result ? 'now' : ''} ${online[p.id] ? '' : 'away'}`} aria-current={i === game.turn || undefined}>
              <Chip team={p.team} /><span><strong>{names[p.id]}</strong><small>{online[p.id] ? `${p.handCount} cards` : 'Away'}</small></span>
            </li>))}</ol>
        </aside>

        <div className="frame"><div className="board" role="group" aria-label="Board">
          {board.map((face, i) => {
            const chip = game.chips[i];
            const target = open.includes(i);
            const coming = pending?.type === 'place' && pending.cell === i;
            const cls = ['cell', (Math.floor(i / 10) + i) % 2 ? 'alt' : '', !face ? 'corner' : isRed(face) ? 'red' : 'black',
              target ? 'target' : card && open.length ? 'dim' : '', chosen === i ? 'chosen' : '', finished.has(i) && chip !== null ? `done team${chip}` : '', lastCell === i ? 'recent' : '', chip !== null || coming ? `held team${chip ?? you.team}` : ''].join(' ');
            const label = face ? `${cardName(face)}, row ${Math.floor(i / 10) + 1} column ${(i % 10) + 1}${chip === null ? '' : `, ${teamLabel(chip)}`}${target ? ', available' : ''}` : 'Free corner';
            return (
              <button key={i} className={cls} aria-label={label} tabIndex={target ? 0 : -1} onClick={() => tapCell(i)}>
                {chip !== null && <span className={`stone team${chip} drop`} />}
                {coming && <span className={`stone team${you.team} coming`} />}
                {!face ? <Lotus /> : <><span className="rank">{rankOf(face)}</span><SuitMark suit={suitOf(face)} /></>}
              </button>
            );
          })}
        </div>
          {turn.banner && <div className="turn-banner" role="status"><span>Your turn</span></div>}
        </div>

        <section className="mine" aria-label="Your hand">
          <h2>{game.result ? 'Game over' : myTurn ? 'Your turn' : `${names[current.id]}’s turn`}</h2>
          <p className="last">{lastText}</p>
          <div className="act">
            <p aria-live="polite">{say}</p>
            {game.mustPass
              ? <button className="primary" disabled={!!pending} onClick={() => connection.play({ type: 'pass' })}>Pass</button>
              : !myTurn && !game.result && !online[current.id] && canSkip
                ? <button className="primary" onClick={() => connection.send({ t: 'skip' })}>Skip {names[current.id]}</button>
                : <button className="primary" disabled={!actionReady} onClick={play}>{dead ? 'Swap card' : removing ? 'Remove chip' : 'Place chip'}</button>}
          </div>
          <div className="hand">{you.hand.map((c, i) => (
            <button key={`${i}${c}`} className={`card ${isRed(c) ? 'red' : 'black'} ${isDead(game, c) ? 'dead' : ''}`} aria-pressed={slot === i} aria-label={cardName(c) + (isDead(game, c) ? ', dead card' : '')}
              onClick={() => { setSlot(slot === i ? null : i); setCell(null); }}><CardFace card={c} /></button>))}</div>
        </section>
      </main>
      <footer className="trim"><Border /></footer>
      <Status snap={snap} />
      {rules && <Rules onClose={() => setRules(false)} />}
      {game.result && <Result text={game.result.kind === 'draw' ? 'A draw' : game.result.team === you.team ? (game.players.length === game.teams ? 'You win' : 'Your team wins') : `${game.players.length === game.teams ? names[game.players[game.result.team].id] : `The ${TEAMS[game.result.team].name} team`} wins`}
        team={game.result.kind === 'win' ? game.result.team : null} connection={connection} />}
    </div>
  );
}

function Result({ text, team, connection }: { text: string; team: number | null; connection: RoomConnection }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [hidden, setHidden] = useState(false);
  // Leave the winning move in view for a moment before covering the board.
  const first = useRef(true);
  useEffect(() => {
    if (hidden) return;
    const timer = setTimeout(() => ref.current?.showModal(), first.current ? 2200 : 0);
    first.current = false;
    return () => clearTimeout(timer);
  }, [hidden]);
  if (hidden) return <button className="primary floating" onClick={() => setHidden(false)}>Play again</button>;
  return (
    <dialog ref={ref} className="result" onClose={() => setHidden(true)}>
      <div>
        {team === null ? <Lotus /> : <Chip team={team} />}
        <h2>{text}</h2>
        <button className="primary" onClick={() => connection.send({ t: 'start' })}>Play again</button>
        <button className="secondary" onClick={() => connection.send({ t: 'toLobby' })}>Change players or teams</button>
        <button className="link" onClick={() => ref.current?.close()}>Look at the board</button>
      </div>
    </dialog>
  );
}

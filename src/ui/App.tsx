import { useEffect, useState, useSyncExternalStore } from 'react';
import { createRoom, GAME_NAME, roomUrl } from '../config.ts';
import { RoomConnection } from '../net/connection.ts';
import { MAX_NAME } from '../net/protocol.ts';
import { load, seatKey, store } from '../storage.ts';
import { Border, Plant } from './Art.tsx';
import { Game } from './Game.tsx';
import { Lobby } from './Lobby.tsx';
import { Rules } from './Rules.tsx';

const codeInPath = () => location.pathname.match(/^\/t\/([A-Za-z0-9]{6})\/?$/)?.[1].toUpperCase() ?? null;

export function App() {
  const [code, setCode] = useState(codeInPath);
  const [name, setName] = useState(() => load('regalia.name') ?? '');
  // A seat you already hold is resumed at once; a new link asks for a name first.
  const [entered, setEntered] = useState(() => load('regalia.table') === codeInPath());
  useEffect(() => {
    const onPop = () => { setCode(codeInPath()); setEntered(load('regalia.table') === codeInPath()); };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);

  const enter = (next: string, as: string) => {
    store('regalia.name', as);
    store('regalia.table', next);
    setName(as);
    if (codeInPath() !== next) history.pushState(null, '', `/t/${next}`);
    setCode(next);
    setEntered(true);
  };
  const exit = () => {
    store('regalia.table', '');
    history.pushState(null, '', '/');
    setCode(null);
    setEntered(false);
  };
  return code && entered
    ? <Table key={code} code={code} name={name} onExit={exit} />
    : <Home invited={code} name={name} onEnter={enter} />;
}

function Home({ invited, name: savedName, onEnter }: { invited: string | null; name: string; onEnter: (code: string, name: string) => void }) {
  const [name, setName] = useState(savedName);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rules, setRules] = useState(false);
  const who = name.trim();
  const last = load('regalia.table');

  const create = async () => {
    setBusy(true);
    setError('');
    try { onEnter(await createRoom(), who); } catch {
      setError('Could not reach the game rooms. Check your connection and try again.');
      setBusy(false);
    }
  };
  return (
    <div className="page">
      <header className="trim"><Border /></header>
      <main className="home">
        <div className="home-art"><Plant /></div>
        <form className="home-form" onSubmit={(e) => {
          e.preventDefault();
          if (!who) return setError('Enter your name first.');
          if (invited) onEnter(invited, who);
          else if (code.length === 6) onEnter(code, who);
          else void create();
        }}>
          <h1>{GAME_NAME}</h1>
          <p className="lead">{invited ? 'A friend has saved you a seat.' : 'Play a card, claim its space, make five in a row. For 2 to 12 friends.'}</p>
          <label htmlFor="name">Your name</label>
          <input id="name" value={name} maxLength={MAX_NAME} autoComplete="nickname" onChange={(e) => { setName(e.target.value); setError(''); }} />
          {invited
            ? <button className="primary">Join table {invited}</button>
            : <>
                <button className="primary" disabled={busy}>{busy ? 'Setting the table…' : code.length === 6 ? `Join table ${code}` : 'Start a new table'}</button>
                <label htmlFor="code">Or join with a table code</label>
                <input id="code" className="code" value={code} autoComplete="off" autoCapitalize="characters" spellCheck={false}
                  onChange={(e) => { setCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 6)); setError(''); }} />
              </>}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="links">
            <button type="button" className="link" onClick={() => setRules(true)}>How to play</button>
            {!invited && last && savedName && <button type="button" className="link" onClick={() => onEnter(last, savedName)}>Return to table {last}</button>}
          </div>
        </form>
      </main>
      <footer className="trim"><Border /></footer>
      {rules && <Rules onClose={() => setRules(false)} />}
    </div>
  );
}

function Table({ code, name, onExit }: { code: string; name: string; onExit: () => void }) {
  const [connection] = useState(() => new RoomConnection(roomUrl(code), { key: seatKey(), name }));
  useEffect(() => { connection.open(); return connection.close; }, [connection]);
  const snap = useSyncExternalStore(connection.subscribe, connection.getSnapshot);

  const { ended, room } = snap;
  if (ended || !room) {
    return (
      <div className="page">
        <header className="trim"><Border /></header>
        <main className="message" role="status">
          <h1>{ended ? (ended.code === 'in_progress' ? 'They have started' : 'Table closed') : 'Finding your table…'}</h1>
          <p className="lead">{ended ? `${ended.message}.` : 'This takes longer on a weak connection.'}</p>
          {ended?.code === 'in_progress' && <button className="primary" onClick={() => location.reload()}>Try again</button>}
          <button className={ended ? 'primary' : 'link'} onClick={onExit}>Back to start</button>
        </main>
        <footer className="trim"><Border /></footer>
      </div>
    );
  }
  return room.game
    ? <Game room={room} game={room.game} snap={snap} connection={connection} />
    : <Lobby room={room} snap={snap} connection={connection} onExit={onExit} />;
}

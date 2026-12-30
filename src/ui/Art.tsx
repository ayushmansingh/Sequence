import type { Card, Suit } from '../engine/board.ts';
import { jackKind } from '../engine/board.ts';

const SUIT_PATHS: Record<Suit, string> = {
  H: 'M12 21C5 15 2 11.5 2 7.8 2 4.8 4.3 3 6.8 3 9 3 11 4.2 12 6.3 13 4.2 15 3 17.2 3 19.7 3 22 4.8 22 7.8 22 11.5 19 15 12 21Z',
  S: 'M12 2C6 8 2.5 11 2.5 14.6 2.5 17.3 4.6 19 6.9 19 8.6 19 10.2 18.2 11 16.8 10.9 19 10 21 8.5 22.5H15.5C14 21 13.1 19 13 16.8 13.8 18.2 15.4 19 17.1 19 19.4 19 21.5 17.3 21.5 14.6 21.5 11 18 8 12 2Z',
  D: 'M12 1.5 20 12 12 22.5 4 12Z',
  C: 'M12 2A4.6 4.6 0 0 1 15.9 9 4.7 4.7 0 1 1 13.2 16.6C13.3 19 14 21 15.5 22.5H8.5C10 21 10.7 19 10.8 16.6A4.7 4.7 0 1 1 8.1 9 4.6 4.6 0 0 1 12 2Z',
};
const SUIT_NAMES: Record<Suit, string> = { S: 'spades', H: 'hearts', C: 'clubs', D: 'diamonds' };
const RANK_NAMES: Record<string, string> = { J: 'jack', Q: 'queen', K: 'king', A: 'ace' };

export const suitOf = (card: Card) => card.at(-1) as Suit;
export const rankOf = (card: Card) => card.slice(0, -1);
export const isRed = (card: Card) => suitOf(card) === 'H' || suitOf(card) === 'D';
export const cardName = (card: Card) => {
  const kind = jackKind(card);
  if (kind) return kind === 'wild' ? 'two-eyed jack' : 'one-eyed jack';
  return `${RANK_NAMES[rankOf(card)] ?? rankOf(card)} of ${SUIT_NAMES[suitOf(card)]}`;
};

export const SuitMark = ({ suit }: { suit: Suit }) => (
  <svg className="suit" viewBox="0 0 24 24" aria-hidden="true"><path d={SUIT_PATHS[suit]} fill="currentColor" /></svg>
);

const Petals = ({ n, from, to, w, fill }: { n: number; from: number; to: number; w: number; fill: string }) => (
  <>{Array.from({ length: n }, (_, i) => (
    <path key={i} transform={`rotate(${(i * 360) / n})`} fill={fill}
      d={`M0 ${-from}Q${w} ${-(from + to) / 2} 0 ${-to}Q${-w} ${-(from + to) / 2} 0 ${-from}Z`} />
  ))}</>
);
const Bloom = ({ x, y, s, fill }: { x: number; y: number; s: number; fill: string }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><Petals n={8} from={3} to={15} w={6} fill={fill} /><circle r="4" fill="#d79a2b" /></g>
);

export const Lotus = () => (
  <svg className="lotus" viewBox="-24 -24 48 48" aria-hidden="true">
    <Petals n={8} from={4} to={21} w={8} fill="#1f4f96" /><Petals n={8} from={3} to={12} w={5} fill="#c2431f" /><circle r="4" fill="#d79a2b" />
  </svg>
);

export const Border = () => (
  <svg className="border" aria-hidden="true">
    <defs>
      <pattern id="vine" width="80" height="40" patternUnits="userSpaceOnUse" patternTransform="scale(var(--vine, 1))">
        <path d="M0 20Q20 -4 40 20T80 20" fill="none" stroke="#4d9a74" strokeWidth="3" />
        <Bloom x={20} y={22} s={0.85} fill="#f0b9a4" /><Bloom x={60} y={18} s={0.85} fill="#f7efe0" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#vine)" />
  </svg>
);

export const Plant = () => (
  <svg className="plant" viewBox="0 0 200 330" aria-hidden="true">
    <path fill="none" stroke="#2f6b4a" strokeWidth="3.5" d="M100 326V70M100 270C60 262 40 220 42 168M100 270c40-8 60-50 58-102M100 200C78 190 70 160 72 122M100 200c22-10 30-40 28-78" />
    <path fill="#3d8059" d="M100 318C64 318 34 300 20 268 56 268 88 284 100 318ZM100 318c36 0 66-18 80-50-36 0-68 16-80 50ZM56 240C36 236 24 222 22 204 42 208 54 220 56 240ZM144 240c20-4 32-18 34-36-20 4-32 16-34 36Z" />
    <Bloom x={100} y={48} s={2.6} fill="#c2431f" />
    <Bloom x={42} y={150} s={1.7} fill="#1f4f96" /><Bloom x={158} y={150} s={1.7} fill="#1f4f96" />
    <Bloom x={72} y={106} s={1.2} fill="#d98a2b" /><Bloom x={128} y={106} s={1.2} fill="#d98a2b" />
  </svg>
);

/** Colour and emblem both differ, so teams stay clear for colour-blind players. */
export const TEAMS = [
  { name: 'Lapis', emblem: 'M4 17 2.5 7.5 8 11 12 4 16 11 21.5 7.5 20 17Z' },
  { name: 'Carnelian', emblem: 'M12 2 14.6 9.4 22 12 14.6 14.6 12 22 9.4 14.6 2 12 9.4 9.4Z' },
  { name: 'Amber', emblem: 'M12 2C19 8 20 15 12 22 4 15 5 8 12 2Z' },
];

export const Chip = ({ team, className = '' }: { team: number; className?: string }) => (
  <svg className={`chip team${team} ${className}`} viewBox="0 0 48 48" aria-hidden="true">
    <circle cx="24" cy="26" r="20" className="chip-edge" /><circle cx="24" cy="23" r="20" className="chip-face" />
    <path d="M9 18A17 17 0 0 1 32 8 22 22 0 0 0 9 18Z" fill="#fff" opacity=".5" />
    <path transform="translate(12 11)" d={TEAMS[team].emblem} fill="#fdf6e4" />
  </svg>
);

const Eye = ({ x }: { x: number }) => (
  <><path d={`M${x - 9} 20Q${x} 10 ${x + 9} 20 ${x} 30 ${x - 9} 20Z`} fill="none" stroke="currentColor" strokeWidth="3.2" /><circle cx={x} cy="20" r="4" fill="currentColor" /></>
);

export const CardFace = ({ card }: { card: Card }) => {
  const jack = jackKind(card);
  return (
    <>
      <span className="rank">{rankOf(card)}<SuitMark suit={suitOf(card)} /></span>
      {jack
        ? <svg className="eyes" viewBox="0 0 48 40" aria-hidden="true">{jack === 'wild' ? <><Eye x={12} /><Eye x={36} /></> : <Eye x={24} />}</svg>
        : <SuitMark suit={suitOf(card)} />}
    </>
  );
};

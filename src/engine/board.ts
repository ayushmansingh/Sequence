export type Suit = 'S' | 'H' | 'C' | 'D';
export type Rank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'A';
/** A card face such as "10H". Both copies of a face are interchangeable. */
export type Card = `${Rank}${Suit}`;

export const SUITS: Suit[] = ['S', 'H', 'C', 'D'];
export const RANKS: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const SIZE = 10;

/**
 * The placement printed on the commercial board: a spiral of suits running in
 * from the edge. Checked against a photo of the real board. `null` marks a
 * free corner.
 */
const OFFICIAL = `
  -  2S 3S  4S 5S  6S 7S 8S  9S  -
  6C 5C 4C  3C 2C  AH KH QH  10H 10S
  7C AS 2D  3D 4D  5D 6D 7D  9H  QS
  8C KS 6C  5C 4C  3C 2C 8D  8H  KS
  9C QS 7C  6H 5H  4H AH 9D  7H  AS
  10C 10S 8C 7H 2H 3H KH 10D 6H  2D
  QC 9S 9C  8H 9H 10H QH QD  5H  3D
  KC 8S 10C QC KC  AC AD KD  4H  4D
  AC 7S 6S  5S 4S  3S 2S 2H  3H  5D
  -  AD KD  QD 10D 9D 8D 7D  6D  -`.trim().split(/\s+/).map((c) => (c === '-' ? null : c as Card));

/**
 * The first release used its own layout. Tables saved then finish on it: the
 * upper half snakes through the suits, the lower half is the same turned round.
 */
const ORIGINAL: (Card | null)[] = (() => {
  const faces = SUITS.flatMap((s) => RANKS.filter((r) => r !== 'J').map((r): Card => `${r}${s}`));
  const cells: (Card | null)[] = Array(SIZE * SIZE).fill(null);
  let next = 0;
  for (let row = 0; row < SIZE / 2; row++) {
    for (let step = 0; step < SIZE; step++) {
      const col = row % 2 ? SIZE - 1 - step : step;
      if (row === 0 && (col === 0 || col === SIZE - 1)) continue;
      const face = faces[next++];
      cells[row * SIZE + col] = face;
      cells[SIZE * SIZE - 1 - (row * SIZE + col)] = face;
    }
  }
  return cells;
})();

export type Layout = 'official' | 'original';

/** Games saved before layouts had names carry none, and are on the original. */
export const boardOf = (layout: Layout | undefined): readonly (Card | null)[] =>
  (layout === 'official' ? OFFICIAL : ORIGINAL);

const CORNERS = [0, SIZE - 1, SIZE * (SIZE - 1), SIZE * SIZE - 1];
export const isCorner = (cell: number): boolean => CORNERS.includes(cell);

export const spacesFor = (card: Card, layout: Layout | undefined): number[] =>
  boardOf(layout).flatMap((face, cell) => (face === card ? [cell] : []));

export type JackKind = 'wild' | 'remove';

/** Diamonds and clubs jacks show two eyes; hearts and spades show one. */
export const jackKind = (card: Card): JackKind | null =>
  card[0] !== 'J' ? null : card === 'JD' || card === 'JC' ? 'wild' : 'remove';

/** Two standard decks without jokers: 104 cards, eight of them jacks. */
export const doubleDeck = (): Card[] => {
  const deck = SUITS.flatMap((s) => RANKS.map((r): Card => `${r}${s}`));
  return [...deck, ...deck];
};

/** Every straight line of five cells, precomputed once. */
export const LINES: readonly (readonly number[])[] = (() => {
  const lines: number[][] = [];
  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        const endRow = row + dr * 4;
        const endCol = col + dc * 4;
        if (endRow >= SIZE || endCol >= SIZE || endCol < 0) continue;
        lines.push(Array.from({ length: 5 }, (_, i) => (row + dr * i) * SIZE + col + dc * i));
      }
    }
  }
  return lines;
})();

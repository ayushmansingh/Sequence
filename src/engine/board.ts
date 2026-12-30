export type Suit = 'S' | 'H' | 'C' | 'D';
export type Rank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'A';
/** A card face such as "10H". Both copies of a face are interchangeable. */
export type Card = `${Rank}${Suit}`;

export const SUITS: Suit[] = ['S', 'H', 'C', 'D'];
export const RANKS: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const SIZE = 10;

/**
 * Our own layout: the upper half snakes through the 48 non-jack faces suit by
 * suit, and the lower half is the same thing turned 180 degrees. `null` marks
 * a free corner.
 */
export const BOARD: readonly (Card | null)[] = (() => {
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

export const isCorner = (cell: number): boolean => BOARD[cell] === null;

export const spacesFor = (card: Card): number[] =>
  BOARD.flatMap((face, cell) => (face === card ? [cell] : []));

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

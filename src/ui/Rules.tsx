import { useEffect, useRef } from 'react';

export function Rules({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="rules" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div>
        <h2>How to play</h2>
        <p><strong>Make rows of five.</strong> Two teams race to finish two rows. Three teams race to finish one. Rows run across, down or diagonally.</p>
        <p><strong>On your turn,</strong> choose a card and put a chip on one of its two spaces. You then get a new card.</p>
        <p><strong>Corner flowers</strong> count as a chip for everyone.</p>
        <p><strong>Jacks</strong> are not on the board. One with two eyes puts a chip on any open space. One with a single eye takes a rival chip off, unless it is in a finished row.</p>
        <p><strong>Dead cards:</strong> if both spaces for a card are taken, swap it for a new one, once per turn, and then play.</p>
        <p><strong>Two rows may share one chip,</strong> so nine in a line makes two rows.</p>
        <p>Teammates should not tell each other what to play.</p>
        <button className="primary" onClick={() => ref.current?.close()}>Close</button>
      </div>
    </dialog>
  );
}

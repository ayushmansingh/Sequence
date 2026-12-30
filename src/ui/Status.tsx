import { useEffect, useState } from 'react';
import type { Snapshot } from '../net/connection.ts';

export function Status({ snap }: { snap: Snapshot }) {
  const [, tick] = useState(0);
  const { notice, status } = snap;
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => tick((n) => n + 1), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  const text = status !== 'online'
    ? `Reconnecting… ${snap.pending ? 'Your move is saved and will be sent.' : 'Your seat is safe.'}`
    : notice && Date.now() - notice.at < 3900 ? `${notice.message}.` : '';
  return <div className={text ? 'toast show' : 'toast'} role="status">{text}</div>;
}

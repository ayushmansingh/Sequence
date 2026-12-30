export const GAME_NAME = 'Regalia';
const base = (import.meta.env.VITE_ROOMS_URL ?? '').replace(/\/+$/, '');

export async function createRoom(): Promise<string> {
  if (!base) throw new Error('VITE_ROOMS_URL is not set');
  const response = await fetch(`${base}/rooms`, { method: 'POST', signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Room server answered ${response.status}`);
  return ((await response.json()) as { code: string }).code;
}

export const roomUrl = (code: string): string => `${base.replace(/^http/, 'ws')}/rooms/${code}`;

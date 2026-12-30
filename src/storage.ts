/** Private browsing can refuse storage, so every access falls back to memory. */
const memory = new Map<string, string>();

export const load = (key: string): string | null => {
  try { return localStorage.getItem(key) ?? memory.get(key) ?? null; } catch { return memory.get(key) ?? null; }
};
export const store = (key: string, value: string): void => {
  memory.set(key, value);
  try { localStorage.setItem(key, value); } catch { /* memory only */ }
};

/** The secret that proves a seat is yours. Losing it means losing the seat. */
export const seatKey = (): string => {
  const existing = load('regalia.key');
  if (existing) return existing;
  const key = crypto.randomUUID() + crypto.randomUUID();
  store('regalia.key', key);
  return key;
};

import { getPreference, setPreference } from '@freeappstore/sdk/persist';

/** One item played: an entry or conversation line id and when it started (ms since epoch), kept on this device (sayback#40). */
export type Played = { id: string; at: number };

const MAX_PLAYED = 1000;

/** Valid saved items only, newest first. */
export function normalizePlayed(raw: unknown): Played[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p): p is Played => typeof p?.id === 'string' && !!p.id.trim() && typeof p?.at === 'number' && Number.isFinite(new Date(p.at).getTime()))
    .slice(0, MAX_PLAYED);
}

export function loadPlayed(): Played[] {
  if (cache) return cache;
  const saved = getPreference<unknown>('sayback', 'played');
  return (cache = normalizePlayed(saved.ok ? saved.value : undefined));
}

// Read once, then kept in memory: every played item would otherwise parse the whole list again (sayback#41).
let cache: Played[] | null = null;
const save = (next: Played[]) => {
  if (!setPreference('sayback', 'played', next).ok) return false;
  cache = next;
  return true;
};

/**
 * Adds an item at the front and keeps the latest 1,000. The same item again right after itself (a replay, Play after
 * its preview) only updates the time. False when the device refused the write.
 */
export function recordPlayed(id: string, at = Date.now()): boolean {
  const list = loadPlayed();
  return save([{ id, at }, ...(list[0]?.id === id ? list.slice(1) : list)].slice(0, MAX_PLAYED));
}

export function clearPlayed(): boolean {
  return save([]);
}

/** When each id was last played. */
export function lastPlayed(played: Played[] = loadPlayed()): Map<string, number> {
  const last = new Map<string, number>();
  for (const p of played) if (!last.has(p.id)) last.set(p.id, p.at);
  return last;
}

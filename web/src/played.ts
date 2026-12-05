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

// Only a fallback for unavailable storage reads. Every successful read uses the shared preference again,
// so another tab's new entries or clear cannot be overwritten by an old in-memory snapshot.
let lastKnown: Played[] = [];
function readSavedPlayed(): Played[] | undefined {
  const saved = getPreference<unknown>('sayback', 'played');
  if (!saved.ok && saved.reason !== 'corrupt') return undefined;
  // Malformed bytes have no usable entries; a new play can replace them with a valid list.
  return (lastKnown = normalizePlayed(saved.ok ? saved.value : undefined));
}

export function loadPlayed(): Played[] {
  return readSavedPlayed() ?? lastKnown;
}

const save = (next: Played[]) => {
  if (!setPreference('sayback', 'played', next).ok) return false;
  lastKnown = next;
  return true;
};

/**
 * Adds an item at the front and keeps the latest 1,000. The same item again right after itself (a replay, Play after
 * its preview) only updates the time. False when the current value cannot be read or the write is refused.
 */
export function recordPlayed(id: string, at = Date.now()): boolean {
  const list = readSavedPlayed();
  // An unreadable current value cannot safely be merged with a stale fallback.
  if (!list) return false;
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

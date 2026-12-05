import { getPreference, setPreference } from '@freeappstore/sdk/persist';

/** One finished session of the pronunciation check, kept on this device only (sayback#8). */
export type SessionRecord = {
  /** ISO date and time the session ended. */
  at: string;
  matched: number;
  close: number;
  missed: number;
  /** Ids of the phrases that were missed. */
  practise: string[];
};

const MAX_SESSIONS = 10;

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

/** Valid saved sessions only, newest first. */
export function normalizeHistory(raw: unknown): SessionRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is Record<string, unknown> => {
      if (typeof r !== 'object' || r === null) return false;
      const at = (r as Record<string, unknown>).at;
      return typeof at === 'string' && Number.isFinite(Date.parse(at));
    })
    .map((r) => ({
      at: r.at as string, matched: count(r.matched), close: count(r.close), missed: count(r.missed),
      practise: Array.isArray(r.practise) ? r.practise.filter((x): x is string => typeof x === 'string') : [],
    }))
    .slice(0, MAX_SESSIONS);
}

export function loadHistory(): SessionRecord[] {
  const saved = getPreference<unknown>('sayback', 'history');
  return normalizeHistory(saved.ok ? saved.value : undefined);
}

/** Adds a session at the front and keeps the latest few. False when the device refused the write. */
export function addSession(record: SessionRecord): boolean {
  return setPreference('sayback', 'history', [record, ...loadHistory()].slice(0, MAX_SESSIONS)).ok;
}

export function clearHistory(): boolean {
  return setPreference('sayback', 'history', []).ok;
}

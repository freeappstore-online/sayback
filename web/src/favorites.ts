import { getPreference, setPreference } from '@freeappstore/sdk/persist';
import type { Entry, PackManifest, Playable } from './data/packLoader';

/** Favorite card ids, in the order they were saved. Text stays in the pack or My phrases. */
export function normalizeFavorites(raw: unknown): string[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((id): id is string => typeof id === 'string' && /^[a-z0-9][a-z0-9_-]*$/.test(id)))] : [];
}

export function loadFavorites(): string[] {
  const saved = getPreference<unknown>('sayback', 'favorites');
  return normalizeFavorites(saved.ok ? saved.value : undefined);
}

/** False when storage is unavailable; the caller keeps the old selection and shows an error. */
export function saveFavorites(ids: string[]): boolean {
  return setPreference('sayback', 'favorites', normalizeFavorites(ids)).ok;
}

/** Apply this tab's additions/removals to the latest saved list without restoring stale selections from another tab. */
export function mergeFavoriteChanges(previous: string[], next: string[], saved: string[]): string[] {
  const before = new Set(previous), after = new Set(next);
  const removed = new Set(previous.filter((id) => !after.has(id)));
  const merged = saved.filter((id) => !removed.has(id));
  for (const id of next) if (!before.has(id) && !merged.includes(id)) merged.push(id);
  return normalizeFavorites(merged);
}

/** Resolve saved individual cards, ignoring retired or deleted ids. Conversation lines remain individual cards. */
export function favoriteCards(ids: string[], pack: PackManifest, mine: Entry[], difficulty: string, types: string[], conversation = ''): Playable[] {
  const available = new Map<string, { card: Playable; difficulty: string; type: string; conversation: string }>();
  for (const card of [...pack.entries, ...mine]) available.set(card.id, { card, difficulty: card.difficulty, type: card.type, conversation: '' });
  for (const talk of pack.conversations) for (const card of talk.lines) available.set(card.id, { card, difficulty: talk.difficulty, type: 'conversation', conversation: talk.id });
  return ids.flatMap((id) => {
    const item = available.get(id);
    return item && (difficulty === 'all' || item.difficulty === difficulty) && (!types.length || types.includes(item.type)) && (!conversation || item.conversation === conversation) ? [item.card] : [];
  });
}

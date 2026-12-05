import { conversationLines, loadPack, type Playable } from '../data/packLoader';
import { clipsFor, type SetTakes } from './clips';

/** Cache of the bundled recordings that are not precached (filled on demand and by "Download all for offline"). */
export const BUNDLED_CACHE = 'sayback-audio-v1';
/** Cache of the platform recordings; the same name the service worker's runtime route uses. */
export const COMMUNITY_CACHE = 'sayback-community-audio-v1';

export type Wanted = { url: string; cache: string };
export type Progress = { done: number; total: number; bytes: number; failed: number };

/** The recording each entry or line plays first in both languages: the best platform one when there is one, else the bundled one. A line the platform has not recorded yet has none and is left out. */
export function wantedClips(takes: SetTakes, entries: Playable[] = [...loadPack().entries, ...conversationLines()]): Wanted[] {
  return entries.flatMap((e) =>
    (['en', 'zh'] as const).flatMap((lang) => {
      const clip = clipsFor(e.id, lang, takes)[0];
      return clip ? [{ url: clip.url, cache: clip.kind === 'platform' ? COMMUNITY_CACHE : BUNDLED_CACHE }] : [];
    }),
  );
}

/** How many of the wanted recordings are already stored on this device (precached ones included). */
export async function countSaved(wanted: Wanted[], store: CacheStorage = caches): Promise<number> {
  const found = await Promise.all(wanted.map(async (w) => Boolean(await store.match(w.url))));
  return found.filter(Boolean).length;
}

/** Fetch and store every wanted recording that is not saved yet, a few at a time. Failed cache lookups and downloads are counted per file and can be retried. */
export async function downloadAll(
  wanted: Wanted[],
  onProgress: (p: Progress) => void,
  { fetcher = fetch, store = caches, parallel = 8 }: { fetcher?: typeof fetch; store?: CacheStorage; parallel?: number } = {},
): Promise<Progress> {
  const todo: Wanted[] = [];
  let saved = 0, failed = 0;
  for (const w of wanted) {
    try {
      if (await store.match(w.url)) saved++;
      else todo.push(w);
    } catch {
      failed++;
    }
  }
  const p: Progress = { done: saved, total: wanted.length, bytes: 0, failed };
  onProgress({ ...p });
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const w = todo[next++];
      try {
        const response = await fetcher(w.url);
        if (!response.ok) throw new Error(String(response.status));
        const blob = await response.blob();
        await (await store.open(w.cache)).put(w.url, new Response(blob, { headers: response.headers }));
        p.bytes += blob.size;
        p.done++;
      } catch {
        p.failed++;
      }
      onProgress({ ...p });
    }
  };
  await Promise.all(Array.from({ length: parallel }, worker));
  return p;
}

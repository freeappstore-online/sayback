import { conversationLines, loadPack, type Playable } from '../data/packLoader';
import { clipsFor, type SetTakes } from './clips';

/** Cache of the bundled recordings that are not precached (filled on demand and by "Download all for offline"). */
export const BUNDLED_CACHE = 'sayback-audio-v1';
/** Cache of the platform recordings; the same name the service worker's runtime route uses. */
export const COMMUNITY_CACHE = 'sayback-community-audio-v1';

export type Wanted = { url: string; cache: string };
export type Progress = { done: number; total: number; bytes: number; failed: number };

/** Local cache scans should be quick; one stalled cache request must not hold the whole settings page. */
export const CACHE_SCAN_TIMEOUT_MS = 5000;
/** One recording's fetch, body and cache write share a deadline, so a stalled server can be retried. */
export const RECORDING_TIMEOUT_MS = 30_000;

function abortIfNeeded(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Offline download cancelled', 'AbortError');
}

/** Cache APIs cannot be aborted, but late results must not start another operation or report progress. */
async function bounded<T>(work: (signal: AbortSignal) => Promise<T>, ms: number, parent?: AbortSignal): Promise<T> {
  abortIfNeeded(parent);
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel!: () => void;
  try {
    return await Promise.race([
      Promise.resolve().then(() => { abortIfNeeded(controller.signal); return work(controller.signal); }),
      new Promise<never>((_resolve, reject) => {
        cancel = () => { controller.abort(); reject(new DOMException('Offline download cancelled', 'AbortError')); };
        parent?.addEventListener('abort', cancel, { once: true });
        timer = setTimeout(() => {
          controller.abort();
          reject(new DOMException('Offline operation timed out', 'TimeoutError'));
        }, ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener('abort', cancel);
  }
}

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
export async function countSaved(wanted: Wanted[], store: CacheStorage = caches, signal?: AbortSignal): Promise<number> {
  return bounded(async (current) => {
    const found = await Promise.all(wanted.map(async (w) => Boolean(await store.match(w.url))));
    abortIfNeeded(current);
    return found.filter(Boolean).length;
  }, CACHE_SCAN_TIMEOUT_MS, signal);
}

/** Fetch and store every wanted recording that is not saved yet, a few at a time. Failed cache lookups and downloads are counted per file and can be retried. */
export async function downloadAll(
  wanted: Wanted[],
  onProgress: (p: Progress) => void,
  { fetcher = fetch, store = caches, parallel = 8, signal }: { fetcher?: typeof fetch; store?: CacheStorage; parallel?: number; signal?: AbortSignal } = {},
): Promise<Progress> {
  // Bound the entire scan, rather than adding a timeout for every item in a large pack.
  const { todo, saved, failed } = await bounded(async (current) => {
    const states = await Promise.all(wanted.map(async (w) => {
      try {
        abortIfNeeded(current);
        const cached = await store.match(w.url);
        abortIfNeeded(current);
        return cached ? 'saved' : 'missing';
      } catch {
        abortIfNeeded(current);
        return 'failed';
      }
    }));
    abortIfNeeded(current);
    return {
      todo: wanted.filter((_, i) => states[i] === 'missing'),
      saved: states.filter((state) => state === 'saved').length,
      failed: states.filter((state) => state === 'failed').length,
    };
  }, CACHE_SCAN_TIMEOUT_MS, signal);
  const p: Progress = { done: saved, total: wanted.length, bytes: 0, failed };
  abortIfNeeded(signal);
  onProgress({ ...p });
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      abortIfNeeded(signal);
      const w = todo[next++];
      try {
        const bytes = await bounded(async (current) => {
          const response = await fetcher(w.url, { signal: current });
          abortIfNeeded(current);
          if (!response.ok) throw new Error(String(response.status));
          const blob = await response.blob();
          abortIfNeeded(current);
          const cache = await store.open(w.cache);
          abortIfNeeded(current);
          // An already-started native put cannot be cancelled. A retry will find that file if it finishes late.
          await cache.put(w.url, new Response(blob, { headers: response.headers }));
          abortIfNeeded(current);
          return blob.size;
        }, RECORDING_TIMEOUT_MS, signal);
        abortIfNeeded(signal);
        p.bytes += bytes;
        p.done++;
      } catch {
        abortIfNeeded(signal);
        p.failed++;
      }
      abortIfNeeded(signal);
      onProgress({ ...p });
    }
  };
  await Promise.all(Array.from({ length: parallel }, worker));
  return p;
}

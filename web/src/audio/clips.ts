import config from './config.json';
import { clipKey } from './phraseJobs.mjs';
import { conversationLines, isOwnId, loadPack } from '../data/packLoader';

export type Lang = 'en' | 'zh';
/** One platform job set (docs/audio-generation.md). Within a language, `config.sets` lists them best first. */
export type AudioSet = { id: string; language: string; label: string; communitySet: string };
/** A recording to try: a platform artifact or the bundled file. */
export type Clip = { url: string; kind: 'platform' | 'bundled'; label: string };
/** What is playing, shown on the card (sayback#25). */
export type ClipSource = { kind: Clip['kind'] | 'browser'; label: string };
/** Verified platform recordings of one set, by job key (`hello-zh`), to their absolute URL. */
export type Takes = Map<string, string>;
/** Each set's takes, by set id. */
export type SetTakes = Map<string, Takes>;

export const API = 'https://api.freeappstore.online';
const APP = 'sayback';
const SETS: AudioSet[] = config.sets;
/** Ids of the conversation lines: only the platform records them. */
const lineIds = new Set(conversationLines().map((l) => l.id));

/** The bundled recording. The one place that names the bundled folder and file format. */
export function bundledUrl(id: string, lang: Lang): string {
  return `/audio/en-zh-v1/${id}-${lang}.m4a`;
}

/**
 * The recordings to try for one clip, in order (sayback#25): the platform sets of that language best first, where
 * the set has the recording, then the bundled file. The player speaks the text with the browser's voice when none
 * of them plays. Own phrases have none, so they go straight to the browser voice.
 */
export function clipsFor(id: string, lang: Lang, takes: SetTakes, sets: AudioSet[] = SETS): Clip[] {
  // The learner's own phrases (sayback#26) have no recording, and none can be requested for private text: no lookup, no 404.
  if (isOwnId(id)) return [];
  const key = clipKey(id, lang);
  const platform = sets.flatMap((set): Clip[] => {
    const url = set.language === lang ? takes.get(set.id)?.get(key) : undefined;
    return url ? [{ url, kind: 'platform', label: `${set.label} (platform)` }] : [];
  });
  // Conversation lines (sayback#22) have no bundled file: asking for one would be a 404.
  return lineIds.has(id) ? platform : [...platform, { url: bundledUrl(id, lang), kind: 'bundled', label: 'bundled recording' }];
}

/** Manifest URL of each set that has a platform set id. */
export function manifestUrls(sets: AudioSet[] = SETS): { id: string; url: string }[] {
  return sets
    .filter((set) => set.communitySet)
    .map((set) => ({ id: set.id, url: `${API}/v1/apps/${APP}/generation/sets/${encodeURIComponent(set.communitySet)}/manifest` }));
}

/** Key to URL for every artifact of a platform manifest; entries without a key or url are ignored. */
export function takesFromManifest(raw: unknown, into: Takes = new Map()): Takes {
  const artifacts = (raw as { artifacts?: unknown } | null)?.artifacts;
  if (!Array.isArray(artifacts)) return into;
  for (const artifact of artifacts as Array<{ key?: unknown; url?: unknown }>) {
    if (typeof artifact?.key === 'string' && typeof artifact.url === 'string') {
      into.set(artifact.key, new URL(artifact.url, API).href);
    }
  }
  return into;
}

/** Fetch every set's manifest. A set that fails to load has no takes, so its clips fall back. */
export async function loadTakes(fetcher: typeof fetch = fetch, manifests = manifestUrls()): Promise<SetTakes> {
  const takes: SetTakes = new Map();
  await Promise.all(
    manifests.map(async ({ id, url }) => {
      try {
        const response = await fetcher(url);
        if (response.ok) takes.set(id, takesFromManifest(await response.json()));
      } catch {
        // offline and never cached: the next recording in the chain plays
      }
    }),
  );
  return takes;
}

/** Job keys (`hello-zh`) of the core entries: the ones precached with the app, so the only ones warmed on load. */
export const coreKeys: Set<string> = new Set(
  loadPack().entries.filter((e) => e.core).flatMap((e) => (['en', 'zh'] as const).map((lang) => clipKey(e.id, lang))),
);

/** Fetch the platform recordings of the core entries once so the service worker caches them for offline use. */
export async function warmTakes(takes: SetTakes, only: Set<string> = coreKeys, fetcher: typeof fetch = fetch): Promise<void> {
  const urls = [...takes.values()].flatMap((set) => [...set].filter(([key]) => only.has(key)).map(([, url]) => url));
  await Promise.all(urls.map((url) => fetcher(url).catch(() => undefined)));
}

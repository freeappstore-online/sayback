import config from './config.json';
import { clipKey } from './phraseJobs.mjs';
import { loadPack } from '../data/packLoader';

export type Lang = 'en' | 'zh';
export type ClipSource = 'community' | 'bundled';
export type Clip = { url: string; source: ClipSource };
/** Verified platform recordings by job key (`hello-zh`) to their absolute URL. */
export type Takes = Map<string, string>;

export const API = 'https://api.freeappstore.online';
const APP = 'sayback';

/** The bundled recording. The one place that names the bundled folder and file format. */
export function bundledUrl(id: string, lang: Lang): string {
  return `/audio/en-zh-v1/${id}-${lang}.m4a`;
}

/** The platform recording when its manifest has one, otherwise the bundled one. */
export function resolveClip(id: string, lang: Lang, takes: Takes): Clip {
  const url = takes.get(clipKey(id, lang));
  return url ? { url, source: 'community' } : { url: bundledUrl(id, lang), source: 'bundled' };
}

/** Manifest URL of each language's job set; languages without a recorded set id are left out. */
export function manifestUrls(sets: Record<string, { communitySet: string }> = config.sets): string[] {
  return Object.values(sets)
    .filter((set) => set.communitySet)
    .map((set) => `${API}/v1/apps/${APP}/generation/sets/${encodeURIComponent(set.communitySet)}/manifest`);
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

/** Fetch every set's manifest. A set that fails to load leaves its clips on the bundled recordings. */
export async function loadTakes(fetcher: typeof fetch = fetch, urls: string[] = manifestUrls()): Promise<Takes> {
  const takes: Takes = new Map();
  await Promise.all(
    urls.map(async (url) => {
      try {
        const response = await fetcher(url);
        if (response.ok) takesFromManifest(await response.json(), takes);
      } catch {
        // offline and never cached: bundled recordings play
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
export async function warmTakes(takes: Takes, only: Set<string> = coreKeys, fetcher: typeof fetch = fetch): Promise<void> {
  await Promise.all([...takes].filter(([key]) => only.has(key)).map(([, url]) => fetcher(url).catch(() => undefined)));
}

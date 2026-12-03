import config from './config.json';
import humanManifest from './human.json';
import { clipKey } from './phraseJobs.mjs';
import { loadPack } from '../data/packLoader';
import bundledIds from './bundled.json';

export type Lang = 'en' | 'zh';
/** One platform job set (docs/audio-generation.md). Within a language, `config.sets` lists them best first. */
export type AudioSet = { id: string; language: string; label: string; communitySet: string };
/** Provenance of one human recording, from `human.json` (written by scripts/human-audio.mjs, sayback#23). */
export type Human = { speaker: string; licence: string; sourceUrl: string };
/** What the card shows to credit a human recording: the manifest entry plus the source's name and the licence's page. */
export type Credit = Human & { source: string; licenceUrl: string };
/** A recording to try: a platform artifact, a human recording or the bundled file. `chip` is its short name on the card; `source` is its Audio filter source (a set id, `human` or `bundled`). */
export type Clip = { url: string; kind: 'platform' | 'human' | 'bundled'; source: string; label: string; chip: string; human?: Credit };
/** What is playing, shown on the card (sayback#25). */
export type ClipSource = { kind: Clip['kind'] | 'browser'; label: string };
/** Verified platform recordings of one set, by job key (`hello-zh`), to their absolute URL. */
export type Takes = Map<string, string>;
/** Each set's takes, by set id. */
export type SetTakes = Map<string, Takes>;

export const API = 'https://api.freeappstore.online';
const APP = 'sayback';
const SETS: AudioSet[] = config.sets;
/** Ids of the entries with a bundled recording in both languages. Frozen: audio is never rendered locally any more (#24, #30). */
const bundled = new Set<string>(bundledIds);
const HUMAN: Record<string, Human> = humanManifest;

/** The bundled recording. The one place that names the bundled folder and file format. */
export function bundledUrl(id: string, lang: Lang): string {
  return `/audio/en-zh-v1/${id}-${lang}.m4a`;
}

/** The human recording of a clip. The one place that names its folder (files are written by scripts/human-audio.mjs). */
export function humanUrl(key: string): string {
  return `/audio/human/${key}.m4a`;
}

/** The licence's own page (`CC BY-SA 4.0`, `CC0`), for the credit link. */
export function licenceUrl(licence: string): string {
  const m = /^(CC0|CC BY-SA|CC BY)(?: (\d+(?:\.\d+)?))?/.exec(licence);
  if (!m) return '';
  if (m[1] === 'CC0') return 'https://creativecommons.org/publicdomain/zero/1.0/';
  return `https://creativecommons.org/licenses/${m[1] === 'CC BY' ? 'by' : 'by-sa'}/${m[2] ?? '4.0'}/`;
}

/** Where a human recording comes from, by its page's host. */
export function sourceName(sourceUrl: string): string {
  const host = new URL(sourceUrl).hostname;
  return host.endsWith('tatoeba.org') ? 'Tatoeba' : 'Lingua Libre on Wikimedia Commons';
}

/**
 * The recordings to try for one clip, in order (sayback#25, #23): the platform sets of that language best first, where
 * the set has the recording, then a human recording, then the bundled file where there is one. The player speaks the
 * text with the browser's voice when none of them plays: own phrases and conversation lines have no bundled file, and
 * until the platform has generated them, nothing else either.
 */
export function clipsFor(id: string, lang: Lang, takes: SetTakes, sets: AudioSet[] = SETS, humans: Record<string, Human> = HUMAN): Clip[] {
  const key = clipKey(id, lang);
  const platform = sets.flatMap((set): Clip[] => {
    const url = set.language === lang ? takes.get(set.id)?.get(key) : undefined;
    return url ? [{ url, kind: 'platform', source: set.id, label: `${set.label} (platform)`, chip: set.label }] : [];
  });
  const human = humans[key];
  const person: Clip[] = human
    ? [{ url: humanUrl(key), kind: 'human', source: 'human', label: `human recording by ${human.speaker}`, chip: `Human · ${human.speaker}`, human: { ...human, source: sourceName(human.sourceUrl), licenceUrl: licenceUrl(human.licence) } }]
    : [];
  const bundledClip: Clip[] = bundled.has(id) ? [{ url: bundledUrl(id, lang), kind: 'bundled', source: 'bundled', label: 'bundled recording', chip: 'Bundled' }] : [];
  return [...platform, ...person, ...bundledClip];
}

/**
 * The Audio filter's sources (sayback#33): each platform set, human recordings, the bundled files and the browser voice.
 * Any number can be selected; none selected is every source.
 */
export function audioSources(sets: AudioSet[] = SETS): { id: string; label: string }[] {
  return [
    ...sets.map((set) => ({ id: set.id, label: `${set.language.toUpperCase()} · ${set.label}` })),
    { id: 'human', label: 'Human' },
    { id: 'bundled', label: 'Bundled' },
    { id: 'browser', label: 'Browser voice' },
  ];
}
/** The sources that may play: the selection, without the browser voice when only recordings may play (sayback#45). */
export function playableSources(selected: string[], recordedOnly: boolean, sets: AudioSet[] = SETS): string[] {
  if (!recordedOnly) return selected;
  const recorded = selected.filter((s) => s !== 'browser');
  return recorded.length ? recorded : audioSources(sets).map((s) => s.id).filter((s) => s !== 'browser');
}
/** The clips from the selected sources, in fallback order. */
export function allowedClips(clips: Clip[], sources: string[]): Clip[] {
  return sources.length ? clips.filter((c) => sources.includes(c.source)) : clips;
}
/** Whether the browser voice may play. */
export const browserAllowed = (sources: string[]) => !sources.length || sources.includes('browser');
/** Whether an entry passes the Audio filter: both languages have a recording from a selected source, or the browser voice is selected. */
export function matchesAudio(id: string, sources: string[], takes: SetTakes, sets: AudioSet[] = SETS): boolean {
  return browserAllowed(sources) || (['en', 'zh'] as const).every((lang) => allowedClips(clipsFor(id, lang, takes, sets), sources).length > 0);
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

import { expect, test, vi } from 'vitest';
import { loadPack } from '../data/packLoader';
import humanManifest from './human.json';
import { audioSources, playableSources, bundledUrl, clipsFor, humanUrl, licenceUrl, matchesAudio, loadTakes, manifestUrls, takesFromManifest, warmTakes, needsPlatformTakes, MANIFEST_TIMEOUT_MS, type AudioSet, type Human } from './clips';

const manifest = {
  artifacts: [
    { key: 'hello-zh', url: 'https://api.freeappstore.online/v1/apps/sayback/generation/artifacts/job1?v=abc' },
    { key: 'goodbye-en', url: '/v1/apps/sayback/generation/artifacts/job2?v=def' },
    { key: 'no-url' },
    { url: 'https://example.test/no-key' },
  ],
};

test('own phrases have no recordings to try', () => {
  expect(clipsFor('own_abc', 'zh', new Map())).toEqual([]);
});

test('manifest artifacts become absolute URLs by job key', () => {
  const takes = takesFromManifest(manifest);
  expect([...takes.keys()]).toEqual(['hello-zh', 'goodbye-en']);
  expect(takes.get('goodbye-en')).toBe('https://api.freeappstore.online/v1/apps/sayback/generation/artifacts/job2?v=def');
  expect(takesFromManifest({}).size).toBe(0);
  expect(takesFromManifest(null).size).toBe(0);
});

const sets: AudioSet[] = [
  { id: 'zh-best', language: 'zh', label: 'Best', communitySet: 'set-1' },
  { id: 'zh-lower', language: 'zh', label: 'Lower', communitySet: 'set-2' },
  { id: 'en-best', language: 'en', label: 'English', communitySet: '' },
];

test('tries the platform sets of the language best first, then the bundled recording', () => {
  const takes = new Map([
    ['zh-best', takesFromManifest({ artifacts: [{ key: 'hello-zh', url: '/a/best' }] })],
    ['zh-lower', takesFromManifest({ artifacts: [{ key: 'hello-zh', url: '/a/lower' }, { key: 'goodbye-zh', url: '/a/bye' }] })],
  ]);
  expect(clipsFor('hello', 'zh', takes, sets, {})).toEqual([
    { url: 'https://api.freeappstore.online/a/best', kind: 'platform', source: 'zh-best', label: 'Best (platform)', chip: 'Best' },
    { url: 'https://api.freeappstore.online/a/lower', kind: 'platform', source: 'zh-lower', label: 'Lower (platform)', chip: 'Lower' },
    { url: bundledUrl('hello', 'zh'), kind: 'bundled', source: 'bundled', label: 'bundled recording', chip: 'Bundled' },
  ]);
  expect(clipsFor('goodbye', 'zh', takes, sets, {}).map((c) => c.label)).toEqual(['Lower (platform)', 'bundled recording']);
  expect(clipsFor('hello', 'en', takes, sets, {})).toEqual([{ url: bundledUrl('hello', 'en'), kind: 'bundled', source: 'bundled', label: 'bundled recording', chip: 'Bundled' }]);
  expect(bundledUrl('hello', 'en')).toBe('/audio/en-zh-v1/hello-en.m4a');
});

test('a conversation line has no bundled recording to ask for', () => {
  const [line] = loadPack().conversations[0].lines;
  const takes = new Map([['zh-best', takesFromManifest({ artifacts: [{ key: `${line.id}-zh`, url: '/a/line' }] })]]);
  expect(clipsFor(line.id, 'zh', takes, sets, {}).map((c) => c.kind)).toEqual(['platform']);
  expect(clipsFor(line.id, 'en', takes, sets, {})).toEqual([]);
});

test('an entry without a bundled file offers only its platform recordings', () => {
  const takes = new Map([['zh-best', takesFromManifest({ artifacts: [{ key: 'new-entry-zh', url: '/a/new' }] })]]);
  expect(clipsFor('new-entry', 'zh', takes, sets, {}).map((c) => c.kind)).toEqual(['platform']);
  expect(clipsFor('new-entry', 'en', takes, sets, {})).toEqual([]);
});

// sayback#33: an entry passes when both languages have a recording from a selected source.
test('the Audio filter keeps entries with a selected source in both languages', () => {
  const both = new Map([['zh-best', takesFromManifest({ artifacts: [{ key: 'hello-zh', url: '/z' }, { key: 'line-zh', url: '/l' }] })], ['en-best', takesFromManifest({ artifacts: [{ key: 'hello-en', url: '/e' }] })]]);
  const pass = (sources: string[]) => ['hello', 'goodbye', 'line', 'own_x'].filter((id) => matchesAudio(id, sources, both, sets));
  expect(pass(['en-best', 'zh-best'])).toEqual(['hello']);
  expect(pass(['en-best', 'zh-lower'])).toEqual([]);
  expect(pass(['bundled'])).toEqual(['hello', 'goodbye']);
  expect(pass(['zh-best', 'bundled'])).toEqual(['hello', 'goodbye']);
  expect(pass(['browser'])).toHaveLength(4);
  expect(pass([])).toHaveLength(4);
});

// sayback#45: only recordings play, never the browser voice.
test('only recorded audio drops the browser voice from the sources', () => {
  expect(playableSources([], false, sets)).toEqual([]);
  expect(playableSources(['browser', 'human'], false, sets)).toEqual(['browser', 'human']);
  expect(playableSources(['browser', 'human'], true, sets)).toEqual(['human']);
  const recorded = ['zh-best', 'zh-lower', 'en-best', 'human', 'bundled'];
  expect(playableSources([], true, sets)).toEqual(recorded);
  expect(playableSources(['browser'], true, sets)).toEqual(recorded);
  const both = new Map([['zh-best', takesFromManifest({ artifacts: [{ key: 'line-zh', url: '/l' }] })]]);
  expect(['hello', 'line', 'own_x'].filter((id) => matchesAudio(id, playableSources([], true, sets), both, sets))).toEqual(['hello']);
});

test('the sources list each set, then human, bundled and the browser voice', () => {
  expect(audioSources(sets).map((s) => s.label)).toEqual(['ZH · Best', 'ZH · Lower', 'EN · English', 'Human', 'Bundled', 'Browser voice']);
});

test('only sets with a platform set id have a manifest URL', () => {
  expect(manifestUrls(sets)).toEqual([
    { id: 'zh-best', url: 'https://api.freeappstore.online/v1/apps/sayback/generation/sets/set-1/manifest' },
    { id: 'zh-lower', url: 'https://api.freeappstore.online/v1/apps/sayback/generation/sets/set-2/manifest' },
  ]);
});

test('a manifest that cannot be fetched leaves no platform recordings', async () => {
  const fetcher = vi.fn().mockRejectedValue(new Error('offline'));
  expect((await loadTakes(fetcher as unknown as typeof fetch, [{ id: 'a', url: 'https://x.test/manifest' }])).size).toBe(0);
});

test('local recordings and browser speech do not wait for platform manifests', () => {
  for (const sources of [[], ['human'], ['bundled'], ['human', 'bundled'], ['browser'], ['zh-best', 'browser']]) {
    expect(needsPlatformTakes(sources, sets), sources.join(',')).toBe(false);
  }
  expect(needsPlatformTakes(['zh-best'], sets)).toBe(true);
  expect(needsPlatformTakes(['zh-best', 'bundled'], sets)).toBe(true);
});

test('a stalled manifest is aborted without losing completed sources or accepting late results', async () => {
  vi.useFakeTimers();
  let finishLate!: (response: Response) => void;
  let stalledSignal: AbortSignal | null | undefined;
  const fetcher: typeof fetch = async (url, options) => {
    if (url === 'https://x.test/slow') {
      stalledSignal = options?.signal;
      return new Promise<Response>((resolve) => { finishLate = resolve; });
    }
    return Response.json({ artifacts: [{ key: 'hello-en', url: '/complete' }] });
  };
  try {
    const loading = loadTakes(fetcher, [{ id: 'slow', url: 'https://x.test/slow' }, { id: 'fast', url: 'https://x.test/fast' }]);
    await vi.advanceTimersByTimeAsync(MANIFEST_TIMEOUT_MS);
    const takes = await loading;
    expect(stalledSignal?.aborted).toBe(true);
    expect([...takes.keys()]).toEqual(['fast']);
    expect(takes.get('fast')?.get('hello-en')).toBe('https://api.freeappstore.online/complete');
    finishLate(Response.json({ artifacts: [{ key: 'hello-en', url: '/late' }] }));
    await Promise.resolve();
    expect(takes.has('slow')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});

test('the manifest deadline also covers a response body that stalls after its headers', async () => {
  vi.useFakeTimers();
  try {
    const fetcher = vi.fn(async () => ({ ok: true, json: () => new Promise(() => {}) })) as unknown as typeof fetch;
    const loading = loadTakes(fetcher, [{ id: 'a', url: 'https://x.test/body' }]);
    await vi.advanceTimersByTimeAsync(MANIFEST_TIMEOUT_MS);
    expect((await loading).size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});

test('verified repairs replace matching takes for the same voice and survive a missing primary manifest', async () => {
  const url = 'https://x.test/primary';
  const repairUrl = 'https://x.test/repair';
  const latestUrl = 'https://x.test/latest';
  const manifests = [{ id: 'a', url, repairUrls: [repairUrl, latestUrl] }];
  const fetcher: typeof fetch = async (request) => {
    const artifacts = request === latestUrl
      ? [{ key: 'example-en', url: '/latest' }]
      : request === repairUrl
        ? [{ key: 'example-en', url: '/new' }]
        : [{ key: 'example-en', url: '/old' }, { key: 'another-en', url: '/another' }];
    return Response.json({ artifacts });
  };
  const takes = await loadTakes(fetcher, manifests);
  const expectedRepair = 'https://api.freeappstore.online/latest';
  expect(takes.get('a')).toEqual(new Map([
    ['example-en', expectedRepair],
    ['another-en', 'https://api.freeappstore.online/another'],
  ]));
  const offlinePrimary: typeof fetch = (request) =>
    request === url ? Promise.reject(new Error('offline')) : fetcher(request);
  expect((await loadTakes(offlinePrimary, manifests)).get('a')?.get('example-en')).toBe(expectedRepair);
  const offlineRepair: typeof fetch = (request) =>
    request === repairUrl || request === latestUrl ? Promise.reject(new Error('offline')) : fetcher(request);
  expect((await loadTakes(offlineRepair, manifests)).get('a')?.get('example-en')).toBe('https://api.freeappstore.online/old');
  const skipped = [{ ...manifests[0], skipPrimaryKeys: ['example-en'] }];
  expect((await loadTakes(offlineRepair, skipped)).get('a')?.has('example-en')).toBe(false);
  expect((await loadTakes(fetcher, skipped)).get('a')?.get('example-en')).toBe(expectedRepair);
});

test('loads the manifest, and warming fetches each wanted recording once', async () => {
  const fetcher = vi.fn(async (url: string) =>
    url.endsWith('/manifest') ? new Response(JSON.stringify(manifest)) : new Response('audio'),
  );
  const takes = await loadTakes(fetcher as unknown as typeof fetch, [{ id: 'a', url: 'https://x.test/manifest' }]);
  expect(takes.get('a')?.size).toBe(2);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await warmTakes(takes, new Set(['hello-zh', 'goodbye-en']), fetcher as unknown as typeof fetch);
  expect(fetcher).toHaveBeenCalledTimes(3);
});

const person: Human = { speaker: 'Speaker1', licence: 'CC BY-SA 4.0', sourceUrl: 'https://commons.wikimedia.org/wiki/File:x.wav' };

test('a human recording comes after the platform ones and before the bundled file (sayback#23)', () => {
  const takes = new Map([['zh-best', takesFromManifest({ artifacts: [{ key: 'hello-zh', url: '/a/best' }] })]]);
  const clips = clipsFor('hello', 'zh', takes, sets, { 'hello-zh': person });
  expect(clips.map((c) => [c.kind, c.chip])).toEqual([['platform', 'Best'], ['human', 'Human · Speaker1'], ['bundled', 'Bundled']]);
  expect(clips[1]).toMatchObject({ url: '/audio/human/hello-zh.m4a', label: 'human recording by Speaker1', human: { ...person, source: 'Lingua Libre on Wikimedia Commons', licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' } });
  // The other language has no human recording.
  expect(clipsFor('hello', 'en', takes, sets, { 'hello-zh': person }).map((c) => c.kind)).toEqual(['bundled']);
});

test('a conversation line has only its human recording when the platform has none', () => {
  const [line] = loadPack().conversations[0].lines;
  expect(clipsFor(line.id, 'zh', new Map(), sets, { [`${line.id}-zh`]: person }).map((c) => c.kind)).toEqual(['human']);
});

test('every human recording in the manifest is licensed for redistribution, attributed and in the pack', async () => {
  const { existsSync } = await import('node:fs');
  const keys = new Set(loadPack().entries.flatMap((e) => (['en', 'zh'] as const).map((l) => `${e.id}-${l}`)));
  for (const l of loadPack().conversations.flatMap((c) => c.lines)) for (const lang of ['en', 'zh']) keys.add(`${l.id}-${lang}`);
  for (const [key, h] of Object.entries(humanManifest as Record<string, Human>)) {
    expect(keys.has(key), key).toBe(true);
    expect(licenceUrl(h.licence), key).toMatch(/^https:\/\/creativecommons\.org\//);
    expect(existsSync(new URL(`../../public${humanUrl(key)}`, import.meta.url)), key).toBe(true);
    expect(h.licence, key).toMatch(/^(CC0|CC BY|CC BY-SA)\b/);
    expect(h.licence, key).not.toMatch(/NC|ND/);
    expect(h.speaker, key).toBeTruthy();
    expect(h.sourceUrl, key).toMatch(/^https:\/\//);
  }
});

test('a human recording passes the Human source, not a model one', () => {
  const id = Object.keys(humanManifest).map((k) => k.slice(0, -3)).find((i) => `${i}-en` in humanManifest && `${i}-zh` in humanManifest)!;
  expect(matchesAudio(id, ['human'], new Map(), sets)).toBe(true);
  expect(matchesAudio(id, ['zh-best', 'en-best'], new Map(), sets)).toBe(false);
});

test('the licence link points to the licence the manifest names', () => {
  expect(licenceUrl('CC0')).toBe('https://creativecommons.org/publicdomain/zero/1.0/');
  expect(licenceUrl('CC BY 4.0')).toBe('https://creativecommons.org/licenses/by/4.0/');
  expect(licenceUrl('CC BY-SA 3.0')).toBe('https://creativecommons.org/licenses/by-sa/3.0/');
  expect(licenceUrl('GFDL')).toBe('');
});

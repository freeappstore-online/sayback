import { expect, test, vi } from 'vitest';
import { loadPack } from '../data/packLoader';
import { audioLevel, bundledUrl, clipsFor, matchesAudio, loadTakes, manifestUrls, takesFromManifest, warmTakes, type AudioSet } from './clips';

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
  expect(clipsFor('hello', 'zh', takes, sets)).toEqual([
    { url: 'https://api.freeappstore.online/a/best', kind: 'platform', label: 'Best (platform)' },
    { url: 'https://api.freeappstore.online/a/lower', kind: 'platform', label: 'Lower (platform)' },
    { url: bundledUrl('hello', 'zh'), kind: 'bundled', label: 'bundled recording' },
  ]);
  expect(clipsFor('goodbye', 'zh', takes, sets).map((c) => c.label)).toEqual(['Lower (platform)', 'bundled recording']);
  expect(clipsFor('hello', 'en', takes, sets)).toEqual([{ url: bundledUrl('hello', 'en'), kind: 'bundled', label: 'bundled recording' }]);
  expect(bundledUrl('hello', 'en')).toBe('/audio/en-zh-v1/hello-en.m4a');
});

test('a conversation line has no bundled recording to ask for', () => {
  const [line] = loadPack().conversations[0].lines;
  const takes = new Map([['zh-best', takesFromManifest({ artifacts: [{ key: `${line.id}-zh`, url: '/a/line' }] })]]);
  expect(clipsFor(line.id, 'zh', takes, sets).map((c) => c.kind)).toEqual(['platform']);
  expect(clipsFor(line.id, 'en', takes, sets)).toEqual([]);
});

test('an entry without a bundled file offers only its platform recordings', () => {
  const takes = new Map([['zh-best', takesFromManifest({ artifacts: [{ key: 'new-entry-zh', url: '/a/new' }] })]]);
  expect(clipsFor('new-entry', 'zh', takes, sets).map((c) => c.kind)).toEqual(['platform']);
  expect(clipsFor('new-entry', 'en', takes, sets)).toEqual([]);
});

// sayback#30: the Audio filter judges an entry by its weaker language.
test('audio levels and the Audio filter', () => {
  const both = new Map([['zh-best', takesFromManifest({ artifacts: [{ key: 'hello-zh', url: '/z' }, { key: 'line-zh', url: '/l' }] })], ['en-best', takesFromManifest({ artifacts: [{ key: 'hello-en', url: '/e' }] })]]);
  expect(audioLevel('hello', both, sets)).toBe('platform');
  expect(audioLevel('goodbye', both, sets)).toBe('recorded');
  expect(audioLevel('line', both, sets)).toBe('browser');
  expect(audioLevel('own_x', new Map(), sets)).toBe('browser');
  expect(['hello', 'goodbye', 'line'].filter((id) => matchesAudio(id, 'recorded', both, sets))).toEqual(['hello', 'goodbye']);
  expect(['hello', 'goodbye', 'line'].filter((id) => matchesAudio(id, 'platform', both, sets))).toEqual(['hello']);
  expect(['hello', 'goodbye', 'line'].filter((id) => matchesAudio(id, 'browser', both, sets))).toEqual(['line']);
  expect(['hello', 'goodbye', 'line'].filter((id) => matchesAudio(id, 'all', both, sets))).toHaveLength(3);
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

import { expect, test, vi } from 'vitest';
import { bundledUrl, loadTakes, manifestUrls, resolveClip, takesFromManifest, warmTakes } from './clips';

const manifest = {
  artifacts: [
    { key: 'hello-zh', url: 'https://api.freeappstore.online/v1/apps/sayback/generation/artifacts/job1?v=abc' },
    { key: 'goodbye-en', url: '/v1/apps/sayback/generation/artifacts/job2?v=def' },
    { key: 'no-url' },
    { url: 'https://example.test/no-key' },
  ],
};

test('manifest artifacts become absolute URLs by job key', () => {
  const takes = takesFromManifest(manifest);
  expect([...takes.keys()]).toEqual(['hello-zh', 'goodbye-en']);
  expect(takes.get('goodbye-en')).toBe('https://api.freeappstore.online/v1/apps/sayback/generation/artifacts/job2?v=def');
  expect(takesFromManifest({}).size).toBe(0);
  expect(takesFromManifest(null).size).toBe(0);
});

test('plays the platform recording when there is one, else the bundled one', () => {
  const takes = takesFromManifest(manifest);
  expect(resolveClip('hello', 'zh', takes)).toEqual({
    url: 'https://api.freeappstore.online/v1/apps/sayback/generation/artifacts/job1?v=abc',
    source: 'community',
  });
  expect(resolveClip('hello', 'en', takes)).toEqual({ url: bundledUrl('hello', 'en'), source: 'bundled' });
  expect(bundledUrl('hello', 'en')).toBe('/audio/en-zh-v1/hello-en.m4a');
});

test('only languages with a recorded set id have a manifest URL', () => {
  expect(manifestUrls({ en: { communitySet: '' }, zh: { communitySet: 'set-1' } })).toEqual([
    'https://api.freeappstore.online/v1/apps/sayback/generation/sets/set-1/manifest',
  ]);
});

test('a manifest that cannot be fetched leaves no platform recordings', async () => {
  const fetcher = vi.fn().mockRejectedValue(new Error('offline'));
  expect((await loadTakes(fetcher as unknown as typeof fetch, ['https://x.test/manifest'])).size).toBe(0);
});

test('loads the manifest, and warming fetches each wanted recording once', async () => {
  const fetcher = vi.fn(async (url: string) =>
    url.endsWith('/manifest') ? new Response(JSON.stringify(manifest)) : new Response('audio'),
  );
  const takes = await loadTakes(fetcher as unknown as typeof fetch, ['https://x.test/manifest']);
  expect(takes.size).toBe(2);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await warmTakes(takes, new Set(takes.keys()), fetcher as unknown as typeof fetch);
  expect(fetcher).toHaveBeenCalledTimes(3);
});

import { expect, test, vi } from 'vitest';
import { loadPack } from '../data/packLoader';
// These tests are about the platform and bundled recordings: no human ones.
vi.mock('./human.json', () => ({ default: {} }));
import { countSaved, downloadAll, wantedClips, BUNDLED_CACHE, COMMUNITY_CACHE } from './offline';

const entries = [
  { id: 'hello', en: 'A', zh: '一', pinyin: 'yī', topic: 't', difficulty: 'beginner', type: 'word' },
  { id: 'goodbye', en: 'B', zh: '二', pinyin: 'èr', topic: 't', difficulty: 'beginner', type: 'word' },
];

function fakeStore(saved: string[] = []) {
  const files = new Map<string, string>(saved.map((u) => [u, 'precache']));
  const store = {
    match: async (url: string) => (files.has(url) ? new Response('x') : undefined),
    open: async (name: string) => ({ put: async (url: string) => void files.set(url, name) }),
  } as unknown as CacheStorage;
  return { files, store };
}

test('wants the platform recording where there is one, else the bundled one', () => {
  const wanted = wantedClips(new Map([['zh-kokoro-yunxi', new Map([['hello-zh', 'https://api.test/x?v=1']])]]), entries);
  expect(wanted).toEqual([
    { url: '/audio/en-zh-v1/hello-en.m4a', cache: BUNDLED_CACHE },
    { url: 'https://api.test/x?v=1', cache: COMMUNITY_CACHE },
    { url: '/audio/en-zh-v1/goodbye-en.m4a', cache: BUNDLED_CACHE },
    { url: '/audio/en-zh-v1/goodbye-zh.m4a', cache: BUNDLED_CACHE },
  ]);
});

test('wants a conversation line only once the platform has recorded it', () => {
  const [line] = loadPack().conversations[0].lines;
  const lines = [{ id: line.id, en: line.en, zh: line.zh, pinyin: line.pinyin }];
  expect(wantedClips(new Map(), lines)).toEqual([]);
  expect(wantedClips(new Map([['zh-kokoro-yunxi', new Map([[`${line.id}-zh`, 'https://api.test/line?v=1']])]]), lines))
    .toEqual([{ url: 'https://api.test/line?v=1', cache: COMMUNITY_CACHE }]);
});

test('downloads only what is not saved, counts failures, and reports progress', async () => {
  const wanted = wantedClips(new Map(), entries);
  const { files, store } = fakeStore(['/audio/en-zh-v1/hello-en.m4a']);
  const fetcher = vi.fn(async (url: string) => (url.endsWith('goodbye-zh.m4a') ? new Response('', { status: 404 }) : new Response('1234')));
  const seen: number[] = [];
  const result = await downloadAll(wanted, (p) => seen.push(p.done), { fetcher: fetcher as unknown as typeof fetch, store });
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(result).toEqual({ done: 3, total: 4, bytes: 8, failed: 1 });
  expect(files.get('/audio/en-zh-v1/hello-zh.m4a')).toBe(BUNDLED_CACHE);
  expect(seen[0]).toBe(1);
  expect(await countSaved(wanted, store)).toBe(3);
});

test('a failed cache lookup is counted per file and a later retry can finish', async () => {
  const wanted = wantedClips(new Map(), entries);
  const { files, store } = fakeStore();
  const match = store.match.bind(store);
  let denied = true;
  store.match = (async (url: string) => {
    if (denied && url === wanted[0].url) throw new DOMException('Cache access refused', 'SecurityError');
    return match(url);
  }) as typeof store.match;
  const fetcher = vi.fn(async () => new Response('1234'));
  const first = await downloadAll(wanted, () => {}, { fetcher, store });
  expect(first).toEqual({ done: 3, total: 4, bytes: 12, failed: 1 });
  expect(files.has(wanted[0].url)).toBe(false);
  expect(fetcher).toHaveBeenCalledTimes(3);
  denied = false;
  expect(await downloadAll(wanted, () => {}, { fetcher, store })).toEqual({ done: 4, total: 4, bytes: 4, failed: 0 });
  expect(fetcher).toHaveBeenCalledTimes(4);
});

test('cache write failures leave recordings missing and a retry stores only those files', async () => {
  const wanted = wantedClips(new Map(), entries);
  const { store } = fakeStore();
  const open = store.open.bind(store);
  let denied = true;
  store.open = async (name) => {
    if (denied) throw new DOMException('Storage full', 'QuotaExceededError');
    return open(name);
  };
  const fetcher = vi.fn(async () => new Response('1234'));
  expect(await downloadAll(wanted, () => {}, { fetcher, store })).toEqual({ done: 0, total: 4, bytes: 0, failed: 4 });
  expect(await countSaved(wanted, store)).toBe(0);
  denied = false;
  expect(await downloadAll(wanted, () => {}, { fetcher, store })).toEqual({ done: 4, total: 4, bytes: 16, failed: 0 });
  expect(await countSaved(wanted, store)).toBe(4);
});

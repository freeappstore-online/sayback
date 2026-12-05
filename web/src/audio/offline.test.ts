import { expect, test, vi } from 'vitest';
import { loadPack } from '../data/packLoader';
// These tests are about the platform and bundled recordings: no human ones.
vi.mock('./human.json', () => ({ default: {} }));
import { countSaved, downloadAll, wantedClips, BUNDLED_CACHE, COMMUNITY_CACHE, CACHE_SCAN_TIMEOUT_MS, RECORDING_TIMEOUT_MS } from './offline';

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

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

test('a stalled recording fetch times out, ignores late results and can be retried', async () => {
  vi.useFakeTimers();
  try {
    const wanted = wantedClips(new Map(), entries).slice(0, 1);
    const { files, store } = fakeStore();
    const response = deferred<Response>();
    let signal: AbortSignal | undefined;
    const progress = vi.fn();
    const fetcher = vi.fn((_url: RequestInfo | URL, options?: RequestInit) => { signal = options?.signal as AbortSignal; return response.promise; });
    const pending = downloadAll(wanted, progress, { store, fetcher: fetcher as typeof fetch });
    await vi.advanceTimersByTimeAsync(RECORDING_TIMEOUT_MS + 1);
    expect(signal?.aborted).toBe(true);
    expect(await pending).toEqual({ done: 0, total: 1, bytes: 0, failed: 1 });
    const updates = progress.mock.calls.length;
    response.resolve(new Response('late recording'));
    await vi.advanceTimersByTimeAsync(0);
    expect(files.size).toBe(0);
    expect(progress).toHaveBeenCalledTimes(updates);
    expect(await downloadAll(wanted, progress, { store, fetcher: vi.fn(async () => new Response('ok')) }))
      .toEqual({ done: 1, total: 1, bytes: 2, failed: 0 });
  } finally { vi.useRealTimers(); }
});

test('the recording deadline includes its response body and a late body cannot start a cache write', async () => {
  vi.useFakeTimers();
  try {
    const wanted = wantedClips(new Map(), entries).slice(0, 1);
    const { files, store } = fakeStore();
    const body = deferred<Blob>();
    const response = new Response('placeholder');
    vi.spyOn(response, 'blob').mockReturnValue(body.promise);
    const pending = downloadAll(wanted, () => {}, { store, fetcher: vi.fn(async () => response) });
    await vi.advanceTimersByTimeAsync(RECORDING_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ done: 0, total: 1, bytes: 0, failed: 1 });
    body.resolve(new Blob(['late']));
    await vi.advanceTimersByTimeAsync(0);
    expect(files.size).toBe(0);
  } finally { vi.useRealTimers(); }
});

test('stalled cache scans have one deadline for the whole pack and do not start downloads later', async () => {
  vi.useFakeTimers();
  try {
    const wanted = wantedClips(new Map(), entries);
    const matches = deferred<Response | undefined>();
    const { store } = fakeStore();
    store.match = vi.fn(() => matches.promise) as typeof store.match;
    const fetcher = vi.fn(async () => new Response('should not fetch'));
    const progress = vi.fn();
    const checking = expect(countSaved(wanted, store)).rejects.toMatchObject({ name: 'TimeoutError' });
    const downloading = expect(downloadAll(wanted, progress, { store, fetcher })).rejects.toMatchObject({ name: 'TimeoutError' });
    await vi.advanceTimersByTimeAsync(CACHE_SCAN_TIMEOUT_MS + 1);
    await checking;
    await downloading;
    matches.resolve(undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).not.toHaveBeenCalled();
    expect(progress).not.toHaveBeenCalled();
  } finally { vi.useRealTimers(); }
});

test('cancelling a download aborts its request and suppresses late cache writes and progress', async () => {
  const wanted = wantedClips(new Map(), entries).slice(0, 1);
  const { files, store } = fakeStore();
  const response = deferred<Response>();
  let signal: AbortSignal | undefined;
  const fetcher = vi.fn((_url: RequestInfo | URL, options?: RequestInit) => { signal = options?.signal as AbortSignal; return response.promise; });
  const progress = vi.fn();
  const controller = new AbortController();
  const pending = downloadAll(wanted, progress, { store, fetcher: fetcher as typeof fetch, signal: controller.signal });
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  const cancelled = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  controller.abort();
  await cancelled;
  expect(signal?.aborted).toBe(true);
  const updates = progress.mock.calls.length;
  response.resolve(new Response('late'));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(files.size).toBe(0);
  expect(progress).toHaveBeenCalledTimes(updates);
});

test.each(['open', 'put'])('a stalled cache %s cannot hold the download busy or report a late success', async (stage) => {
  vi.useFakeTimers();
  try {
    const wanted = wantedClips(new Map(), entries).slice(0, 1);
    const { store } = fakeStore();
    const opening = deferred<Cache>();
    const writing = deferred<void>();
    const put = vi.fn(() => writing.promise);
    store.open = vi.fn(() => stage === 'open' ? opening.promise : Promise.resolve({ put } as unknown as Cache));
    const progress = vi.fn();
    const pending = downloadAll(wanted, progress, { store, fetcher: vi.fn(async () => new Response('clip')) });
    await vi.advanceTimersByTimeAsync(RECORDING_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ done: 0, total: 1, bytes: 0, failed: 1 });
    const updates = progress.mock.calls.length;
    opening.resolve({ put } as unknown as Cache);
    writing.resolve();
    await vi.advanceTimersByTimeAsync(0);
    // A native write that already began cannot be aborted, but it cannot report success after the timeout.
    expect(put).toHaveBeenCalledTimes(stage === 'put' ? 1 : 0);
    expect(progress).toHaveBeenCalledTimes(updates);
  } finally { vi.useRealTimers(); }
});

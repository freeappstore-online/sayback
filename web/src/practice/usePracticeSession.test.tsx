// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { defaultSettings, type Settings } from '../session';
import type { Options, Player } from '../audio/player';

const mocks = vi.hoisted(() => {
  let release!: () => void;
  const comparisonReady = new Promise<void>((resolve) => { release = resolve; });
  return { comparisonReady, release, compare: vi.fn(), phrase: vi.fn(), command: vi.fn(), guard: vi.fn(), unregister: vi.fn() };
});
vi.mock('../pwa', () => ({ pwa: { addBusyGuard: mocks.guard } }));
vi.mock('../speech/recognizer', () => ({ isRecognitionSupported: () => true }));
vi.mock('../speech/listener', () => ({
  listenForPhrase: mocks.phrase,
  listenForCommand: mocks.command,
}));

class FakePlayer extends EventTarget {
  options?: Options;
  unlockSpeech = vi.fn();
  stop = vi.fn();
  pause = vi.fn();
  resume = vi.fn();
  playSequence = vi.fn(async (_entry: unknown, options: Options) => { this.options = options; });
  endAfter = vi.fn(async () => {});
  playBest = vi.fn(() => new Promise<void>(() => {}));
  playOne = vi.fn(() => new Promise<void>(() => {}));
}
const cards = [
  { id: 'hello', en: 'Hello', zh: '你好', pinyin: 'nǐ hǎo' },
  { id: 'good-morning', en: 'Good morning', zh: '早上好', pinyin: 'zǎoshang hǎo' },
];
let root: Root;
let usePracticeSession: typeof import('./usePracticeSession').usePracticeSession;
let session: ReturnType<typeof usePracticeSession>;
let player: FakePlayer;
let phrase: { onFinal: (heard: string[]) => void; onError: (code: string) => void };
const groups = [null, null];
const startup = { current: { pending: false, picked: null as string | null } };
async function mount(patch: Partial<Settings> = {}) {
  function Harness() {
    const [index, setIndex] = useState(0);
    session = usePracticeSession({ player: player as unknown as Player, settings: { ...defaultSettings, ...patch }, queue: cards, groups, index, setIndex, settled: true, startup });
    return null;
  }
  await act(async () => { root.render(<Harness />); });
}
beforeEach(async () => {
  // Each test gets its own delayed module, so focused runs do not depend on another test releasing it.
  let release!: () => void;
  mocks.comparisonReady = new Promise<void>((resolve) => { release = resolve; });
  mocks.release = release;
  vi.resetModules();
  vi.doMock('../speech/compare', async () => {
    await mocks.comparisonReady;
    return { checkPhrase: mocks.compare };
  });
  usePracticeSession = (await import('./usePracticeSession')).usePracticeSession;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  player = new FakePlayer();
  root = createRoot(document.createElement('div'));
  mocks.compare.mockReset().mockReturnValue({ level: 'match', heard: '你好', diffs: [] });
  mocks.phrase.mockReset().mockImplementation((options) => { phrase = options; return { cancel: vi.fn(), heard: () => [] }; });
  mocks.command.mockReset().mockReturnValue({ cancel: vi.fn() });
  mocks.unregister.mockReset();
  mocks.guard.mockReset().mockReturnValue(mocks.unregister);
});
afterEach(async () => { await act(async () => { root.unmount(); mocks.release(); await mocks.comparisonReady.catch(() => {}); }); vi.unstubAllGlobals(); });

test('a pronunciation result arriving while paused waits for Resume before opening the command microphone', async () => {
  await mount({ checkPronunciation: true, handsFree: true });
  await act(async () => { session.start(); player.options!.onState!('Practice aloud'); });
  await act(async () => { player.dispatchEvent(new Event('practiced')); phrase.onFinal(['你好']); session.pause(); });
  await act(async () => { mocks.release(); await mocks.comparisonReady; });
  await vi.waitFor(() => expect(session.result?.level).toBe('match'));
  expect(session.paused).toBe(true);
  expect(mocks.command).not.toHaveBeenCalled();
  expect(player.endAfter).not.toHaveBeenCalled();
  await act(async () => { session.resume(); });
  await vi.waitFor(() => expect(mocks.command).toHaveBeenCalledOnce());
});

test('selecting another card clears pronunciation feedback and microphone notes from the previous card', async () => {
  mocks.release();
  await mount({ checkPronunciation: true });
  await act(async () => { session.start(); player.options!.onState!('Practice aloud'); phrase.onFinal(['你好']); });
  await vi.waitFor(() => expect(session.result?.id).toBe('hello'));
  await act(async () => { session.choose(1); });
  expect(session.result).toBeNull();
  await act(async () => { player.options!.onState!('Practice aloud'); phrase.onError('not-allowed'); });
  expect(session.checkNote).toContain('Microphone unavailable');
  await act(async () => { session.stop(); session.choose(0); });
  expect(session.checkNote).toBeNull();
});

test('resuming a failed pronunciation check starts only one command listener', async () => {
  await mount({ checkPronunciation: true, handsFree: true });
  await act(async () => { session.start(); player.options!.onState!('Practice aloud'); player.dispatchEvent(new Event('practiced')); session.pause(); });
  await act(async () => { phrase.onError('not-allowed'); });
  expect(mocks.command).not.toHaveBeenCalled();
  await act(async () => { session.resume(); });
  expect(mocks.command).toHaveBeenCalledOnce();
});

test('PWA updates are guarded during sessions, previews and recording playback, and unregister on unmount', async () => {
  await mount();
  const guard = mocks.guard.mock.calls[0]?.[0] as (() => boolean) | undefined;
  expect(guard).toBeTypeOf('function');
  expect(guard!()).toBe(false);
  await act(async () => { session.start(); });
  expect(guard!()).toBe(true);
  await act(async () => { session.pause(); });
  expect(guard!()).toBe(true);
  await act(async () => { session.stop(); });
  expect(guard!()).toBe(false);
  await act(async () => { session.choose(1); });
  expect(guard!()).toBe(true);
  await act(async () => { session.stop(); session.playChip(cards[0], 'en'); });
  expect(guard!()).toBe(true);
  await act(async () => { session.stop(); });
  expect(guard!()).toBe(false);
  await act(async () => root.unmount());
  expect(mocks.unregister).toHaveBeenCalledOnce();
});

test('Resume is ignored while already running so duplicate Play actions cannot open another microphone', async () => {
  const mediaActions = new Map<string, (() => void) | null>();
  vi.stubGlobal('navigator', { mediaSession: { setActionHandler: (action: string, run: (() => void) | null) => mediaActions.set(action, run) } });
  await mount({ checkPronunciation: true });
  await act(async () => { session.start(); player.options!.onState!('Practice aloud'); });
  expect(mocks.phrase).toHaveBeenCalledOnce();
  await act(async () => { session.resume(); session.resume(); mediaActions.get('play')?.(); });
  expect(mocks.phrase).toHaveBeenCalledOnce();
  expect(player.resume).not.toHaveBeenCalled();
  await act(async () => { session.pause(); session.resume(); });
  expect(mocks.phrase).toHaveBeenCalledTimes(2);
  expect(player.resume).toHaveBeenCalledOnce();
});

test('moving to another card clears a previous recording failure', async () => {
  player.playBest.mockRejectedValueOnce(new Error('unavailable'));
  await mount();
  await act(async () => { session.playChip(cards[0], 'en'); });
  await vi.waitFor(() => expect(session.status).toContain('Recording unavailable'));
  await act(async () => { session.move(1); });
  expect(session.status).toBe('Ready');
  expect(session.playingChip).toBeNull();
});

test('a canceled recording chip cannot overwrite a new card preview with its late failure', async () => {
  let reject!: (error: Error) => void;
  player.playBest.mockReturnValueOnce(new Promise<void>((_resolve, fail) => { reject = fail; }));
  await mount();
  await act(async () => { session.playChip(cards[0], 'en'); });
  await act(async () => { session.choose(1); player.options!.onState!('Speaking source'); });
  await act(async () => { reject(new Error('old recording failed')); });
  expect(session.status).toBe('Speaking source');
  expect(session.playingChip).toBeNull();
  expect(session.busy).toBe(true);
});

// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from 'vitest';
import { Player } from './player';
import { loadPack } from '../data/packLoader';

// These tests are about the platform, bundled and browser-voice fallbacks: no human recordings.
vi.mock('./human.json', () => ({ default: {} }));

let elements: FakeAudio[];
let played: string[];
class FakeAudio {
  onended?: (() => void) | null;
  onerror?: (() => void) | null;
  src = '';
  playbackRate = 1;
  defaultPlaybackRate = 1;
  crossOrigin?: string;
  constructor() { elements.push(this); }
  removeAttribute = vi.fn();
  // Pauses play as blob: silence (sayback#52): not a recording.
  play = vi.fn(async () => { if (!this.src.startsWith('blob:')) played.push(this.src); });
  pause = vi.fn();
}
/** The one element every recording plays on. */
const el = () => elements[0];
const entry = () => loadPack().entries[0];
beforeEach(() => { vi.useFakeTimers(); elements = []; played = []; vi.stubGlobal('Audio', FakeAudio); });

test('plays source and target around both configured gaps', async () => {
  const p = new Player(), ended = vi.fn();
  p.addEventListener('ended', ended);
  const done = p.playSequence(entry(), { reverse: false, thinkingPauseMs: 1000, practicePauseMs: 2000 });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  expect(played[0]).toContain('hello-en.m4a');
  el().onended?.();
  await vi.advanceTimersByTimeAsync(999);
  expect(played).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(played[1]).toContain('hello-zh.m4a');
  el().onended?.();
  await vi.advanceTimersByTimeAsync(1999);
  expect(ended).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await done;
  expect(ended).toHaveBeenCalledOnce();
});

test('every recording plays on one element so a timer-started clip stays allowed on iOS', async () => {
  const p = new Player();
  void p.playSequence(entry(), { reverse: false, thinkingPauseMs: 0, practicePauseMs: 0 });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  el().onended?.();
  await vi.waitFor(() => expect(played).toHaveLength(2));
  el().onended?.();
  void p.playSequence(loadPack().entries[1], { reverse: false, thinkingPauseMs: 0, practicePauseMs: 0 });
  await vi.waitFor(() => expect(played).toHaveLength(3));
  expect(elements).toHaveLength(1);
});

test('the delay between phrases comes after the practice pause and before ended', async () => {
  const p = new Player(), ended = vi.fn(), delayMs = vi.fn(() => 1500);
  p.addEventListener('ended', ended);
  void p.playSequence(entry(), { reverse: false, thinkingPauseMs: 0, practicePauseMs: 500, delayMs });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  el().onended?.();
  await vi.waitFor(() => expect(played).toHaveLength(2));
  el().onended?.();
  await vi.advanceTimersByTimeAsync(499);
  expect(delayMs).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(delayMs).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1499);
  expect(ended).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(ended).toHaveBeenCalledOnce();
});

test('a delay of zero ends the phrase straight after the practice pause', async () => {
  const p = new Player(), ended = vi.fn();
  p.addEventListener('ended', ended);
  void p.playSequence(entry(), { reverse: false, thinkingPauseMs: 0, practicePauseMs: 0, delayMs: () => 0 });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  el().onended?.();
  await vi.waitFor(() => expect(played).toHaveLength(2));
  el().onended?.();
  await vi.waitFor(() => expect(ended).toHaveBeenCalledOnce());
});

test('pause and resume freeze a gap', async () => {
  const p = new Player();
  void p.playSequence(entry(), { reverse: false, thinkingPauseMs: 1000, practicePauseMs: 0 });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  el().onended?.();
  await vi.advanceTimersByTimeAsync(400);
  p.pause();
  await vi.advanceTimersByTimeAsync(5000);
  expect(played).toHaveLength(1);
  p.resume();
  await vi.advanceTimersByTimeAsync(600);
  expect(played).toHaveLength(2);
  p.stop();
});

test('pause resume and skip control audio', async () => {
  const p = new Player();
  void p.playSequence(entry(), { reverse: true, thinkingPauseMs: 0, practicePauseMs: 0 });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  p.pause();
  expect(el().pause).toHaveBeenCalled();
  p.resume();
  expect(el().play).toHaveBeenCalledTimes(2);
  p.stop();
  expect(el().pause).toHaveBeenCalledTimes(2);
});

test('a skipped phrase does not touch the next one', async () => {
  const p = new Player(), ended = vi.fn();
  p.addEventListener('ended', ended);
  void p.playSequence(entry(), { reverse: false, thinkingPauseMs: 0, practicePauseMs: 0 });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  p.stop();
  void p.playSequence(loadPack().entries[1], { reverse: false, thinkingPauseMs: 0, practicePauseMs: 0 });
  await vi.waitFor(() => expect(played).toHaveLength(2));
  expect(played[1]).toContain('good-morning-en.m4a');
  el().onended?.();
  await vi.waitFor(() => expect(played).toHaveLength(3));
  expect(ended).not.toHaveBeenCalled();
});

test('reports a recording failure', async () => {
  const p = new Player(), error = vi.fn();
  p.addEventListener('error', error);
  const done = p.playSequence(entry(), { reverse: false, thinkingPauseMs: 0, practicePauseMs: 0 });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  el().onerror?.();
  await done;
  expect(error).toHaveBeenCalledOnce();
});

test('a pause while play() is still starting is not a recording failure', async () => {
  const p = new Player(), error = vi.fn();
  p.addEventListener('error', error);
  vi.stubGlobal('Audio', class extends FakeAudio {
    play = vi.fn(async () => { throw Object.assign(new Error('interrupted by pause()'), { name: 'AbortError' }); });
  });
  void p.playSequence(entry(), { reverse: false, thinkingPauseMs: 0, practicePauseMs: 0 });
  await vi.advanceTimersByTimeAsync(10);
  expect(error).not.toHaveBeenCalled();
  p.stop();
});

test('plays every recording at the requested speed', async () => {
  const p = new Player();
  void p.playSequence(entry(), { reverse: false, rates: { source: 0.75, target: 1 }, thinkingPauseMs: 0, practicePauseMs: 0 });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  expect(el().playbackRate).toBe(0.75);
  expect(el().defaultPlaybackRate).toBe(0.75);
  p.stop();
});

test('awaitCommand: after the practice pause the player emits practiced and not ended', async () => {
  const p = new Player(), ended = vi.fn(), practiced = vi.fn(), states: string[] = [];
  p.addEventListener('ended', ended); p.addEventListener('practiced', practiced);
  const done = p.playSequence(entry(), { reverse: false, thinkingPauseMs: 0, practicePauseMs: 0, delayMs: () => 5000, awaitCommand: () => true, onState: (s) => states.push(s) });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  el().onended?.();
  await vi.waitFor(() => expect(played).toHaveLength(2));
  el().onended?.();
  await vi.advanceTimersByTimeAsync(10000);
  await done;
  expect(practiced).toHaveBeenCalledTimes(1);
  expect(ended).not.toHaveBeenCalled();
  expect(states.at(-1)).toBe('Listening');
});

// sayback#25: platform best first, then the bundled file, then the browser's own voice.
test('falls through unreachable recordings to the browser voice, reporting each source', async () => {
  const spoken: { text: string; lang: string; rate: number }[] = [];
  const synth = {
    getVoices: () => [{ name: 'Tingting', lang: 'zh-CN' }],
    cancel: vi.fn(), pause: vi.fn(), resume: vi.fn(),
    speak: vi.fn((u: { text: string; lang: string; rate: number; onend?: () => void }) => { spoken.push({ text: u.text, lang: u.lang, rate: u.rate }); setTimeout(() => u.onend?.(), 10); }),
  };
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; lang = ''; rate = 1; voice?: unknown; onend?: () => void; onerror?: () => void; constructor(t: string) { this.text = t; } });
  const p = new Player(), sources: string[] = [];
  p.takes = new Map([['zh-kokoro-yunxi', new Map([['hello-zh', 'https://api.test/zh']])]]);
  const done = p.playSequence(entry(), { reverse: true, steps: [{ side: 'source', rate: 0.75, pauseAfter: 'none' }], thinkingPauseMs: 0, practicePauseMs: 0, onSource: (s) => sources.push(`${s.kind}:${s.label}`) });
  for (let i = 0; i < 2; i++) { await vi.waitFor(() => expect(played).toHaveLength(i + 1)); el().onerror?.(); }
  await vi.waitFor(() => expect(spoken).toHaveLength(1));
  expect(played).toEqual(['https://api.test/zh', '/audio/en-zh-v1/hello-zh.m4a']);
  expect(spoken[0]).toEqual({ text: entry().zh, lang: 'zh-CN', rate: 0.75 });
  // A pause() left over from an earlier utterance would keep this one silent in Chrome (sayback#27).
  expect(synth.resume.mock.invocationCallOrder[0]).toBeLessThan(synth.speak.mock.invocationCallOrder[0]);
  expect(sources).toEqual(['platform:Kokoro v1.0 · zm_yunxi (platform)', 'bundled:bundled recording', 'browser:browser voice Tingting']);
  await vi.advanceTimersByTimeAsync(10);
  await done;
  vi.unstubAllGlobals();
});

// sayback#38: iOS only lets the browser voice speak once it was started inside a gesture; the session calls this from one.
test('unlockSpeech speaks a silent empty utterance', () => {
  const speak = vi.fn();
  vi.stubGlobal('speechSynthesis', { speak });
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; volume = 1; constructor(t: string) { this.text = t; } });
  new Player().unlockSpeech();
  expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: '', volume: 0 }));
  vi.unstubAllGlobals();
});

// sayback#33: a session plays only the selected sources, and no browser voice unless it is selected.
test('plays only the selected sources and fails instead of speaking when the browser voice is not selected', async () => {
  const speak = vi.fn();
  vi.stubGlobal('speechSynthesis', { getVoices: () => [], cancel: vi.fn(), pause: vi.fn(), resume: vi.fn(), speak });
  const p = new Player(), errors: string[] = [];
  p.addEventListener('error', (e) => errors.push((e as CustomEvent).detail));
  p.takes = new Map([['zh-kokoro-yunxi', new Map([['hello-zh', 'https://api.test/zh']])]]);
  p.sources = ['bundled'];
  const done = p.playSequence(entry(), { reverse: true, steps: [{ side: 'source', rate: 1, pauseAfter: 'none' }], thinkingPauseMs: 0, practicePauseMs: 0 });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  expect(played).toEqual(['/audio/en-zh-v1/hello-zh.m4a']);
  el().onerror?.();
  await done;
  expect(speak).not.toHaveBeenCalled();
  expect(errors).toEqual(['Recording unavailable: hello (zh)']);
  vi.unstubAllGlobals();
});

// sayback#23: a tapped chip plays that one recording once, at the given speed, without a session.
test('playOne plays only the chosen recording, once, and a second one replaces it', async () => {
  const p = new Player(), ended = vi.fn(), sources: string[] = [];
  p.addEventListener('ended', ended);
  const first = p.playOne(entry(), 'zh', { url: '/a/one.m4a', kind: 'human', source: 'human', label: 'human recording by X', chip: 'Human · X' }, 0.75, (s) => sources.push(`${s.kind}:${s.label}`));
  await vi.waitFor(() => expect(played).toEqual(['/a/one.m4a']));
  expect(el().playbackRate).toBe(0.75);
  const second = p.playOne(entry(), 'zh', { url: '/a/two.m4a', kind: 'platform', source: 'two', label: 'Two (platform)', chip: 'Two' }, 1, (s) => sources.push(`${s.kind}:${s.label}`));
  await vi.waitFor(() => expect(played).toEqual(['/a/one.m4a', '/a/two.m4a']));
  await first;
  el().onended?.();
  await second;
  expect(sources).toEqual(['human:human recording by X', 'platform:Two (platform)']);
  expect(ended).not.toHaveBeenCalled();
});

test('playOne rejects when its recording cannot be played', async () => {
  const p = new Player();
  const done = p.playOne(entry(), 'en', { url: '/a/missing.m4a', kind: 'bundled', source: 'bundled', label: 'bundled recording', chip: 'Bundled' }, 1);
  await vi.waitFor(() => expect(played).toHaveLength(1));
  el().onerror?.();
  await expect(done).rejects.toThrow('Recording unavailable');
});

// sayback#52: a locked screen freezes timers, so a pause plays silence on the same element and its end moves on.
/** The page is hidden (screen locked) until the returned restore is called. */
const lockScreen = () => vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');

// sayback#56: with the screen on, no audio plays in a pause (the app may be listening).
test('with the screen on a pause plays no silence; locking the screen mid-pause starts it for the time left', async () => {
  const p = new Player();
  void p.playSequence(entry(), { reverse: false, thinkingPauseMs: 3000, practicePauseMs: 0 });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  el().onended?.();
  await vi.advanceTimersByTimeAsync(1000);
  expect(el().src.startsWith('blob:')).toBe(false);
  const lock = lockScreen();
  document.dispatchEvent(new Event('visibilitychange'));
  expect(el().src.startsWith('blob:')).toBe(true);
  el().onended?.();
  await vi.waitFor(() => expect(played).toHaveLength(2));
  lock.mockRestore();
  p.stop();
});

test('a pause plays silence on the element, and the end of the silence starts the next clip without the timer', async () => {
  const lock = lockScreen();
  const p = new Player();
  void p.playSequence(entry(), { reverse: false, thinkingPauseMs: 3000, practicePauseMs: 0 });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  el().onended?.();
  await vi.waitFor(() => expect(el().src.startsWith('blob:')).toBe(true));
  expect(el().playbackRate).toBe(1);
  el().onended?.();
  await vi.waitFor(() => expect(played).toHaveLength(2));
  expect(played[1]).toContain('hello-zh.m4a');
  expect(elements).toHaveLength(1);
  p.stop();
  lock.mockRestore();
});

test('a locked screen skips an item that only the browser voice could play', async () => {
  vi.stubGlobal('speechSynthesis', { getVoices: () => [], speak: vi.fn(), cancel: vi.fn(), resume: vi.fn() });
  const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  const p = new Player(), errors: string[] = [];
  p.addEventListener('error', (e) => errors.push((e as CustomEvent<string>).detail));
  p.sources = ['browser'];
  await p.playSequence(entry(), { reverse: false, thinkingPauseMs: 0, practicePauseMs: 0 });
  expect(errors[0]).toMatch(/^Recording unavailable/);
  vis.mockRestore();
  vi.unstubAllGlobals();
});

// sayback#53: a call or another app pausing the element pauses the session, so Play resumes it.
test('the element paused by something else emits interrupted; its own pause, stop or end does not', async () => {
  const p = new Player(), interrupted = vi.fn();
  p.addEventListener('interrupted', interrupted);
  void p.playSequence(entry(), { reverse: false, thinkingPauseMs: 0, practicePauseMs: 0 });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  const audio = el() as FakeAudio & { onpause?: () => void; paused?: boolean; ended?: boolean };
  audio.paused = true;
  p.pause(); audio.onpause?.();
  expect(interrupted).not.toHaveBeenCalled();
  p.resume(); audio.onpause?.();
  expect(interrupted).toHaveBeenCalledOnce();
  audio.ended = true; audio.onpause?.();
  expect(interrupted).toHaveBeenCalledOnce();
  p.stop(); audio.ended = false; audio.onpause?.();
  expect(interrupted).toHaveBeenCalledOnce();
});

test('a silence that fails to resume during a pause is not an error', async () => {
  const lock = lockScreen();
  const p = new Player(), errors = vi.fn();
  p.addEventListener('error', errors);
  void p.playSequence(entry(), { reverse: false, thinkingPauseMs: 3000, practicePauseMs: 0 });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  el().onended?.();
  await vi.waitFor(() => expect(el().src.startsWith('blob:')).toBe(true));
  p.pause();
  el().play.mockRejectedValueOnce(Object.assign(new Error('not allowed'), { name: 'NotAllowedError' }));
  p.resume();
  await vi.advanceTimersByTimeAsync(3000);
  expect(errors).not.toHaveBeenCalled();
  expect(played).toHaveLength(2);
  p.stop();
  lock.mockRestore();
});

test('locking during browser speech releases the sequence even when cancel emits no browser event', async () => {
  const speak = vi.fn();
  vi.stubGlobal('speechSynthesis', { getVoices: () => [], speak, cancel: vi.fn(), resume: vi.fn() });
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; lang = ''; rate = 1; constructor(text: string) { this.text = text; } });
  const p = new Player(), ended = vi.fn();
  p.sources = ['browser'];
  p.addEventListener('ended', ended);
  const done = p.playSequence(entry(), { reverse: false, steps: [{ side: 'source', rate: 1, pauseAfter: 'none' }], thinkingPauseMs: 0, practicePauseMs: 0 });
  await vi.waitFor(() => expect(speak).toHaveBeenCalledOnce());
  const visibility = lockScreen();
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(() => expect(ended).toHaveBeenCalledOnce());
  await done;
  visibility.mockRestore();
  vi.unstubAllGlobals();
});

test('returning to the visible page stops keep-awake silence while its timer continues', async () => {
  const visibility = lockScreen();
  const p = new Player();
  void p.playSequence(entry(), { reverse: false, thinkingPauseMs: 3000, practicePauseMs: 0 });
  await vi.waitFor(() => expect(played).toHaveLength(1));
  el().onended?.();
  await vi.waitFor(() => expect(el().src.startsWith('blob:')).toBe(true));
  const pauses = el().pause.mock.calls.length;
  visibility.mockReturnValue('visible');
  document.dispatchEvent(new Event('visibilitychange'));
  expect(el().pause).toHaveBeenCalledTimes(pauses + 1);
  await vi.advanceTimersByTimeAsync(3000);
  expect(played).toHaveLength(2);
  visibility.mockRestore();
  p.stop();
});

test('browser speech prefers the requested locale over an earlier voice sharing only its language', async () => {
  const voices = [
    { name: 'Hong Kong', lang: 'zh-HK' }, { name: 'British', lang: 'en-GB' },
    { name: 'Mandarin', lang: 'zh-CN' }, { name: 'American', lang: 'en-US' },
  ];
  const spoken: Array<{ voice?: unknown; onend?: () => void }> = [];
  vi.stubGlobal('speechSynthesis', { getVoices: () => voices, speak: (u: (typeof spoken)[number]) => spoken.push(u), cancel: vi.fn(), resume: vi.fn() });
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; lang = ''; rate = 1; voice?: unknown; constructor(text: string) { this.text = text; } });
  const p = new Player();
  const zh = p.playOne(entry(), 'zh', null, 1);
  expect(spoken[0].voice).toBe(voices[2]);
  spoken[0].onend?.();
  await zh;
  const en = p.playOne(entry(), 'en', null, 1);
  expect(spoken[1].voice).toBe(voices[3]);
  spoken[1].onend?.();
  await en;
  vi.unstubAllGlobals();
});

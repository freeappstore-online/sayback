// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from 'vitest';
import { CUSTOM, normalizeSteps, planSteps, presets, previewSteps, stepsFor } from './pattern';
import { Player } from './player';
import { loadPack } from '../data/packLoader';
import { normalizeSettings } from '../session';

const o = { reverse: false, rates: { source: 1, target: 1 }, thinkingMs: 1000, practiceMs: 3000 };
/** Clips as `side:lang@rate` and pauses as `label:ms`. */
const show = (id: string, opts = o) =>
  planSteps(stepsFor(id, []), opts).map((a) => (a.kind === 'clip' ? `${a.side}:${a.lang}@${a.rate}` : `${a.label}:${a.ms}`));

test('the presets give the documented step order, rates and pauses', () => {
  expect(show('listen-repeat')).toEqual(['source:en@1', 'Think:1000', 'target:zh@1', 'Practice aloud:3000']);
  expect(show('sandwich')).toEqual(['source:en@1', 'target:zh@1', 'source:en@1', 'target:zh@1', 'Practice aloud:3000']);
  expect(show('slow-natural')).toEqual(['source:en@1', 'Think:1000', 'target:zh@0.75', 'target:zh@1', 'Practice aloud:3000']);
  expect(show('natural-slow')).toEqual(['source:en@1', 'target:zh@1', 'target:zh@0.75', 'Practice aloud:3000']);
  expect(show('interpreter')).toEqual(['source:en@1', 'Practice aloud:3000', 'target:zh@1']);
  expect(show('reverse-quiz')).toEqual(['target:zh@1', 'Think:1000', 'source:en@1']);
  expect(show('shadowing')).toEqual(['target:zh@1', 'Practice aloud:3000', 'target:zh@1', 'Practice aloud:3000']);
  expect(show('target-only')).toEqual(['target:zh@1', 'Practice aloud:3000']);
});

test('the direction swaps the languages and each side\'s speed multiplies its steps', () => {
  expect(show('slow-natural', { ...o, reverse: true, rates: { source: 1.25, target: 0.5 } })).toEqual(['source:zh@1.25', 'Think:1000', 'target:en@0.375', 'target:en@0.5', 'Practice aloud:3000']);
});

test('previews list the languages, with the speed only when it is not 1', () => {
  expect(previewSteps(stepsFor('slow-natural', []), false)).toBe('EN · 中 0.75× · 中');
  expect(previewSteps(stepsFor('slow-natural', []), true)).toBe('中 · EN 0.75× · EN');
  expect(stepsFor(CUSTOM, presets[1].steps)).toBe(presets[1].steps);
});

test('saved steps are validated and settings fall back to the default pattern', () => {
  expect(normalizeSteps([{ side: 'target', rate: 9, pauseAfter: 'none' }])).toEqual([{ side: 'target', rate: 2, pauseAfter: 'none' }]);
  expect(normalizeSteps([])).toBeNull();
  expect(normalizeSteps([{ side: 'x', rate: 1, pauseAfter: 'none' }])).toBeNull();
  const s = normalizeSettings({ patternId: 'nonsense', customSteps: 'bad' });
  expect(s.patternId).toBe('listen-repeat');
  expect(s.customSteps).toEqual(presets[0].steps);
  expect(normalizeSettings({ patternId: 'custom', customSteps: [{ side: 'source', rate: 1, pauseAfter: 'think' }] }).customSteps).toHaveLength(1);
});

let elements: FakeAudio[];
let played: { src: string; rate: number }[];
class FakeAudio {
  onended?: (() => void) | null;
  onerror?: (() => void) | null;
  src = '';
  playbackRate = 1;
  defaultPlaybackRate = 1;
  preservesPitch = false;
  constructor() { elements.push(this); }
  removeAttribute = vi.fn();
  // Pauses play as blob: silence (sayback#52): not a recording.
  play = vi.fn(async () => { if (!this.src.startsWith('blob:')) played.push({ src: this.src, rate: this.playbackRate }); });
  pause = vi.fn();
}
beforeEach(() => { vi.useFakeTimers(); elements = []; played = []; vi.stubGlobal('Audio', FakeAudio); });

test('the player runs the Sandwich steps in order on one element and keeps the pitch', async () => {
  const p = new Player(), ended = vi.fn();
  p.addEventListener('ended', ended);
  void p.playSequence(loadPack().entries[0], { reverse: false, steps: stepsFor('sandwich', []), rates: { source: 1.25, target: 0.75 }, thinkingPauseMs: 0, practicePauseMs: 500 });
  for (let i = 1; i <= 4; i++) {
    await vi.waitFor(() => expect(played).toHaveLength(i));
    elements[0].onended?.();
  }
  expect(played.map((c) => c.src.match(/hello-(en|zh)/)![1])).toEqual(['en', 'zh', 'en', 'zh']);
  expect(played.map((c) => c.rate)).toEqual([1.25, 0.75, 1.25, 0.75]);
  expect(elements).toHaveLength(1);
  expect(elements[0].preservesPitch).toBe(true);
  await vi.advanceTimersByTimeAsync(499);
  expect(ended).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(ended).toHaveBeenCalledOnce();
});

test('onPracticeEnd says whether the practice pause was the last action', async () => {
  const p = new Player(), ends: boolean[] = [];
  void p.playSequence(loadPack().entries[0], { reverse: false, steps: stepsFor('shadowing', []), thinkingPauseMs: 0, practicePauseMs: 100, onPracticeEnd: (l) => ends.push(l) });
  for (let i = 1; i <= 2; i++) {
    await vi.waitFor(() => expect(played).toHaveLength(i));
    elements[0].onended?.();
    await vi.advanceTimersByTimeAsync(100);
  }
  expect(ends).toEqual([false, true]);
});

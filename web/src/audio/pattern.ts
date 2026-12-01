/** Playback patterns (sayback#13): the ordered steps played for each phrase. */
export type Side = 'source' | 'target';
/** What follows a step: nothing, the thinking pause or the practice pause from the settings. */
export type PauseAfter = 'none' | 'think' | 'practice';
export type Step = { side: Side; /** Speed of this step, 0.5 to 2; the speed set for its side multiplies it. */ rate: number; pauseAfter: PauseAfter };

export const MAX_STEPS = 12;
export const MIN_RATE = 0.5;
export const MAX_RATE = 2;
/** Every speed a slider or step offers: 0.05 apart (sayback#36). */
export const RATE_STEP = 0.05;
export const RATES = Array.from({ length: Math.round((MAX_RATE - MIN_RATE) / RATE_STEP) + 1 }, (_, i) => Math.round((MIN_RATE + i * RATE_STEP) * 100) / 100);

const s = (side: Side, pauseAfter: PauseAfter = 'none', rate = 1): Step => ({ side, rate, pauseAfter });

export type Preset = { id: string; name: string; steps: Step[] };
export const presets: Preset[] = [
  { id: 'listen-repeat', name: 'Listen & repeat', steps: [s('source', 'think'), s('target', 'practice')] },
  { id: 'sandwich', name: 'Sandwich', steps: [s('source'), s('target'), s('source'), s('target', 'practice')] },
  { id: 'slow-natural', name: 'Slow, then natural', steps: [s('source', 'think'), s('target', 'none', 0.75), s('target', 'practice')] },
  { id: 'pair-slower', name: 'Both, then both slower', steps: [s('source'), s('target'), s('source', 'none', 0.75), s('target', 'practice', 0.75)] },
  { id: 'natural-slow', name: 'Natural, then slow', steps: [s('source'), s('target'), s('target', 'practice', 0.75)] },
  // The practice pause after the source is the time to say the translation yourself, before hearing it.
  { id: 'interpreter', name: 'Interpreter (quiz)', steps: [s('source', 'practice'), s('target')] },
  { id: 'reverse-quiz', name: 'Reverse quiz', steps: [s('target', 'think'), s('source')] },
  { id: 'shadowing', name: 'Shadowing', steps: [s('target', 'practice'), s('target', 'practice')] },
  { id: 'target-only', name: 'Target only', steps: [s('target', 'practice')] },
];
export const CUSTOM = 'custom';
export const patternIds = [...presets.map((p) => p.id), CUSTOM];
export const defaultPatternId = presets[0].id;

/** What a pattern setting plays: the preset's steps, or the saved custom steps. */
export function stepsFor(patternId: string, custom: Step[]): Step[] {
  return patternId === CUSTOM ? custom : (presets.find((p) => p.id === patternId) ?? presets[0]).steps;
}

/** One-line preview such as `EN · 中 0.75× · 中`. Source and target follow the direction. */
export function previewSteps(steps: Step[], reverse: boolean): string {
  const name = (side: Side) => ((side === 'source') !== reverse ? 'EN' : '中');
  return steps.map((st) => `${name(st.side)}${st.rate === 1 ? '' : ` ${st.rate}×`}`).join(' · ');
}

export type Action =
  | { kind: 'clip'; side: Side; lang: 'en' | 'zh'; rate: number }
  | { kind: 'pause'; label: 'Think' | 'Practice aloud'; ms: number };

/** The clips and pauses a pattern plays for one phrase. Each step's speed is multiplied by its side's speed (sayback#18). */
export function planSteps(steps: Step[], o: { reverse: boolean; rates: Record<Side, number>; thinkingMs: number; practiceMs: number }): Action[] {
  const plan: Action[] = [];
  for (const st of steps) {
    const zh = (st.side === 'source') === o.reverse;
    plan.push({ kind: 'clip', side: st.side, lang: zh ? 'zh' : 'en', rate: st.rate * o.rates[st.side] });
    if (st.pauseAfter === 'think') plan.push({ kind: 'pause', label: 'Think', ms: o.thinkingMs });
    else if (st.pauseAfter === 'practice') plan.push({ kind: 'pause', label: 'Practice aloud', ms: o.practiceMs });
  }
  return plan;
}

const PAUSES: PauseAfter[] = ['none', 'think', 'practice'];

/** Valid saved steps, or null when the value is not a usable pattern. */
export function normalizeSteps(raw: unknown): Step[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_STEPS) return null;
  const out: Step[] = [];
  for (const r of raw) {
    if (typeof r !== 'object' || r === null) return null;
    const { side, rate, pauseAfter } = r as Record<string, unknown>;
    if ((side !== 'source' && side !== 'target') || !PAUSES.includes(pauseAfter as PauseAfter) || typeof rate !== 'number' || !Number.isFinite(rate)) return null;
    out.push({ side, rate: Math.min(MAX_RATE, Math.max(MIN_RATE, rate)), pauseAfter: pauseAfter as PauseAfter });
  }
  return out;
}

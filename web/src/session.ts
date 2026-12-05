import { getPreference, setPreference } from '@freeappstore/sdk/persist';
import { commandLangOptions, type CommandLangs } from './speech/commands';
import { MAX_RATE, MIN_RATE, defaultPatternId, normalizeSteps, patternIds, presets, type Step } from './audio/pattern';

/** Card typefaces: brand fonts and generic families only (FAS brand rule, sayback#17). Stacks live in index.css as `.card-font-<id>`. */
export const cardFonts = { sans: 'Sans', serif: 'Serif', display: 'Display', mono: 'Monospace' } as const;
export type CardFont = keyof typeof cardFonts;
export const CARD_SIZE = { min: 12, max: 64 };

/** Practice settings. One typed object, saved on this device from the Profile page (sayback#6). */
export type Settings = {
  /** Play the target language first (Mandarin to English). */
  reverse: boolean;
  /** The playback pattern: a preset id or `custom` (sayback#13). */
  patternId: string;
  /** The steps played when the pattern is `custom`. */
  customSteps: Step[];
  /** Seconds of silence between the source and the target recording. */
  thinkingSec: number;
  /** Seconds left to repeat the target aloud. */
  practiceSec: number;
  /** Seconds between the end of one phrase and the start of the next. */
  delaySec: number;
  /** Stop after this many minutes, letting the current phrase finish. 0 is off. */
  sessionMinutes: number;
  /** Stop after this many phrases. 0 is off. */
  maxPhrases: number;
  /** Start again from the first entry when the queue ends. */
  loop: boolean;
  shuffle: boolean;
  /** Never use the browser voice: only entries with a recording are queued and played (sayback#45). */
  recordedOnly: boolean;
  /** After a conversation's last line, go on to the next item instead of stopping (sayback#34). */
  continueConversations: boolean;
  /** Play each phrase this many times before moving on. */
  repeatCount: number;
  /** Speed of the source and target recordings, 1 is normal (sayback#18). */
  sourceRate: number;
  targetRate: number;
  showPinyin: boolean;
  /** Hide the target text until it has been spoken. */
  hideTarget: boolean;
  /** Card text (sayback#15): the original is the language played first, the translation the other. Sizes in px. */
  originalSize: number;
  translationSize: number;
  pinyinSize: number;
  originalFont: CardFont;
  translationFont: CardFont;
  pinyinFont: CardFont;
  /** Hands-free mode: after the practice pause, wait for a spoken command word (sayback#7). */
  handsFree: boolean;
  /** Which languages the command words are listened for in. */
  commandLangs: CommandLangs;
  /** Seconds to wait for a command before giving up. 0 waits for ever. */
  commandTimeoutSec: number;
  /** What to do when no command is heard in time. */
  onNoCommand: 'continue' | 'stop';
  /** Pronunciation check: after the practice pause, listen to the learner say the target phrase (sayback#8). */
  checkPronunciation: boolean;
  /** Replay a missed phrase once before moving on. */
  replayMissed: boolean;
  /** Keep the results of the last few checked sessions on this device. */
  keepHistory: boolean;
};

export const defaultSettings: Settings = {
  reverse: false,
  patternId: defaultPatternId,
  customSteps: presets[0].steps,
  thinkingSec: 1,
  practiceSec: 3,
  delaySec: 1,
  sessionMinutes: 0,
  maxPhrases: 0,
  loop: false,
  shuffle: false,
  recordedOnly: false,
  continueConversations: false,
  repeatCount: 1,
  sourceRate: 1,
  targetRate: 1,
  showPinyin: true,
  hideTarget: false,
  originalSize: 22,
  translationSize: 32,
  pinyinSize: 16,
  originalFont: 'sans',
  translationFont: 'sans',
  pinyinFont: 'sans',
  handsFree: false,
  commandLangs: 'both',
  commandTimeoutSec: 15,
  onNoCommand: 'continue',
  checkPronunciation: false,
  replayMissed: false,
  keepHistory: false,
};

const number = (v: unknown, min: number, max: number, fallback: number, whole = false) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, whole ? Math.floor(v) : v)) : fallback;
const fontIds = Object.keys(cardFonts);
const flag = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const option = (v: unknown, options: string[], fallback: string) => (typeof v === 'string' && options.includes(v) ? v : fallback);

/** Valid saved values are kept, anything missing or invalid falls back to its default. */
export function normalizeSettings(raw: unknown): Settings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const d = defaultSettings;
  return {
    reverse: flag(r.reverse, d.reverse),
    patternId: option(r.patternId, patternIds, d.patternId),
    customSteps: normalizeSteps(r.customSteps) ?? d.customSteps,
    thinkingSec: number(r.thinkingSec, 0, 5, d.thinkingSec),
    practiceSec: number(r.practiceSec, 0, 10, d.practiceSec),
    delaySec: number(r.delaySec, 0, 10, d.delaySec),
    sessionMinutes: number(r.sessionMinutes, 0, 120, d.sessionMinutes),
    maxPhrases: number(r.maxPhrases, 0, 999, d.maxPhrases, true),
    loop: flag(r.loop, d.loop),
    shuffle: flag(r.shuffle, d.shuffle),
    recordedOnly: flag(r.recordedOnly, d.recordedOnly),
    continueConversations: flag(r.continueConversations, d.continueConversations),
    repeatCount: number(r.repeatCount, 1, 5, d.repeatCount, true),
    // A saved single speed from before sayback#18 seeds both sides.
    sourceRate: number(r.sourceRate, MIN_RATE, MAX_RATE, number(r.playbackRate, MIN_RATE, MAX_RATE, d.sourceRate)),
    targetRate: number(r.targetRate, MIN_RATE, MAX_RATE, number(r.playbackRate, MIN_RATE, MAX_RATE, d.targetRate)),
    showPinyin: flag(r.showPinyin, d.showPinyin),
    hideTarget: flag(r.hideTarget, d.hideTarget),
    originalSize: number(r.originalSize, CARD_SIZE.min, CARD_SIZE.max, d.originalSize, true),
    translationSize: number(r.translationSize, CARD_SIZE.min, CARD_SIZE.max, d.translationSize, true),
    pinyinSize: number(r.pinyinSize, CARD_SIZE.min, CARD_SIZE.max, d.pinyinSize, true),
    originalFont: option(r.originalFont, fontIds, d.originalFont) as CardFont,
    translationFont: option(r.translationFont, fontIds, d.translationFont) as CardFont,
    pinyinFont: option(r.pinyinFont, fontIds, d.pinyinFont) as CardFont,
    handsFree: flag(r.handsFree, d.handsFree),
    commandLangs: option(r.commandLangs, commandLangOptions, d.commandLangs) as CommandLangs,
    commandTimeoutSec: number(r.commandTimeoutSec, 0, 120, d.commandTimeoutSec, true),
    onNoCommand: option(r.onNoCommand, ['continue', 'stop'], d.onNoCommand) as Settings['onNoCommand'],
    checkPronunciation: flag(r.checkPronunciation, d.checkPronunciation),
    replayMissed: flag(r.replayMissed, d.replayMissed),
    keepHistory: flag(r.keepHistory, d.keepHistory),
  };
}

export function loadSettings(): Settings {
  const saved = getPreference<unknown>('sayback', 'settings');
  return normalizeSettings(saved.ok ? saved.value : undefined);
}

/** False when the device refused the write, so the caller can say the change was not saved. */
export function saveSettings(settings: Settings): boolean {
  return setPreference('sayback', 'settings', normalizeSettings(settings)).ok;
}

export type StopReason = 'time' | 'max' | 'end' | 'conversation';

export const stopMessages: Record<StopReason, string> = {
  time: 'Session complete: time is up',
  max: 'Session complete: maximum phrases reached',
  end: 'Queue complete',
  conversation: 'Conversation complete',
};

/**
 * Queue indices in play order (sayback#34, #40). `groups` names each item's conversation, null for an entry: a
 * conversation's lines are one block that keeps its order, every entry is a block of its own. In queue order, or
 * shuffled: the block holding `first` leads, then the rest by `recency` tier (lower first; a block takes its highest
 * line), in random order within a tier. `avoidFirst` moves the saved block behind another block if it would lead;
 * an explicit `first` still takes priority.
 */
export function buildOrder(groups: (string | null)[], o: { shuffle: boolean; first?: number; avoidFirst?: number; recency?: (i: number) => number; random?: () => number }): number[] {
  const { shuffle, first, avoidFirst, recency = () => 0, random = Math.random } = o;
  const blocks: number[][] = [];
  groups.forEach((g, i) => { if (g !== null && i > 0 && groups[i - 1] === g) blocks[blocks.length - 1].push(i); else blocks.push([i]); });
  if (!shuffle) return blocks.flat();
  const lead = first === undefined ? -1 : blocks.findIndex((b) => b.includes(first));
  const rest = blocks.filter((_, i) => i !== lead);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const tier = (b: number[]) => Math.max(...b.map(recency));
  rest.sort((a, b) => tier(a) - tier(b));
  // A fresh shuffle should not open on the saved item (or conversation) again when another block exists.
  if (lead < 0 && rest.length > 1 && avoidFirst !== undefined && rest[0].includes(avoidFirst)) [rest[0], rest[1]] = [rest[1], rest[0]];
  return [...(lead < 0 ? [] : blocks[lead]), ...rest.flat()];
}

/** Why the session ends after a finished phrase, or null to carry on. A looping session replays a finished conversation. */
export function stopReason(s: { completed: number; maxPhrases: number; expired: boolean; atEnd: boolean; loop: boolean; /** A conversation's last line, without Continue to the next conversation. */ talkDone?: boolean }): StopReason | null {
  if (s.maxPhrases > 0 && s.completed >= s.maxPhrases) return 'max';
  if (s.expired) return 'time';
  if (s.talkDone && !s.loop) return 'conversation';
  if (s.atEnd && !s.loop) return 'end';
  return null;
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

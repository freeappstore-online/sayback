/** Practice settings. One typed object so a Profile page can persist and restore it (sayback#6). */
export type Settings = {
  /** Play the target language first (Mandarin to English). */
  reverse: boolean;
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
};

export const defaultSettings: Settings = {
  reverse: false,
  thinkingSec: 1,
  practiceSec: 3,
  delaySec: 1,
  sessionMinutes: 0,
  maxPhrases: 0,
  loop: false,
  shuffle: false,
};

export type StopReason = 'time' | 'max' | 'end';

export const stopMessages: Record<StopReason, string> = {
  time: 'Session complete: time is up',
  max: 'Session complete: maximum phrases reached',
  end: 'Queue complete',
};

/** Queue indices in play order: `start` first, then the rest in queue order or shuffled. */
export function buildOrder(length: number, start: number, shuffle: boolean, random: () => number = Math.random): number[] {
  const rest = Array.from({ length }, (_, i) => i).filter((i) => i !== start);
  if (!shuffle) return start < length ? [start, ...rest.filter((i) => i > start)] : rest;
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return start < length ? [start, ...rest] : rest;
}

/** Why the session ends after a finished phrase, or null to carry on. */
export function stopReason(s: { completed: number; maxPhrases: number; expired: boolean; atEnd: boolean; loop: boolean }): StopReason | null {
  if (s.maxPhrases > 0 && s.completed >= s.maxPhrases) return 'max';
  if (s.expired) return 'time';
  if (s.atEnd && !s.loop) return 'end';
  return null;
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

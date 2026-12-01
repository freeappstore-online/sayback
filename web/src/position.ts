import { getPreference, setPreference } from '@freeappstore/sdk/persist';
import { audioSources } from './audio/clips';
import type { Filters } from './ui/FilterSheet';
import { difficulties, topics, types } from './ui/filters';

/** Where the learner is: the filters and the queue position. Saved on the device, so the app reopens there (sayback#39). */
export type Position = Filters & { index: number };

const pick = (v: unknown, options: string[]) => (typeof v === 'string' && options.includes(v) ? v : 'all');
const picks = (v: unknown, options: string[]) => (Array.isArray(v) ? options.filter((o) => v.includes(o)) : []);

/** Valid saved values are kept; anything else falls back to no filter and the top of the queue. */
export function normalizePosition(raw: unknown): Position {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    conversation: typeof r.conversation === 'string' ? r.conversation : '',
    topic: pick(r.topic, topics),
    difficulty: pick(r.difficulty, difficulties),
    type: picks(r.type, types),
    audio: picks(r.audio, audioSources().map((s) => s.id)),
    index: typeof r.index === 'number' && Number.isInteger(r.index) && r.index > 0 ? r.index : 0,
  };
}

export function loadPosition(): Position {
  const saved = getPreference<unknown>('sayback', 'position');
  return normalizePosition(saved.ok ? saved.value : undefined);
}

export function savePosition(position: Position): boolean {
  return setPreference('sayback', 'position', position).ok;
}

import { getPreference, setPreference } from '@freeappstore/sdk/persist';
import { audioSources } from './audio/clips';
import { loadPack } from './data/packLoader';
import type { Filters } from './ui/FilterSheet';
import { difficulties, topics, types } from './ui/filters';

/** Where the learner is: the filters, the queue position and the id of the item there (found again if the queue changed). Saved on the device, so the app reopens there (sayback#39, #41). */
export type Position = Filters & { index: number; id: string };
const conversationIds = loadPack().conversations.map((c) => c.id);

const pick = (v: unknown, options: string[]) => (typeof v === 'string' && options.includes(v) ? v : 'all');
const picks = (v: unknown, options: string[]) => (Array.isArray(v) ? options.filter((o) => v.includes(o)) : []);

/** Valid saved values are kept; anything else falls back to no filter and the top of the queue. */
export function normalizePosition(raw: unknown): Position {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    conversation: typeof r.conversation === 'string' && conversationIds.includes(r.conversation) ? r.conversation : '',
    topic: pick(r.topic, topics),
    difficulty: pick(r.difficulty, difficulties),
    type: picks(r.type, types),
    audio: picks(r.audio, audioSources().map((s) => s.id)),
    index: typeof r.index === 'number' && Number.isInteger(r.index) && r.index > 0 ? r.index : 0,
    id: typeof r.id === 'string' ? r.id : '',
  };
}

export function loadPosition(): Position {
  const saved = getPreference<unknown>('sayback', 'position');
  return normalizePosition(saved.ok ? saved.value : undefined);
}

export function savePosition(position: Position): boolean {
  return setPreference('sayback', 'position', position).ok;
}

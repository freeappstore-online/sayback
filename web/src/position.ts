import { getPreference, setPreference } from '@freeappstore/sdk/persist';
import { audioSources } from './audio/clips';
import { loadPack } from './data/packLoader';
import type { Filters } from './ui/FilterSheet';
import { CONVERSATION, difficulties, topics, types } from './ui/filters';

/** Where the learner is: saved filters, queue position and item id (found again if the queue changed). Shuffle prepares a new starting item on a fresh page load. */
export type Position = Filters & { index: number; id: string };
const conversations = loadPack().conversations;

const pick = (v: unknown, options: string[]) => (typeof v === 'string' && options.includes(v) ? v : 'all');
const picks = (v: unknown, options: string[]) => (Array.isArray(v) ? options.filter((o) => v.includes(o)) : []);

/** Valid saved values are kept; anything else falls back to no filter and the top of the queue. */
export function normalizePosition(raw: unknown): Position {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const position: Position = {
    conversation: typeof r.conversation === 'string' ? r.conversation : '',
    topic: pick(r.topic, topics),
    difficulty: pick(r.difficulty, difficulties),
    type: picks(r.type, types),
    audio: picks(r.audio, audioSources().map((s) => s.id)),
    index: typeof r.index === 'number' && Number.isInteger(r.index) && r.index > 0 ? r.index : 0,
    id: typeof r.id === 'string' ? r.id : '',
  };
  if (position.conversation) {
    const talk = conversations.find((item) => item.id === position.conversation);
    if (!talk || !position.type.includes(CONVERSATION)
      || (position.topic !== 'all' && position.topic !== talk.topic)
      || (position.difficulty !== 'all' && position.difficulty !== talk.difficulty)) {
      position.conversation = ''; position.index = 0; position.id = '';
    }
  }
  return position;
}

export function loadPosition(): Position {
  const saved = getPreference<unknown>('sayback', 'position');
  return normalizePosition(saved.ok ? saved.value : undefined);
}

export function savePosition(position: Position): boolean {
  return setPreference('sayback', 'position', position).ok;
}

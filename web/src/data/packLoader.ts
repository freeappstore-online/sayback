import data from './packs/en-zh-v1.json';
export const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const;
export const TYPES = ['phrase', 'word'] as const;
/** Entries the learner added (sayback#26): ids start with `own_` (not kebab-case, so never a pack id; pack ids such as `my-wife-is-a-nurse` start with `my-`), the topic is `my-phrases`. They are never in the pack, so no recording exists for them. */
export const MY_ID_PREFIX = 'own_';
export const MY_TOPIC = 'my-phrases';
export const isOwnId = (id: string) => id.startsWith(MY_ID_PREFIX);
export const SPEAKERS: string[] = ['A', 'B'];
export type Topic = { id: string; label: string };
/** `core` entries ship precached with the app; the rest are fetched on demand or by "Download all for offline". */
export type Entry = { id: string; en: string; zh: string; pinyin: string; topic: string; difficulty: string; type: string; core?: boolean };
/** One line of a conversation (sayback#22): its id names the platform recordings like an entry's does; there is no bundled file. */
export type Line = { id: string; speaker: string; en: string; zh: string; pinyin: string };
export type Conversation = { id: string; title: string; topic: string; difficulty: string; lines: Line[] };
/** What the player and the card need: an entry, a line, or anything shaped like them. */
export type Playable = Pick<Entry, 'id' | 'en' | 'zh' | 'pinyin'> & { speaker?: string };
export type PackManifest = { id: string; version: number; languages: string[]; topics: Topic[]; entries: Entry[]; conversations: Conversation[] };
export function loadPack(): PackManifest { return data as PackManifest; }
/** Every line of every conversation, in pack order. */
export const conversationLines = (pack: PackManifest = loadPack()): Line[] => pack.conversations.flatMap((c) => c.lines);
/** The learner's own entry with this id, else the pack's entry or line. */
export const findOwnOrPack = (id: string, mine: Entry[]): Playable | undefined => mine.find((e) => e.id === id) ?? findPlayable(id);
/** The entry or line with this id. */
export const findPlayable = (id: string, pack: PackManifest = loadPack()): Playable | undefined => pack.entries.find((e) => e.id === id) ?? conversationLines(pack).find((l) => l.id === id);

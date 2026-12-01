import data from './packs/en-zh-v1.json';
export const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const;
export const TYPES = ['phrase', 'word'] as const;
/** Entries the learner added (sayback#26): ids start with `own_` (not kebab-case, so never a pack id; pack ids such as `my-wife-is-a-nurse` start with `my-`), the topic is `my-phrases`. They are never in the pack, so no recording exists for them. */
export const MY_ID_PREFIX = 'own_';
export const MY_TOPIC = 'my-phrases';
export const isOwnId = (id: string) => id.startsWith(MY_ID_PREFIX);
export type Topic = { id: string; label: string };
/** `core` entries ship precached with the app; the rest are fetched on demand or by "Download all for offline". */
export type Entry = { id: string; en: string; zh: string; pinyin: string; topic: string; difficulty: string; type: string; core?: boolean };
export type PackManifest = { id: string; version: number; languages: string[]; topics: Topic[]; entries: Entry[] };
export function loadPack(): PackManifest { return data as PackManifest; }

import data from './packs/en-zh-v1.json';
export const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const;
export const TYPES = ['phrase', 'word'] as const;
export type Topic = { id: string; label: string };
/** `core` entries ship precached with the app; the rest are fetched on demand or by "Download all for offline". */
export type Entry = { id: string; en: string; zh: string; pinyin: string; topic: string; difficulty: string; type: string; core?: boolean };
export type PackManifest = { id: string; version: number; languages: string[]; topics: Topic[]; entries: Entry[] };
export function loadPack(): PackManifest { return data as PackManifest; }

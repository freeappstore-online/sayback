import data from './packs/en-zh-v1.json';
export type Entry = { id: string; en: string; zh: string; pinyin: string; topic: string; difficulty: string; type: string };
export type PackManifest = { id: string; version: number; languages: string[]; entries: Entry[] };
export function loadPack(): PackManifest { return data as PackManifest; }

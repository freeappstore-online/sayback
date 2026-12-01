import { getPreference, setPreference } from '@freeappstore/sdk/persist';
import { DIFFICULTIES, MY_ID_PREFIX, MY_TOPIC, TYPES, isOwnId, type Entry } from './data/packLoader';

/** What the learner types in the form. An empty `difficulty` is "not set". */
export type PhraseDraft = { en: string; zh: string; pinyin: string; type: string; difficulty: string };
export type PhraseErrors = { en?: string; zh?: string };

const HAN = /\p{Script=Han}/u;
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Both texts are required and the Mandarin must contain Chinese characters. An empty result means the draft can be saved. */
export function validatePhrase(d: PhraseDraft): PhraseErrors {
  const errors: PhraseErrors = {};
  if (!d.en.trim()) errors.en = 'Enter the English text.';
  if (!d.zh.trim()) errors.zh = 'Enter the Mandarin text.';
  else if (!HAN.test(d.zh)) errors.zh = 'The Mandarin text must contain Chinese characters.';
  return errors;
}

/** Tone-marked pinyin of the Chinese characters. pinyin-pro is loaded on first use so it stays out of the main bundle. */
export async function pinyinFor(zh: string): Promise<string> {
  const { pinyin } = await import('pinyin-pro');
  return pinyin(zh, { toneType: 'symbol', nonZh: 'removed' });
}

/** An entry of the practice queue. Own entries keep the pack's `Entry` shape, so everything that plays or filters entries takes them. */
export function toEntry(d: PhraseDraft, id: string): Entry {
  return { id, en: d.en.trim(), zh: d.zh.trim(), pinyin: d.pinyin.trim(), topic: MY_TOPIC, difficulty: d.difficulty, type: d.type };
}

export const newId = () => `${MY_ID_PREFIX}${crypto.randomUUID()}`;

/** Valid saved entries only, in saved order; anything malformed is dropped. */
export function normalizePhrases(raw: unknown): Entry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Entry[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    if (typeof r !== 'object' || r === null) continue;
    const id = typeof r.id === 'string' ? r.id : '';
    const en = text(r.en), zh = text(r.zh);
    if (!isOwnId(id) || seen.has(id) || !en || !HAN.test(zh)) continue;
    seen.add(id);
    out.push(toEntry({
      en, zh, pinyin: text(r.pinyin),
      type: (TYPES as readonly unknown[]).includes(r.type) ? (r.type as string) : 'phrase',
      difficulty: (DIFFICULTIES as readonly unknown[]).includes(r.difficulty) ? (r.difficulty as string) : '',
    }, id));
  }
  return out;
}

export function loadPhrases(): Entry[] {
  const saved = getPreference<unknown>('sayback', 'myPhrases');
  return normalizePhrases(saved.ok ? saved.value : undefined);
}

/** False when the device refused the write, so the caller can say the change was not saved. */
export function savePhrases(phrases: Entry[]): boolean {
  return setPreference('sayback', 'myPhrases', phrases).ok;
}

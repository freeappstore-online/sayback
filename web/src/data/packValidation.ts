/**
 * Checks of a phrase pack, run by the test and usable on a draft batch (see docs/pack-authoring.md).
 * Returns one message per problem; an empty list means the pack is valid.
 */
import { pinyin } from 'pinyin-pro';
import { DIFFICULTIES, TYPES, type PackManifest } from './packLoader';

/** Entry id to the pinyin-pro reading whose disagreement with the pack was reviewed and found to be pack-right. */
export type Allowlist = Record<string, string>;

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const HAN = /\p{Script=Han}/u;
const FIELDS = ['id', 'en', 'zh', 'pinyin', 'topic', 'difficulty', 'type'] as const;

type Unit = { ch: string; tone: number };
const TONE_MARKS: Record<string, number> = { '̄': 1, '́': 2, '̌': 3, '̀': 4 };

/** Letters of tone-marked pinyin with the tone of each (0 = none), ü as v; spaces, punctuation and apostrophes dropped. */
function units(text: string): Unit[] {
  const out: Unit[] = [];
  for (const c of text.normalize('NFD').toLowerCase()) {
    if (c in TONE_MARKS && out.length) out[out.length - 1].tone = TONE_MARKS[c];
    else if (c === '̈' && out.length) out[out.length - 1].ch = 'v';
    else if (/[a-z]/.test(c)) out.push({ ch: c, tone: 0 });
  }
  return out;
}

/** Syllables written in pinyin: groups of vowels (y and w are consonants; an apostrophe or space splits a group). */
export function syllableCount(text: string): number {
  return (text.normalize('NFD').replace(/̈/g, 'v').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, ' ').match(/[aeiouv]+/g) ?? []).length;
}

/** pinyin-pro's reading of the Chinese characters: citation tones (no sandhi), one entry per character. */
export function referenceSyllables(zh: string): string[] {
  const han = Array.from(zh).filter((c) => HAN.test(c)).join('');
  return pinyin(han, { type: 'array', toneType: 'symbol', toneSandhi: false, nonZh: 'removed' });
}

/** The problems with the pack's pinyin for the Chinese text, or [] when it agrees with pinyin-pro (allowing the pack's conventions). */
function pinyinProblem(zh: string, packPinyin: string): string | null {
  const hanChars = Array.from(zh).filter((c) => HAN.test(c));
  const ref = referenceSyllables(zh).map((s) => units(s));
  if (ref.length !== hanChars.length) return 'pinyin-pro could not read every character';
  const mine = units(packPinyin);
  let pos = 0;
  for (let i = 0; i < ref.length; i++) {
    const base = ref[i].map((u) => u.ch).join('');
    const seg = mine.slice(pos, pos + base.length);
    if (seg.map((u) => u.ch).join('') !== base) return `syllable ${i + 1} (${hanChars[i]}) should be ${base}`;
    pos += base.length;
    const got = seg.reduce((t, u) => u.tone || t, 0);
    if (got === 0) continue; // neutral tone: pinyin-pro cannot tell it from the citation tone
    const cite = ref[i].reduce((t, u) => u.tone || t, 0);
    const next = i + 1 < ref.length ? ref[i + 1].reduce((t, u) => u.tone || t, 0) : -1;
    let ok: boolean;
    if (hanChars[i] === '不' && next >= 0) ok = got === (next === 4 ? 2 : 4);
    else if (hanChars[i] === '一' && next >= 0) ok = got === 1 || got === (next === 4 ? 2 : 4);
    else ok = got === cite;
    if (!ok) return `syllable ${i + 1} (${hanChars[i]}) has tone ${got}, pinyin-pro says ${cite}`;
  }
  return pos === mine.length ? null : 'pinyin has more letters than the characters need';
}

export function validatePack(pack: PackManifest, allowlist: Allowlist = {}): string[] {
  const problems: string[] = [];
  const topicIds = new Set<string>();
  for (const t of pack.topics ?? []) {
    if (!t?.id || !KEBAB.test(t.id)) problems.push(`topic id "${t?.id}" is not kebab-case`);
    if (!t?.label?.trim()) problems.push(`topic "${t?.id}" has no label`);
    if (topicIds.has(t?.id)) problems.push(`duplicate topic id "${t.id}"`);
    topicIds.add(t?.id);
  }
  if (topicIds.size === 0) problems.push('the pack lists no topics');
  const seen = new Set<string>();
  const used = new Set<string>();
  for (const e of pack.entries ?? []) {
    const at = `entry "${e?.id}"`;
    const missing = FIELDS.filter((f) => typeof e?.[f] !== 'string' || !e[f].trim());
    if (missing.length) { problems.push(`${at}: missing or empty ${missing.join(', ')}`); continue; }
    if (!KEBAB.test(e.id)) problems.push(`${at}: id is not kebab-case`);
    if (seen.has(e.id)) problems.push(`${at}: duplicate id`);
    seen.add(e.id);
    if (!topicIds.has(e.topic)) problems.push(`${at}: unknown topic "${e.topic}"`);
    if (!(DIFFICULTIES as readonly string[]).includes(e.difficulty)) problems.push(`${at}: unknown difficulty "${e.difficulty}"`);
    if (!(TYPES as readonly string[]).includes(e.type)) problems.push(`${at}: unknown type "${e.type}"`);
    if (e.core !== undefined && typeof e.core !== 'boolean') problems.push(`${at}: core must be true or absent`);
    used.add(e.topic);
    const hanCount = Array.from(e.zh).filter((c) => HAN.test(c)).length;
    const stray = Array.from(e.zh).filter((c) => !HAN.test(c) && !/[\p{P}\s]/u.test(c));
    if (hanCount === 0) { problems.push(`${at}: zh has no Chinese characters`); continue; }
    if (stray.length) { problems.push(`${at}: zh has characters other than Chinese and punctuation: ${stray.join('')}`); continue; }
    if (syllableCount(e.pinyin) !== hanCount) { problems.push(`${at}: pinyin has ${syllableCount(e.pinyin)} syllables for ${hanCount} characters`); continue; }
    const problem = pinyinProblem(e.zh, e.pinyin);
    if (problem && allowlist[e.id] !== referenceSyllables(e.zh).join(' ')) {
      problems.push(`${at}: ${e.zh} "${e.pinyin}" disagrees with pinyin-pro "${referenceSyllables(e.zh).join(' ')}" (${problem})`);
    }
    if (!problem && allowlist[e.id] !== undefined) problems.push(`${at}: allowlisted but pinyin-pro now agrees; remove it from the allowlist`);
  }
  for (const id of Object.keys(allowlist)) if (!seen.has(id)) problems.push(`allowlist names unknown entry "${id}"`);
  for (const id of topicIds) if (!used.has(id)) problems.push(`topic "${id}" has no entries`);
  return problems;
}

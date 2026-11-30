/**
 * Compares what speech recognition heard with the phrase the learner was meant to say
 * (sayback#8). The result is a guide, not a grade: recognisers mishear, normalise tones poorly
 * and pick the likelier word, so "close" and "missed" mean "worth another try", nothing more.
 *
 * Mandarin is compared as characters first (identical characters always match), then as
 * syllables with tones, so a homophone or a tone-sandhi variant still counts. Pinyin for the
 * heard text comes from pinyin-pro (MIT); the expected side uses the pack's own tone-marked pinyin.
 */
import { pinyin } from 'pinyin-pro';

export type Level = 'match' | 'close' | 'missed';
/** One expected syllable (Mandarin) or word (English) that was not said as expected. */
export type Diff = { text: string; kind: 'tone' | 'wrong' | 'missing' };
export type CheckResult = { level: Level; /** The transcript that matched best, or '' when nothing was heard. */ heard: string; diffs: Diff[] };
export type Expected = { text: string; /** Tone-marked pinyin, as in the phrase pack. Mandarin only. */ pinyin?: string };

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const ZH_DIGITS = '零一二三四五六七八九';

/** Numbers of one or two digits are read as numbers, anything longer (or with a leading zero) digit by digit. */
const spoken = (digits: string) => digits.length > 2 || (digits.length === 2 && digits[0] === '0');

function enNumber(digits: string): string {
  if (spoken(digits)) return [...digits].map((d) => ONES[Number(d)]).join(' ');
  const n = Number(digits);
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function zhNumber(digits: string): string {
  if (spoken(digits)) return [...digits].map((d) => ZH_DIGITS[Number(d)]).join('');
  const n = Number(digits);
  if (n < 10) return ZH_DIGITS[n];
  if (n < 20) return `十${n % 10 ? ZH_DIGITS[n % 10] : ''}`;
  return `${ZH_DIGITS[Math.floor(n / 10)]}十${n % 10 ? ZH_DIGITS[n % 10] : ''}`;
}

// ---- English ----

const CONTRACTIONS: [RegExp, string][] = [
  [/\bcan't\b/g, 'can not'], [/\bwon't\b/g, 'will not'], [/\blet's\b/g, 'let us'], [/\bi'm\b/g, 'i am'],
  [/\b(it|that|what|there|here|where|how|he|she|who)'s\b/g, '$1 is'],
  [/n't\b/g, ' not'], [/'re\b/g, ' are'], [/'ve\b/g, ' have'], [/'ll\b/g, ' will'], [/'d\b/g, ' would'],
];

/** Lower case, full-width folded, contractions and digits spelled out, punctuation gone. */
export function normalizeEnglish(text: string): string[] {
  let t = text.normalize('NFKC').toLowerCase().replace(/[‘’`´]/g, "'");
  for (const [re, to] of CONTRACTIONS) t = t.replace(re, to);
  t = t.replace(/\d+/g, (d) => ` ${enNumber(d)} `).replace(/[^\p{L}\p{N}\s]/gu, ' ');
  return t.split(/\s+/).filter(Boolean);
}

// ---- Mandarin ----

/** The Han characters of a text, with digits written as characters. */
export function normalizeMandarin(text: string): string {
  return text.normalize('NFKC').replace(/\d+/g, zhNumber).replace(/[^\p{Script=Han}]/gu, '');
}

type Syllable = {
  /** Letters without tone, ü written v. */
  base: string;
  /** 1 to 4, or 0 for the neutral tone. */
  tone: number;
  /** As shown to the learner. */
  shown: string;
  char: string;
};

const TONE_MARKS: Record<string, number> = { '\u0304': 1, '\u0301': 2, '\u030c': 3, '\u0300': 4 };

/** Splits tone-marked pinyin into letters, each with its tone mark, ü as v. */
function pinyinUnits(text: string): { letter: string; tone: number }[] {
  const nfd = text.toLowerCase().normalize('NFD').replace(/u\u0308/g, 'v');
  return (nfd.match(/[a-z][\u0300-\u036f]*/g) ?? []).map((u) => {
    const mark = [...u.slice(1)].find((c) => c in TONE_MARKS);
    return { letter: u[0], tone: mark ? TONE_MARKS[mark] : 0 };
  });
}

const baseOf = (shown: string) => pinyinUnits(shown).map((u) => u.letter).join('');
const toneOf = (shown: string) => pinyinUnits(shown).find((u) => u.tone)?.tone ?? 0;
const syllable = (shown: string, char: string): Syllable => ({ base: baseOf(shown), tone: toneOf(shown), shown, char });

/** Per-character syllables of Han text, tones as spoken in isolation (sandhi is handled in the comparison). */
function syllablesOf(han: string): Syllable[] {
  const shown = pinyin(han, { type: 'array', toneType: 'symbol', toneSandhi: false, nonZh: 'removed' });
  return [...han].map((c, i) => syllable(shown[i] ?? '', c));
}

/**
 * The expected syllables: the pack's pinyin cut into one syllable per character, which keeps its
 * neutral tones and sandhi spellings (bú kèqi). If the pack's letters do not line up with the
 * characters, falls back to pinyin-pro's reading of the characters.
 */
export function expectedSyllables(zh: string, packPinyin?: string): Syllable[] {
  const han = normalizeMandarin(zh);
  const fallback = syllablesOf(han);
  if (!packPinyin) return fallback;
  const units = pinyinUnits(packPinyin);
  const out: Syllable[] = [];
  let at = 0;
  for (const s of fallback) {
    const take = units.slice(at, at + s.base.length);
    if (take.map((u) => u.letter).join('') !== s.base) return fallback;
    out.push({ base: s.base, tone: take.find((u) => u.tone)?.tone ?? 0, shown: '', char: s.char });
    at += s.base.length;
  }
  if (at !== units.length) return fallback;
  return out.map((s) => ({ ...s, shown: s.tone ? toneMarked(s.base, s.tone) : s.base }));
}

/** Writes a base syllable with its tone mark (on a, e, o, or the last of i/u/v, per the usual rule). */
function toneMarked(base: string, tone: number): string {
  const marks = ['', '\u0304', '\u0301', '\u030c', '\u0300'];
  const i = base.includes('a') ? base.indexOf('a') : base.includes('e') ? base.indexOf('e') : base.includes('ou') ? base.indexOf('o')
    : base.includes('o') ? base.indexOf('o') : Math.max(base.lastIndexOf('i'), base.lastIndexOf('u'), base.lastIndexOf('v'));
  return [...base].map((c, k) => { const ch = c === 'v' ? 'ü' : c; return k === i ? (ch + marks[tone]).normalize('NFC') : ch; }).join('');
}

type Cell = { cost: number; kind: 'ok' | 'tone' | 'wrong' | 'missing' | 'extra' };

/** How well one heard syllable stands in for an expected one: cost and kind. */
function syllableCost(e: Syllable, h: Syllable, next?: Syllable): Cell {
  if (e.base !== h.base) return { cost: 1, kind: 'wrong' };
  if (e.tone === h.tone || e.tone === 0) return { cost: 0, kind: 'ok' }; // The neutral tone is easily lost: any tone passes.
  // Tone sandhi: 3 + 3 is said 2 + 3; 不 is bú before a 4th tone; 一 is yī, yí or yì.
  if (e.tone + h.tone === 5 && Math.min(e.tone, h.tone) === 2 && next && (next.tone === 3 || next.tone === 2)) return { cost: 0, kind: 'ok' };
  if ((e.char === '不' || e.char === '一') && [1, 2, 4].includes(h.tone)) return { cost: 0, kind: 'ok' };
  return { cost: 0.5, kind: 'tone' };
}

/** Cheapest alignment of the heard sequence to the expected one; one verdict per expected item. */
function align<T>(expected: T[], heard: T[], pair: (e: T, h: T, next?: T) => Cell): { cost: number; marks: Cell[] } {
  const n = expected.length, m = heard.length;
  const d: number[][] = Array.from({ length: n + 1 }, () => Array<number>(m + 1).fill(0));
  for (let i = 1; i <= n; i++) d[i][0] = i;
  for (let j = 1; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    d[i][j] = Math.min(d[i - 1][j - 1] + pair(expected[i - 1], heard[j - 1], expected[i]).cost, d[i - 1][j] + 1, d[i][j - 1] + 1);
  }
  const marks: Cell[] = Array.from({ length: n }, () => ({ cost: 1, kind: 'missing' }));
  let i = n, j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0) {
      const c = pair(expected[i - 1], heard[j - 1], expected[i]);
      if (d[i][j] === d[i - 1][j - 1] + c.cost) { marks[i - 1] = c; i--; j--; continue; }
    }
    if (i > 0 && d[i][j] === d[i - 1][j] + 1) { marks[i - 1] = { cost: 1, kind: 'missing' }; i--; } else j--;
  }
  return { cost: d[n][m], marks };
}

const levelOf = (cost: number, marks: Cell[]): Level => {
  if (cost === 0) return 'match';
  const toneOnly = marks.every((c) => c.kind === 'ok' || c.kind === 'tone') && cost === marks.filter((c) => c.kind === 'tone').length * 0.5;
  return toneOnly || (marks.length >= 3 && cost <= 1) ? 'close' : 'missed';
};

const rank: Record<Level, number> = { match: 0, close: 1, missed: 2 };

function checkMandarin(expected: Expected, heard: string): { result: CheckResult; cost: number } {
  const want = normalizeMandarin(expected.text);
  const got = normalizeMandarin(heard);
  if (got === want) return { result: { level: 'match', heard, diffs: [] }, cost: 0 };
  const exp = expectedSyllables(expected.text, expected.pinyin);
  const { cost, marks } = align(exp, syllablesOf(got), syllableCost);
  const diffs: Diff[] = marks.flatMap((c, i): Diff[] => (c.kind === 'ok' ? [] : [{ text: `${exp[i].shown} ${exp[i].char}`, kind: c.kind === 'tone' ? 'tone' : c.kind === 'wrong' ? 'wrong' : 'missing' }]));
  return { result: { level: levelOf(cost, marks), heard, diffs }, cost };
}

function checkEnglish(expected: Expected, heard: string): { result: CheckResult; cost: number } {
  const exp = normalizeEnglish(expected.text);
  const { cost, marks } = align(exp, normalizeEnglish(heard), (e, h): Cell => (e === h ? { cost: 0, kind: 'ok' } : { cost: 1, kind: 'wrong' }));
  const diffs: Diff[] = marks.flatMap((c, i): Diff[] => (c.kind === 'ok' ? [] : [{ text: exp[i], kind: c.kind === 'wrong' ? 'wrong' : 'missing' }]));
  return { result: { level: levelOf(cost, marks), heard, diffs }, cost };
}

/** Checks every alternative the recogniser offered and reports the best one. */
export function checkPhrase(lang: 'zh' | 'en', expected: Expected, alternatives: string[]): CheckResult {
  const heard = alternatives.filter((a) => a.trim());
  if (!heard.length) return { level: 'missed', heard: '', diffs: [] };
  const check = lang === 'zh' ? checkMandarin : checkEnglish;
  const scored = heard.map((h) => check(expected, h));
  return scored.reduce((best, s) => (rank[s.result.level] < rank[best.result.level] || (s.result.level === best.result.level && s.cost < best.cost) ? s : best)).result;
}

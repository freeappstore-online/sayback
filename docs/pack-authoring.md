# Authoring the phrase pack

The pack is `web/src/data/packs/en-zh-v1.json`: a list of `topics` and a list of `entries`. Everything the app shows
(filters, queue, pinyin) and everything that is rendered or queued as audio comes from it. Entries are written by
hand; `web/src/data/packs.test.ts` is the gate.

## Entry fields

```json
{ "id": "where-station", "en": "Where is the station?", "zh": "车站在哪里？", "pinyin": "chēzhàn zài nǎli?",
  "topic": "travel", "difficulty": "beginner", "type": "phrase" }
```

- **id**: stable and kebab-case (`a-z`, `0-9`, single hyphens). Taken from the English text, shortened to about six
  words, and made unique by adding the topic if needed (`book`, `book-hobbies`). **Never change an id and never reuse
  one**: ids name the audio files (`<id>-en.m4a`, `<id>-zh.m4a`), the platform job keys (`<id>-en`, `<id>-zh`) and the
  learner's saved history. To change the wording of an entry, edit `en`/`zh`; the audio then needs `--force` (below).
  To retire an entry, delete it and leave its id unused.
- **en**: natural English, capitalised like a sentence, no final full stop; keep `?` and `!`. Words are capitalised
  (`Water`). Prefer full forms over contractions (`I am`, `It is`), as the existing entries do.
- **zh**: original, everyday Mainland Mandarin in simplified characters, with full-width punctuation (`，？！`). Only
  Chinese characters and punctuation: no digits, Latin letters or erhua (儿) spellings, which the pinyin check and
  the speech comparison cannot align. Do not copy textbook dialogues.
- **pinyin**: see below.
- **topic**: the `id` of one of the pack's `topics`.
- **difficulty**: `beginner`, `intermediate` or `advanced`.
- **type**: `phrase` (a sentence or fixed expression) or `word` (one lexical item, even if it takes two or three
  characters).
- **core** (optional, `true`): the entry's two recordings are precached with the app, so it works offline before the
  learner downloads everything. Only the original 32 entries are core. Leave it off for new batches.

### Difficulty

- **beginner**: survival words and short sentences, roughly HSK 1-2 (greetings, numbers, ordering, asking the way).
- **intermediate**: longer sentences, everyday situations, compound words, roughly HSK 3-4.
- **advanced**: abstract or formal wording, patterns such as 虽然...但是, 把/被, and sayings (chengyu and proverbs).

A batch should give each topic a mix of words and phrases, mostly beginner and intermediate, with a few advanced.

### Topics

`topics` is an ordered list of `{ "id": "time", "label": "Time and dates" }`. The order is the order of the filter chips
and of the Profile choice; the app derives both from this list, so nothing else needs editing to add a topic. Every
topic must have at least one entry (the test fails otherwise).

### Pinyin

Tone-marked, lower case, written to cite each syllable's tone **as pronounced alone**, with these conventions (the
original 32 entries follow them):

- Words are written together and separated by spaces: `bù hǎoyìsi`, `qǐng gěi wǒ yì zhāng piào`. Particles and
  measure words stay separate (`le`, `de`, `ma`, `ge`); 们 and 子 are attached (`wǒmen`, `zhuōzi`).
- The neutral tone has no mark (`xièxie`, `kèqi`, `ma`).
- **Third-tone sandhi is not written**: `nǐ hǎo`, not `ní hǎo`.
- **不 and 一 are written with their changed tones**: `bú kèqi`, `bú yào` (不 before a fourth tone), `yì zhāng`,
  `yí ge`, `yìqǐ` (一 before a fourth tone is `yí`, before the others `yì`). 一 stays `yī` when counting or ending a
  word (`shíyī`, `dì yī`, `yīyuè`). 不 in a potential complement is neutral: `tīng bu dǒng`.
- Use `'` where a syllable starting with a vowel follows another syllable: `wǎn'ān`, `nǚ'ér`, `shí'èr`.
- Punctuation: `,` `?` `!` attached to the previous word; Chinese punctuation is not repeated in the pinyin.
- Proper names are capitalised (`Zhōngwén`, `Běijīng`). A four-character saying is written as two words.
- Write ü as ü (`nǚ`, `lǜ`, `lüè`).

## The validation test

`pnpm --filter @sayback/web test` runs `packs.test.ts`, built on `packValidation.ts`. It fails on:

- duplicate or non-kebab ids; missing or empty fields; an unknown topic, difficulty or type; empty text;
- `zh` with anything but Chinese characters and punctuation;
- a pinyin syllable count (vowel groups, so spaces and word breaks do not matter) that differs from the number of
  characters;
- pinyin that disagrees with [pinyin-pro](https://github.com/zh-lx/pinyin-pro) for that text: a different syllable, or
  a different tone. Neutral tones in the pack are accepted anywhere, and 不 and 一 are checked against the sandhi rule
  above instead.
- a missing or empty bundled recording for either language, and an allowlist entry that is stale.

pinyin-pro is wrong on some polyphonic characters and some neutral tones. **Check every disagreement against a
dictionary before touching anything.** If the pack is right, record pinyin-pro's reading in
`web/src/data/packs/en-zh-v1.allowlist.json`:

```json
{ "i-feel-like-throwing-up": "wǒ xiǎng tǔ" }
```

The value is what pinyin-pro says, so the entry is re-reviewed if pinyin-pro or the text changes, and the test fails
when pinyin-pro starts to agree. If pinyin-pro is right, fix the pack. A reading whose letters (not only tone) differ
from pinyin-pro (for example 得 děi, 着 zháo, 还 huán) is also compared by the pronunciation check (`speech/compare.ts`),
which falls back to pinyin-pro's reading; prefer wording that avoids such a case when the meaning allows.

Watch the polyphonic characters in particular: 行 (xíng/háng), 长 (cháng/zhǎng), 了 (le/liǎo), 得 (de/dé/děi),
地 (de/dì), 还 (hái/huán), 都 (dōu/dū), 便 (biàn/pián), 重 (zhòng/chóng), 觉 (jué/jiào), 乐 (lè/yuè), 好 (hǎo/hào),
会 (huì/kuài), 差 (chà/chā/chāi), 假 (jiǎ/jià), 着 (zhe/zháo), 处 (chù/chǔ), 空 (kōng/kòng), 待 (dài/dāi), 教 (jiāo/jiào).

## Conversations

`conversations` in the same pack file is a list of everyday dialogs. **conversation** is a value of the Type filter,
which takes any number of types (sayback#34): All (none selected) or phrase + conversation queue the entries first,
then the lines of every conversation matching the topic, difficulty and audio filters, each under its title in the
queue list. With conversation selected, the Filters sheet can also narrow to one conversation. A conversation's lines
always play in order as one block (Shuffle moves whole conversations). After its last line the session stops
(`Conversation complete`), or replays it with Loop, unless Profile > **Continue to the next conversation** is on. Each
line is played with the current pattern, speeds, hands-free and pronunciation check, and the card shows who speaks.

```json
{ "id": "doctor", "title": "At the doctor", "topic": "health", "difficulty": "intermediate",
  "lines": [ { "id": "doctor-1", "speaker": "A", "en": "Where do you feel unwell?", "zh": "你哪里不舒服？",
               "pinyin": "nǐ nǎli bù shūfu?" }, ... ] }
```

- **Dialog**: `id` kebab-case; `title` in English (shown in the picker); `topic` and `difficulty` as for entries (they
  drive the Topic and Difficulty filters; the Type filter does not apply). Write 6 to 20 lines (the test's bounds), one
  situation, original wording (no textbook dialogues), both speakers `A` and `B` in turn. Longer dialogs (12 to 20
  lines) should tell a small story, with some humour or a twist. The pack has 72: short 7-8 line dialogs from the first
  batch and longer ones at every level, 24 beginner, 26 intermediate and 22 advanced (beginner 8 to 12 lines of simple sentences; advanced with idioms and chengyu
  where natural), at least 5 per difficulty.
  The latest batch adds twelve 12-line stories, including a cat taking over a meeting, a dumpling apprentice, and a
  meeting about reducing meetings.
- **Line**: `id` is `<dialog id>-<n>` and follows the entry id rules: kebab-case, **never changed or reused**, and
  unique across all entries and lines, because it is the platform job key (`doctor-1-en`, `doctor-1-zh`). `speaker` is
  `A` or `B`; `en`, `zh` and `pinyin` follow the entry rules above (full-width Chinese punctuation, Chinese characters
  only, tone-marked pinyin by the same conventions) and are checked against pinyin-pro by the same test, including the
  allowlist, which is keyed by line id.
- Lines have **no bundled recording** (`clipsFor` does not ask for one). Until the platform has generated them they play
  the browser's voice. Job building (`packJobs` in `web/src/audio/phraseJobs.mjs`, used by `scripts/community.mjs`)
  queues every line like an entry, in every set of `web/src/audio/config.json`. Run the **Community generation jobs**
  workflow after adding or rewording lines (changed text needs a new line id, as for entries).
- Both speakers use the language's single voice per set for now; a second voice for B needs its own set of jobs.

## Adding a batch

1. Append entries to `entries` in the pack (new topics go in `topics`, in the order you want them shown). Keep the
   existing ids and order.
2. Run the test and fix or allowlist each disagreement as above.
3. Typecheck, test, build and run the end-to-end tests, then push to `main`.
4. After the deploy succeeds, run the **Community generation jobs** workflow on `main` to request the audio. It queues
   one job per entry and language, keyed `<id>-en` and `<id>-zh`. Keys are idempotent: jobs that already exist are
   reported as such and not duplicated, so only the new entries become new jobs. **Never render audio locally**; the
   whole flow is `docs/audio-generation.md`. New entries have no bundled recording.

## Offline

Only the `core` entries' recordings are precached (about 0.6 MB). Every other recording is cached the first time it is
played, and Profile > Offline has **Download all for offline**, which stores the rest (the platform recording where the
platform has one, otherwise the bundled one) so the whole pack plays without a connection.

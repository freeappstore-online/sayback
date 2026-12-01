/**
 * Fetch human recordings of pack texts from sources whose licence allows redistribution here (sayback#23).
 *
 * usage: node scripts/human-audio.mjs [--dry-run] [--lang en|zh] [--tatoeba]
 *
 * Source 1, always: Lingua Libre pronunciations on Wikimedia Commons (`Category:Lingua Libre pronunciation-cmn` and
 * `-eng`). Only files whose Commons licence is CC0, CC BY or CC BY-SA are used (anything else, or an unreadable
 * licence, is skipped). A file matches a pack text only when its recorded word or phrase is that text (ignoring case and
 * end punctuation); nothing is relabelled. One recording per pack key (`hello-zh`), CC0 first, then CC BY, then CC BY-SA,
 * then by file name.
 * Source 2, with --tatoeba: Tatoeba sentence audio, only the recordings whose own licence is CC0 or CC BY. At the time of
 * writing Tatoeba's Mandarin audio has no licence recorded (or CC BY-NC), so none qualifies; the scan is slow.
 *
 * Downloads each match, converts it to AAC .m4a (converting a downloaded human recording is not generating audio) into
 * web/public/audio/human/<key>.m4a, and writes the provenance manifest web/src/audio/human.json. Needs ffmpeg.
 * Re-running keeps files that already exist. Audio is never generated: docs/audio-generation.md.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packJobs } from '../web/src/audio/phraseJobs.mjs';

const OUT = new URL('../web/public/audio/human/', import.meta.url);
const MANIFEST = new URL('../web/src/audio/human.json', import.meta.url);
const PACK = new URL('../web/src/data/packs/en-zh-v1.json', import.meta.url);
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
// Generic agent, no personal details.
const HEADERS = { 'User-Agent': 'sayback-human-audio/1.0 (+https://github.com/freeappstore-online/sayback)' };
const CATEGORY = { zh: { category: 'Lingua Libre pronunciation-cmn', code: 'cmn' }, en: { category: 'Lingua Libre pronunciation-eng', code: 'eng' } };
const RANK = { 'CC0': 0, 'CC BY': 1, 'CC BY-SA': 2 };

/** The family of a Commons licence short name (`CC BY-SA 4.0` is `CC BY-SA`), or undefined when it is not allowed. */
export function licenceFamily(name) {
  const m = /^(CC0|CC BY-SA|CC BY)(?: \d+(?:\.\d+)?)?(?: [A-Z]{2,3})?$/.exec(String(name ?? '').trim());
  return m ? m[1] : undefined;
}

/** Comparable form of a text: case and end punctuation do not change what is said. */
export function normalise(text) {
  return String(text).normalize('NFC').trim().replace(/[\s.!?,;:。！？，；：、]+$/u, '').toLowerCase();
}

/** The speaker and recorded text of a Lingua Libre file name (`LL-Q9192 (cmn)-Speaker-text.wav`). Speakers with a hyphen are not parsed. */
export function parseTitle(title, code) {
  const m = new RegExp(`^File:LL-Q\\d+ \\(${code}\\)-([^-]+)-(.+)\\.(?:wav|flac|ogg|mp3)$`, 'u').exec(title);
  return m ? { speaker: m[1], text: m[2] } : undefined;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await fetch(url, { headers: HEADERS });
    if (response.ok) return response.json();
    if (response.status !== 429 && response.status < 500) throw new Error(`${response.status} ${url}`);
    await sleep(2000 * (attempt + 1));
  }
  throw new Error(`gave up on ${url}`);
}

/** Titles of every file in a Commons category whose recorded text is one of `wanted` (normalised text → keys). */
async function commonsCandidates(lang, wanted) {
  const { category, code } = CATEGORY[lang];
  const found = [];
  let cont = '';
  let seen = 0;
  do {
    const url = `${COMMONS}?action=query&format=json&list=categorymembers&cmtitle=${encodeURIComponent(`Category:${category}`)}&cmtype=file&cmlimit=500&cmprop=title${cont}`;
    const json = await getJson(url);
    for (const { title } of json.query.categorymembers) {
      seen++;
      const parsed = parseTitle(title, code);
      if (parsed && wanted.has(normalise(parsed.text))) found.push({ title, ...parsed });
    }
    cont = json.continue ? `&cmcontinue=${encodeURIComponent(json.continue.cmcontinue)}` : '';
    await sleep(150);
  } while (cont);
  console.log(`${lang}: ${seen} Commons files in the category, ${found.length} with a pack text`);
  return found;
}

const strip = (html) => String(html ?? '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').trim();

/** Licence, speaker and URLs of the candidates, 50 titles per request. */
async function commonsInfo(candidates) {
  const info = new Map();
  for (let i = 0; i < candidates.length; i += 50) {
    const titles = candidates.slice(i, i + 50).map((c) => c.title).join('|');
    const url = `${COMMONS}?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiextmetadatafilter=LicenseShortName|Artist&titles=${encodeURIComponent(titles)}`;
    const json = await getJson(url);
    for (const page of Object.values(json.query.pages)) {
      const ii = page.imageinfo?.[0];
      if (!ii) continue;
      const meta = ii.extmetadata ?? {};
      const speaker = /Speaker:\s*(.*?)(?:<\/li>|$)/s.exec(meta.Artist?.value ?? '')?.[1];
      info.set(page.title, {
        licence: meta.LicenseShortName?.value,
        speaker: strip(speaker) || undefined,
        download: ii.url,
        sourceUrl: ii.descriptionurl,
      });
    }
    await sleep(150);
  }
  return info;
}

/** Tatoeba audio (CC0 or CC BY only) as { text, speaker, licence, download, sourceUrl } for texts in `wanted`. */
async function tatoebaCandidates(lang, wanted) {
  const code = lang === 'zh' ? 'cmn' : 'eng';
  const found = [];
  let url = `https://api.tatoeba.org/unstable/audios?lang=${code}&limit=500`;
  while (url) {
    const json = await getJson(url);
    for (const audio of json.data) {
      const family = licenceFamily(String(audio.license ?? '').replace(/ \d\.\d FR$/, ''));
      if (family !== 'CC0' && family !== 'CC BY') continue;
      if (!wanted.has(normalise(audio.sentence.text))) continue;
      found.push({ text: audio.sentence.text, speaker: audio.author, licence: audio.license, download: audio.download_url, sourceUrl: `https://tatoeba.org/sentences/show/${audio.sentence.id}` });
    }
    url = json.paging?.has_next ? json.paging.next : '';
    await sleep(150);
  }
  console.log(`${lang}: ${found.length} Tatoeba recordings with a pack text and a CC0/CC BY licence`);
  return found;
}

async function convert(url, target) {
  const dir = mkdtempSync(join(tmpdir(), 'sayback-human-'));
  const raw = join(dir, 'in');
  try {
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(url, { headers: HEADERS });
      if (response.ok) {
        writeFileSync(raw, Buffer.from(await response.arrayBuffer()));
        break;
      }
      // Rate limited: wait as long as asked, then try again.
      if (response.status !== 429 || attempt >= 6) throw new Error(`${response.status} ${url}`);
      await sleep(Math.max(1, Number(response.headers.get('retry-after')) || 0) * 1000 * attempt);
    }
    // Mono AAC at 48 kbit/s is plenty for speech and keeps the repository small.
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', raw, '-ac', '1', '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', target], { stdio: 'inherit' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  await sleep(250);
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const only = process.argv.includes('--lang') ? process.argv[process.argv.indexOf('--lang') + 1] : undefined;
  const pack = JSON.parse(readFileSync(PACK, 'utf8'));
  const manifest = {};
  const chosen = [];
  for (const lang of ['en', 'zh']) {
    if (only && only !== lang) continue;
    // normalised text → job keys; the learner's own phrases are not in the pack.
    const wanted = new Map();
    for (const job of packJobs(pack, lang)) {
      const text = normalise(job.input.text);
      wanted.set(text, [...(wanted.get(text) ?? []), job.key]);
    }
    const candidates = [];
    const infos = await commonsInfo(await commonsCandidates(lang, wanted));
    for (const [title, i] of infos) {
      const family = licenceFamily(i.licence);
      const parsed = parseTitle(title, CATEGORY[lang].code);
      if (family && parsed && i.speaker) candidates.push({ ...i, family, text: parsed.text, title, source: 'Lingua Libre on Wikimedia Commons' });
      else console.log(`skipped (licence ${i.licence ?? 'unknown'}, speaker ${i.speaker ?? 'unknown'}): ${title}`);
    }
    if (process.argv.includes('--tatoeba')) {
      for (const t of await tatoebaCandidates(lang, wanted)) {
        candidates.push({ ...t, family: licenceFamily(t.licence.replace(/ \d\.\d FR$/, '')), title: `tatoeba-${t.sourceUrl}`, source: 'Tatoeba' });
      }
    }
    candidates.sort((a, b) => RANK[a.family] - RANK[b.family] || a.title.localeCompare(b.title));
    const taken = new Set();
    for (const c of candidates) {
      for (const key of wanted.get(normalise(c.text)) ?? []) {
        if (taken.has(key)) continue;
        taken.add(key);
        chosen.push({ key, ...c });
      }
    }
  }
  chosen.sort((a, b) => a.key.localeCompare(b.key));
  mkdirSync(OUT, { recursive: true });
  let bytes = 0;
  for (const c of chosen) {
    const file = new URL(`${c.key}.m4a`, OUT);
    try {
      if (!dryRun && !existsSync(file)) await convert(c.download, file.pathname);
    } catch (error) {
      // A recording that cannot be fetched is left out; a re-run tries it again.
      rmSync(file, { force: true });
      console.log(`failed, left out: ${c.key}: ${error.message}`);
      continue;
    }
    if (!dryRun) bytes += statSync(file).size;
    // Kept small, it is bundled with the app: the file is `/audio/human/<key>.m4a`, and the app derives the source name and licence link.
    manifest[c.key] = { speaker: c.speaker, licence: c.licence, sourceUrl: c.sourceUrl };
    console.log(`${c.key}: ${c.speaker}, ${c.licence}, ${c.source}`);
  }
  const counts = {};
  for (const m of Object.values(manifest)) counts[`${new URL(m.sourceUrl).host} / ${m.licence}`] = (counts[`${new URL(m.sourceUrl).host} / ${m.licence}`] ?? 0) + 1;
  console.log(`${Object.keys(manifest).length} human recording(s)`, counts, dryRun ? '' : `${(bytes / 1024).toFixed(0)} KiB`);
  if (!dryRun && !only) writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  else if (!dryRun) console.log('--lang given: the manifest is not rewritten');
}

if (import.meta.url === `file://${process.argv[1]}`) await main();

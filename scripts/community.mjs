/**
 * Queue every phrase recording as a community TTS job (sayback#2).
 *
 * usage: node scripts/community.mjs [--dry-run]
 *
 * One job set per language, configured in web/src/audio/config.json (Kokoro v1.0, audio/mp4).
 * A language without a `communitySet` gets one created and its id written back there (the
 * workflow commits it). One job per pack entry and language, keyed `<entry id>-<lang>`.
 * The platform is called with this workflow run's GitHub OIDC token, which it accepts only from
 * main of this repository. --dry-run lists the jobs and calls nothing.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { phraseJobs } from '../web/src/audio/phraseJobs.mjs';

const API = 'https://api.freeappstore.online';
const APP = 'sayback';
const CONFIG = new URL('../web/src/audio/config.json', import.meta.url);
const PACK = new URL('../web/src/data/packs/en-zh-v1.json', import.meta.url);
const MAX_BYTES = 25_000_000;
const BATCH_JOBS = 500;

async function oidcToken() {
  const requestUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const requestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!requestUrl || !requestToken) {
    throw new Error('Missing Actions OIDC environment. Run this from the community-generation workflow.');
  }
  const response = await fetch(`${requestUrl}&audience=${encodeURIComponent(API)}`, {
    headers: { Authorization: `Bearer ${requestToken}` },
  });
  if (!response.ok) throw new Error(`OIDC ${response.status} ${await response.text()}`);
  const body = await response.json();
  if (typeof body.value !== 'string' || !body.value) throw new Error('OIDC response had no token');
  return body.value;
}

async function call(token, path, body) {
  const response = await fetch(`${API}/v1${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      // Cloudflare refuses the runtime's default agent (error 1010).
      'User-Agent': 'sayback-community-generation (+https://github.com/freeappstore-online/sayback)',
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`POST ${path}: ${response.status} ${text}`);
  return JSON.parse(text);
}

const dryRun = process.argv.includes('--dry-run');
const pack = JSON.parse(readFileSync(PACK, 'utf8'));
const config = JSON.parse(readFileSync(CONFIG, 'utf8'));
const languages = Object.keys(config.sets);

for (const lang of languages) {
  const jobs = phraseJobs(pack.entries, lang);
  const set = config.sets[lang];
  console.log(`${lang}: ${jobs.length} job(s), voice ${set.voice}, set ${set.communitySet || '(to be created)'}`);
  if (dryRun) {
    for (const job of jobs) console.log(`  ${job.key}: ${job.input.text}`);
  }
}
if (dryRun) process.exit(0);

const token = await oidcToken();
for (const lang of languages) {
  const jobs = phraseJobs(pack.entries, lang);
  const set = config.sets[lang];
  if (!set.communitySet) {
    const created = await call(token, `/apps/${APP}/generation/sets`, {
      kind: 'tts',
      model: config.engine,
      modelVersion: 'v1.0',
      params: { voice: set.voice },
      language: set.language,
      formats: ['audio/mp4'],
      maxBytes: MAX_BYTES,
      replicas: 1,
    });
    set.communitySet = created.set.id;
    // Written at once, so a failure later still leaves the id for the commit step.
    writeFileSync(CONFIG, `${JSON.stringify(config, null, 2)}\n`);
    console.log(`created ${lang} job set ${set.communitySet}`);
  }
  const status = {};
  for (let at = 0; at < jobs.length; at += BATCH_JOBS) {
    const result = await call(token, `/apps/${APP}/generation/sets/${set.communitySet}/jobs`, {
      jobs: jobs.slice(at, at + BATCH_JOBS),
    });
    for (const job of result.jobs) status[job.status] = (status[job.status] ?? 0) + 1;
  }
  console.log(`${lang} set ${set.communitySet}: ${Object.entries(status).sort().map(([name, count]) => `${count} ${name}`).join(', ')}`);
}

# Sayback

Listen, think, and say it back: English and Mandarin phrase practice. Live at https://sayback.freeappstore.online.

## Phrase pack

`web/src/data/packs/en-zh-v1.json` holds the topics and the entries (words and phrases, three difficulty levels).
How to write entries, the validation test and how to add a batch: `docs/pack-authoring.md`.

Offline: the first 32 ("core") entries' recordings are precached with the app; every other recording is cached
when it is first played, and Profile > Offline > **Download all for offline** saves the rest (with progress) so the
whole pack plays without a connection. Platform recordings are preferred over bundled ones in both cases.

## Phrase audio

Each phrase has two recordings, one per language. The app plays, in this order:

1. the platform's verified community recording, when the set's public manifest lists one for the entry;
2. otherwise the bundled recording in `web/public/audio/en-zh-v1/` (made locally by `scripts/generate-audio.py`, which renders only the missing files, with the voices of `config.json`; Mandarin goes through misaki's G2P, `scripts/kokoro_zh.py`).

The app shows which one is playing, caches the platform recordings for offline use (service worker
runtime cache, filled when the app loads), and keeps the "pronunciation has not yet been reviewed" notice.
The manifest is `GET /v1/apps/sayback/generation/sets/<set id>/manifest`; see the platform's
`docs/community-generation.md`.

### Job sets

`web/src/audio/config.json` holds one job set per language (Kokoro `v1.0`, `audio/mp4`):

| Language | `language` | Voice |
|---|---|---|
| English | `en` | `af_heart` |
| Mandarin | `zh` | `zm_yunxi` |

There is one job per pack entry and language, keyed `<entry id>-<lang>` (for example `hello-zh`), with the
entry's text as input. Job building is `web/src/audio/phraseJobs.mjs`.

**Runners.** Mandarin (`zh`, `zf_`/`zm_` voices) is generated only by the Android, iOS and desktop runners.
The browser runner speaks English only, so Mandarin jobs wait for a phone or the desktop app, and until one
accepts a job that phrase plays its bundled recording.

### Queueing jobs

Run the **Community generation jobs** workflow (Actions, `workflow_dispatch`, branch `main`). It calls the
platform with the run's GitHub OIDC token, creates the sets that have no `communitySet` yet, queues every
job (existing jobs are left as they are), commits new set ids to `web/src/audio/config.json` and starts a
deploy. Tick `dry_run` to list the jobs without calling the platform. Locally, `node scripts/community.mjs --dry-run`
does the same listing.

Run it again after adding pack entries. A different voice is a different set: clear that language's
`communitySet` and set `voice` first. The app must be opted in to generation on the platform.

The bundled recordings stay as the fallback; their folder and format (AAC in MP4, `.m4a`) are named once, in
`bundledUrl` in `web/src/audio/clips.ts`.

## Pronunciation check

Optional (Profile > Practice > Speech recognition), off by default. After the target phrase has played, Sayback
listens with the browser's `SpeechRecognition` (`zh-CN` or `en-US`, matching the target) during the practice pause
(plus 2.5 s) and shows Match, Close or Missed with the syllables or words that differed. It is a guide, not a grade.
Comparison is `web/src/speech/compare.ts`: Mandarin by characters, then by toned pinyin (the pack's pinyin for the
expected side, [pinyin-pro](https://github.com/zh-lx/pinyin-pro) (MIT) for the transcript, loaded only when the
check is used), with neutral-tone, 3+3, 不 and 一 sandhi allowances; English by normalised words. Recognition accuracy
on real devices has not been verified.

## Develop

```bash
pnpm install
pnpm dev
pnpm typecheck && pnpm test && pnpm build
cd web && pnpm test:e2e   # needs a build; serves pnpm preview on 4173
```

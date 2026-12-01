# Audio generation: the platform generates, we never do

**Rule (owner decision, #24): Sayback never renders audio locally.** No TTS model is run on a developer machine or in CI
to make app audio, and no new recording is committed to `web/public/audio/`. Every recording is *requested* from the
FreeAppStore platform's community generation and played from the platform's public manifest. To get audio for new
text, a new voice or a new model, queue jobs (below) and wait for them to be generated.

The platform's reference is [`docs/community-generation.md`](https://github.com/freeappstore-online/platform/blob/main/docs/community-generation.md)
in `freeappstore-online/platform` (implementation `packages/backend/src/routes/generation.ts`). This page is how
Sayback uses it.

## How it works

1. **Sets.** The app owner creates a *job set* per model and voice: `{ kind: 'tts', model, modelVersion, params: { voice },
   language, formats: ['audio/mp4'], maxBytes, replicas }`. The model, version, voice and language must be in the
   platform's approved catalogue (`GET https://api.freeappstore.online/v1/generation/models`); anything else is `400`.
2. **Jobs.** One job per recording: `{ key, input: { text } }`, at most 500 per request. Sayback's key is
   `<entry or conversation line id>-<lang>` (`hello-zh`, `doctor-1-zh`), built by `web/src/audio/phraseJobs.mjs`. Re-sending a key with the same text is a
   no-op, so queueing is idempotent. The same key with *different* text is `409`: changed wording needs a new key, or
   the owner withdraws the old artifact.
3. **Generation.** Signed-in contributors' devices claim open jobs and render them with the set's exact model: the
   Android and iOS companions, the FAS desktop app, and the console's Generate page (desktop browsers). The browser
   runner speaks **English only**, so Mandarin jobs wait for a phone or the desktop app.
4. **Verification.** The platform checks every upload before it is public: a valid container of the declared type, a
   plausible duration for the text (characters per second, `zh` 2-9, otherwise 8-30), and agreement between replicas
   when `replicas > 1`. The first passing upload becomes the job's artifact and is never overwritten. No AI judges
   quality.
5. **Review.** People judge quality. The owner listens in the Creator Console (`freeappstore.online/app/` → the app's
   **Generation** tab, including the **Review queue**) and marks each version Reviewed or Needs changes, or withdraws it
   (the job reopens). Contributors can report their own uploads Good / Not good. An unreviewed artifact is never
   described as reviewed or native-verified in the app.
6. **Playback.** The app reads each set's public manifest,
   `GET https://api.freeappstore.online/v1/apps/sayback/generation/sets/<set id>/manifest` → `{ artifacts: [{ key, url,
   … }] }` (`loadTakes` in `web/src/audio/clips.ts`), and plays the artifact for a key. Manifest URLs are immutable and
   cached by the service worker for offline use.

## Sayback's sets

`web/src/audio/config.json` lists the sets: `id` (Sayback's name for it), `language`, `model`, `modelVersion`, `voice`,
`label` (shown on the card) and `communitySet` (the platform's set id, written by the workflow). **Within a language
the list is ordered best first**: the app plays the first set that has the recording and falls down the list.

| Language | `language` | Model | Voice |
|---|---|---|---|
| English | `en` | `kokoro` `v1.0` | `af_heart` |
| Mandarin | `zh` | `kokoro` `v1.0` | `zm_yunxi` |

The voice choice is evidence-based (ASR comparison of the catalogue's eligible Mandarin models: `docs/audio-voices.md`).

## Requesting audio

Run the **Community generation jobs** workflow (GitHub → Actions → `Community generation jobs` → Run workflow, branch
`main`). It runs `scripts/community.mjs`, which calls the platform with the run's GitHub OIDC token (audience
`https://api.freeappstore.online`, accepted only from `main` of the repository the app is pinned to). It:

- creates the sets in `config.json` that have no `communitySet` yet, commits their ids and starts a deploy;
- queues one job per pack entry or conversation line and language (existing jobs are left as they are).

Tick `dry_run` to list the jobs without calling the platform; locally, `node scripts/community.mjs --dry-run` does the
same. Nothing else is needed to request audio. Run it after every pack change that adds or rewords text.

- **New entries** (a batch, conversations): add them to the pack, push, then run the workflow.
- **Changed wording** of an existing entry: its key's input changes, which the platform refuses (`409`) while the old
  artifact stands. Give the entry a new id (ids are never reused) or have the owner withdraw the old artifact first.
- **Another voice or model** (a lower-quality fallback, or to compare recordings, #23): add a set to the list at its
  place in the quality order, with an empty `communitySet`. Pick it from the catalogue
  (`kokoro` `v1.0`, `kokoro` `v1.1-zh` with 103 Mandarin voices, `melotts` `zh_en`) and check each runtime's
  `status`: a set for a model no runner supports is accepted but never generated. Add the set and queue its jobs; the
  app reads each set's manifest.

## Status and checking progress

- Public: `curl -s https://api.freeappstore.online/v1/apps/sayback/generation/sets/<set id>/manifest` lists the
  accepted recordings (count them to see progress).
- Owner: the console's Generation tab shows each set's open, leased, accepted and rejected jobs.

Status on 2026-12-01: English 117 of 1,280 accepted; Mandarin (`zm_yunxi`) 0 of 1,280. Mandarin needs contributors
running the phone or desktop apps.

## What the app plays (fallback chain, #25)

For every clip the player tries, in order, and the card shows which one plays (`Audio: …`):

1. the platform recordings of that language's sets, best first (`Kokoro v1.0 · zm_yunxi (platform)`);
2. the bundled recording (`bundled recording`), see below;
3. the browser's own speech synthesis (`browser voice <name>`), at the step's speed. It always works where the browser
   has a voice for the language, so text the platform has not generated yet (new entries) still plays.

A recording that is missing or unreachable falls through to the next. The code is `clipsFor` in
`web/src/audio/clips.ts` and `Player.play` in `web/src/audio/player.ts`.

The repository holds 2,560 recordings in `web/public/audio/en-zh-v1/` that were rendered locally before this rule. They
stay only as the fallback for entries the platform has not generated yet (`resolveClip`: platform artifact first,
otherwise the bundled file), and the 32 `core` entries' files are precached for offline use. They are never added to or
regenerated: `web/src/audio/bundled.json` lists exactly those ids (the pack test checks it), so the app never asks for
a bundled file that does not exist. Entries added from now on have no bundled file: they play the browser voice until the platform has their artifact.

The local tools that made those files (`generate-audio.py`, `kokoro_zh.py`, `compare-voices.py`) were removed in #24;
they remain in git history for the record of `docs/audio-voices.md`.

## Filtering by audio (#30)

Filters > Audio keeps entries by where their audio comes from, judged by the weaker language: **Platform** (both
languages have a platform recording), **Recorded** (platform or bundled in both), **Browser voice** (at least one
language falls back to the browser's voice). A conversation passes when all its lines do. Profile > Default audio sets
the one the practice screen opens with.

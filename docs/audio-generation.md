# Audio generation: the platform generates, we never do

**Rule (owner decision, #24): Sayback never renders audio locally.** No TTS model is run on a developer machine or in CI
to make app audio, and no new generated recording is committed to `web/public/audio/` (downloaded human recordings
are the one exception: `web/public/audio/human/`, see "Human recordings"). Every recording is *requested* from the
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
A source can also specify `repairSets`, platform sets with the same model and voice. An accepted repair
appears under the same voice in the app. When multiple sets have the key, the last repair set takes precedence.
`skipPrimaryKeys` suppresses known defective takes in the primary manifest while a repair is unavailable.

| Order | Language | Set id | Model | Voice |
|---|---|---|---|---|
| 1 | English | `en-kokoro-heart` | `kokoro` `v1.0` | `af_heart` |
| 2 | English | `en-kokoro-michael` | `kokoro` `v1.0` | `am_michael` |
| 1 | Mandarin | `zh-kokoro-yunxi` | `kokoro` `v1.0` | `zm_yunxi` |
| 2 | Mandarin | `zh-kokoro-xiaoyi` | `kokoro` `v1.0` | `zf_xiaoyi` |
| 3 | Mandarin | `zh-kokoro-v11-001` | `kokoro` `v1.1-zh` | `zf_001` |
| 4 | Mandarin | `zh-melotts` | `melotts` `zh_en` | `melo` |

The Mandarin order follows the ASR evidence in `docs/audio-voices.md` (CER with Whisper `small`: `zm_yunxi` 4.0%,
`zf_xiaoyi` 7.6%, Kokoro v1.1-zh `zf_001` 9.1%, MeloTTS 42.2%). The second set of each language and the lower Mandarin
ones exist so the owner can compare recordings on the card (#23); they are also the fallbacks. Every model and voice is
in the platform catalogue with `supported` Android, iOS and desktop runtimes. The Matcha baker model is excluded
(non-commercial data).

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

## Withdrawing a defective recording (#55)

A recording with an audible defect (a click, a burst, a wrong word) is withdrawn so it is rendered again: run the
**Community generation jobs** workflow with **withdraw_set** (Sayback's set id, such as `en-kokoro-heart`) and
**withdraw_keys** (the keys, space-separated, such as `lost-keys-2-en four-or-ten-4-en`). Tick `dry_run` first to see
what it would withdraw. Each key's artifact is withdrawn (`DELETE /v1/apps/sayback/generation/artifacts/:jobId`, with
the run's OIDC token) and its job reopens for a contributor to render again; until then the app plays the next set's
recording for that language. Locally, `node scripts/community.mjs --withdraw <set> <key>... --dry-run` does the dry run.
Withdrawal deletes the artifact from the platform, so a withdrawn version cannot be restored.

On 2026-12-04, 59 `af_heart` recordings accepted on 2026-12-01 between 03:43 and 04:24 UTC were withdrawn for a clipped
click at a sentence break (the end of a sentence segment hit full scale), found by scanning every accepted recording;
`am_michael`, `zm_yunxi` and `zf_xiaoyi` had none. The platform's desktop runner now checks for such bursts before
upload (freeappstore-online/platform fa120365).

## Status and checking progress

- Public: `curl -s https://api.freeappstore.online/v1/apps/sayback/generation/sets/<set id>/manifest` lists the
  accepted recordings (count them to see progress).
- Owner: the console's Generation tab shows each set's open, leased, accepted and rejected jobs.

Status on 2026-12-01: English 117 of 1,280 accepted; Mandarin (`zm_yunxi`) 0 of 1,280. Mandarin needs contributors
running the phone or desktop apps.

## What the app plays (fallback chain, #25)

For every clip the player tries, in order, and the card shows which one plays (`Audio: …`):

1. the platform recordings of that language's sets, best first (`Kokoro v1.0 · zm_yunxi (platform)`);
2. a human recording where one exists (`human recording by <speaker>`), see "Human recordings" below;
3. the bundled recording (`bundled recording`), see below;
4. the browser's own speech synthesis (`browser voice <name>`), at the step's speed. It always works where the browser
   has a voice for the language, so text the platform has not generated yet (new entries) still plays.

A recording that is missing or unreachable falls through to the next. The code is `clipsFor` in
`web/src/audio/clips.ts` and `Player.play` in `web/src/audio/player.ts`.

The repository holds 2,560 recordings in `web/public/audio/en-zh-v1/` that were rendered locally before this rule. They
stay only as the fallback for entries the platform has not generated yet (`resolveClip`: platform artifact first,
otherwise the bundled file), and the 32 `core` entries' files are precached for offline use. They are never added to or
regenerated: `web/src/audio/bundled.json` lists exactly those ids (the pack test checks it), so the app never asks for
a bundled file that does not exist. Entries added from now on have no bundled file: they play the browser voice until the platform has their artifact.

## Human recordings (#23)

Downloading a human recording is not generating audio, so the "never generate locally" rule does not apply. They are
there so the owner can compare TTS with human speech; the app never calls a TTS recording human or native-verified.

- **Script:** `node scripts/human-audio.mjs` (needs ffmpeg; `--dry-run` lists without downloading, `--lang en|zh`
  for one language, `--tatoeba` adds Tatoeba). It reads Commons' public API with a generic User-Agent, converts each
  download to mono AAC 48 kbit/s `web/public/audio/human/<key>.m4a`, and writes the provenance manifest
  `web/src/audio/human.json` (`key` → `{ speaker, licence, sourceUrl }`). Re-running keeps files that exist.
- **Source:** Lingua Libre pronunciations on Wikimedia Commons (`Category:Lingua Libre pronunciation-cmn` and `-eng`).
  The file's own Commons licence must be CC0, CC BY or CC BY-SA (a file with any other or an unreadable licence is
  skipped). A file matches a pack text when the word or phrase it records is that text, ignoring case and end
  punctuation only (so `Water` matches `water`, `你好！` matches `你好`). One recording per key: CC0 first, then CC BY,
  then CC BY-SA, then file name. Mostly single words, so mostly the pack's `word` entries and short phrases.
- **Tatoeba:** audio is only usable where its own licence is CC0 or CC BY. On 2026-12-01 all 5,826 Mandarin
  recordings had no licence recorded (5,742) or CC BY-NC (84), and the first 8,000 English ones were CC BY-NC-ND (7,719),
  CC BY-NC (31) or unrecorded (250): none qualifies, so none is used. (The English audio list was not scanned beyond
  8,000 recordings.)
- **Playback order:** platform sets best first, then the human recording, then the bundled file, then the browser
  voice. The human files are not precached (the service worker caches one when it is played or by Profile > Download
  all for offline).
- **On the card:** each language has a row of chips, one per recording, in that order, plus **Browser voice**.
  Tapping a chip plays that recording once, outside any session. Under the chips, a credit line names each human
  recording's speaker, links its licence and its Commons file page (attribution as CC BY and CC BY-SA require).

| Source / licence | English | Mandarin |
|---|---|---|
| Lingua Libre (Commons) / CC0 | 478 | 135 |
| Lingua Libre (Commons) / CC BY 4.0 | 8 | 0 |
| Lingua Libre (Commons) / CC BY-SA 4.0 | 54 | 234 |

909 recordings, 6.2 MB in `web/public/audio/human/`. Their licences are as stated on each file's Commons page, read
when the script ran; the manifest links the page so it can be checked again.

The local tools that made those files (`generate-audio.py`, `kokoro_zh.py`, `compare-voices.py`) were removed in #24;
they remain in git history for the record of `docs/audio-voices.md`.

## Filtering by audio (#30, #33)

Filters > Audio selects any number of sources: each platform set (`EN · Kokoro v1.0 · af_heart`), **Human**,
**Bundled** and **Browser voice**; **All** (nothing selected) is every source. An entry passes when both its languages
have a recording from a selected source, so Human + one model with no Browser voice keeps only entries that never fall
back to the browser. Selecting Browser voice keeps everything. A conversation passes when all its lines do.

A session plays only the selected sources, in the fallback order above, and the browser voice only when it is selected
(`allowedClips` and `browserAllowed` in `clips.ts`, `Player.sources`). The card's chips still list every recording, for
comparison. The selection is saved with the other filters, so the app reopens with it.

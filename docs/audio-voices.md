# Audio and voice status

> Historical record. The comparisons below were run with local tools that were removed in #24 (see git history):
> Sayback no longer renders audio locally. How audio is generated now: `docs/audio-generation.md`.

The engine exposes eight Mandarin voice IDs; see the automatic comparison below. No native-speaker review has happened: the recordings are explicitly labelled unreviewed and must not be described as native-verified or a finished audio pack.

## Mandarin voice comparison (issue #4)

Eight Kokoro v1.0 Mandarin voices were rendered with `scripts/compare-voices.py` and transcribed by local OpenAI Whisper (zh, temperature 0). Sample: 57 sentences per voice = all 32 pack `zh` texts plus 25 supplementary sandhi, polyphone and number sentences defined in the script. Metrics are CER against the intended text, syllable+tone agreement of the transcript's pinyin with the pack's tone-marked pinyin (the voice-independent ceiling is 98.5%), and pacing. Sandhi-variable 不/一 and neutral-tone syllables are compared on the base syllable only, because ASR returns characters, not pitch. Models: `kokoro-v1.0.onnx` + `voices-v1.0.bin` (kokoro-onnx release `model-files-v1.0`), kokoro-onnx 0.6.1, misaki 0.9.4, openai-whisper 20250625 (`small` and `large-v3-turbo`).

### Finding: the text front end matters more than the voice

`generate-audio.py` calls `Kokoro.create(text, lang='cmn')`, which phonemises Chinese with espeak-ng. The Kokoro Chinese voices are meant to be driven by the misaki Chinese G2P (`misaki.zh.ZHG2P(version='1.0')`, which also applies tone sandhi). Feeding the same voices misaki phonemes (`is_phonemes=True`) changes intelligibility drastically. Whisper `small`, same sentences:

| Voice | CER, espeak (current generator) | CER, misaki |
|---|---|---|
| `zf_xiaobei` | 84.3% | 9.6% |
| `zf_xiaoni` | 71.2% | 30.8% |
| `zf_xiaoxiao` | 64.6% | 7.6% |
| `zf_xiaoyi` | 65.7% | 7.6% |
| `zm_yunjian` | 66.2% | 11.1% |
| `zm_yunxi` | 65.7% | 4.0% |
| `zm_yunxia` | 75.3% | 8.1% |
| `zm_yunyang` | 74.2% | 17.2% |

The current bundled Mandarin recordings (`zf_xiaobei` via espeak) transcribe with 84% character error: by this proxy they are mostly not intelligible Mandarin. Harness sanity check: macOS system Mandarin TTS transcribes correctly with the same Whisper settings.

### Results with the misaki front end

Whisper `small` (lower CER and higher pinyin agreement is better; Sandhi/Polyphone/Number are CER on those sentence groups; chars/s is intended characters per second of audio, clips unpadded):

| Voice | CER | Exact | Pinyin | Sandhi CER | Polyphone CER | Number CER | Mean s | chars/s |
|---|---|---|---|---|---|---|---|---|
| `zf_xiaobei` | 9.6% | 81% | 91.9% | 0.0% | 8.3% | 37.0% | 1.07 | 3.2 |
| `zf_xiaoni` | 30.8% | 47% | 71.2% | 17.4% | 21.7% | 55.6% | 0.94 | 3.7 |
| `zf_xiaoxiao` | 7.6% | 79% | 92.9% | 0.0% | 8.3% | 25.9% | 0.93 | 3.7 |
| `zf_xiaoyi` | 7.6% | 75% | 92.4% | 4.3% | 3.3% | 22.2% | 0.93 | 3.7 |
| `zm_yunjian` | 11.1% | 75% | 89.4% | 0.0% | 5.0% | 44.4% | 0.91 | 3.8 |
| `zm_yunxi` | 4.0% | 86% | 96.5% | 2.2% | 1.7% | 14.8% | 0.95 | 3.7 |
| `zm_yunxia` | 8.1% | 79% | 92.4% | 4.3% | 8.3% | 18.5% | 0.93 | 3.7 |
| `zm_yunyang` | 17.2% | 60% | 84.8% | 15.2% | 8.3% | 37.0% | 0.87 | 4.0 |

Cross-check with Whisper `large-v3-turbo`:

| Voice | CER | Exact | Pinyin | Sandhi CER | Polyphone CER | Number CER | Mean s | chars/s |
|---|---|---|---|---|---|---|---|---|
| `zf_xiaobei` | 12.1% | 67% | 88.4% | 2.2% | 13.3% | 33.3% | 1.07 | 3.2 |
| `zf_xiaoni` | 93.4% | 42% | 9.6% | 23.9% | 23.3% | 496.3% | 0.94 | 3.7 |
| `zf_xiaoxiao` | 9.1% | 79% | 91.9% | 6.5% | 3.3% | 22.2% | 0.93 | 3.7 |
| `zf_xiaoyi` | 5.1% | 84% | 93.4% | 0.0% | 1.7% | 14.8% | 0.93 | 3.7 |
| `zm_yunjian` | 5.6% | 84% | 92.9% | 2.2% | 1.7% | 22.2% | 0.91 | 3.8 |
| `zm_yunxi` | 5.6% | 93% | 92.9% | 0.0% | 0.0% | 37.0% | 0.95 | 3.7 |
| `zm_yunxia` | 63.6% | 79% | 35.9% | 4.3% | 1.7% | 433.3% | 0.93 | 3.7 |
| `zm_yunyang` | 10.1% | 74% | 88.9% | 6.5% | 5.0% | 25.9% | 0.87 | 4.0 |

Notes on reading the tables:
- The single-character pack entries (一 二 三 四 五 十, 水, 茶) are poor ASR targets: Whisper hallucinates on one-syllable clips regardless of voice, which inflates the Number column. `large-v3-turbo` additionally fell into repetition loops on a few clips (`zf_xiaoni`, `zm_yunxia`: Number CER above 100% and collapsed pinyin); those two turbo rows are artefacts of runaway transcripts, not evidence about the voices. The `small` run is the primary one.
- `zf_xiaoni` and `zm_yunyang` are clearly worst on `small` (`zf_xiaoni` mishears tones and initials across many items); the others are close on 57 sentences.
- Sandhi sentences (你好, 不客气, 一张, 不好意思, 一起, 一个) are scored on characters only; ASR cannot show whether 不 was spoken as bú or 一 as yì. The misaki G2P applies sandhi rules and the espeak path does not, but that must be confirmed by ear.
- Polyphones covered: 行 (银行), 长 (很长 / 长大), 还 (还是 / 还钱), 重 (重要 / 重复), 乐 (快乐 / 音乐), 得 (děi / de), 了 (le / liǎo). Errors concentrate on 还钱 (huán heard as hái/hǎn) and 了 liǎo.

### Recommendation

Use **`zm_yunxi` with the misaki G2P front end**. It has the lowest CER with `small` (4.0%) and ties for lowest with `large-v3-turbo` (5.6%, 93% exact sentences), the best pinyin agreement (96.5% / 92.9% against a 98.5% ceiling) and no polyphone errors with the larger model. Runners-up: `zf_xiaoyi` and `zf_xiaoxiao` (female), if a female voice is preferred. Pacing is similar for all voices (about 3.7 chars/s, about 0.9 s per pack phrase). `zf_xiaoni` and `zm_yunyang` are not recommended.

The generator now uses `zm_yunxi` with the misaki front end (#10, #11).

## Other Mandarin models (issue #11)

Same method as above (Whisper `small`, ASR proxy, same 57 sentences), run through `sherpa-onnx` 2.0.3 with `scripts/compare-voices.py --engine <name>`. Models were first screened on a 17-sentence subset (`--screen`: multi-character sentences, every third), then the best candidates were scored on all 57.

| Model | Version / archive | Licence | Download | SHA-256 | Eligible |
|---|---|---|---|---|---|
| Kokoro v1.0 `zm_yunxi` (baseline) | kokoro-onnx `model-files-v1.0` | Apache-2.0 | 349 MB (`kokoro-multi-lang-v1_0` on the platform) | `60703707bc05ccd48d60e1eb723f38b07d6e474795a0b6a588d7220400e0f7a4` (sherpa archive, from the platform catalogue) | yes |
| Kokoro v1.1-zh | sherpa-onnx `kokoro-multi-lang-v1_1` | Apache-2.0 | 364,855,331 B | `b78e1ac42b852e839cceaafbe88f66806bf5860992d1d7b9a3f2ad1198427aed` | yes |
| MeloTTS zh_en | sherpa-onnx `vits-melo-tts-zh_en` | MIT | 167,006,755 B | `e58351ed7149f290a54534538badd4077cdbe6fddc964b24d0bee870415d1514` | yes |
| Matcha-TTS baker | sherpa-onnx `matcha-icefall-zh-baker` + `hifigan_v2.onnx` | trained on the Baker corpus, which the archive states is **non-commercial only** | 75,455,267 B (+ 3,749,714 B vocoder) | `ae70096b19c6e283ea351a26b8a718ce6427c8bde8c1da22eb46a5478d39a69b` (vocoder `a41d404cce7924493540238da5b30a4bc14b6ddaf1a37f3c79fa4f59548c19f0`) | no (licence) |
| VITS aishell3 | sherpa-onnx `vits-zh-aishell3` | AISHELL-3 data is Apache-2.0; the archive carries no model licence | 146,922,607 B | `c476bd76d7a25171014bdc1e3a38422f5af2045f43852d90dc4df67660482e20` | unclear |
| VITS zh-ll | sherpa-onnx `sherpa-onnx-vits-zh-ll` | community fine-tune (VITS-fast-fine-tuning); no licence in the archive | 118,810,709 B | `f7393d1bbc59709d5f52ea76cd5bceeec62f6a29f9c1f79ff64b4c15ec841f3a` | unclear |

CosyVoice2 was not run: it needs a PyTorch stack and GPU-class inference that is not available in the sherpa-onnx path used here. Non-commercial weights (F5-TTS, Fish Speech, MaskGCT) were excluded by the issue.

### Screen (17 multi-character sentences, Whisper `small`)

| Model / voice | CER | Exact | Pinyin |
|---|---|---|---|
| Kokoro v1.0 + misaki, `zm_yunxi` | 0.0% | 100% | 100% |
| Kokoro v1.0 + misaki, other 7 voices | 1.5-3.1% (`zf_xiaoni` 29%) | 59-94% | 74-100% |
| Kokoro v1.1-zh, 17 of the 100 voices | 0.0-9.2% (12 of 17 at 0-1.5%) | 76-100% | 91-100% |
| Matcha baker (1 voice) | 4.6% | 88% | 97% |
| MeloTTS zh_en (1 voice) | 18.5% | 59% | 85% |
| VITS zh-ll (5 speakers) | 15-34% | 47-65% | 68-86% |
| VITS aishell3 (7 of 174 speakers; 8 kHz output) | 14-31% | 35-76% | 69-88% |

### Full sample (57 sentences, Whisper `small`)

| Model / voice (sherpa speaker id, in catalogue order) | CER | Exact | Pinyin | Sandhi CER | Polyphone CER | chars/s |
|---|---|---|---|---|---|---|
| **Kokoro v1.0 `zm_yunxi` + misaki** | **4.0%** | 86% | 96.5% | 2.2% | 1.7% | 3.7 |
| Kokoro v1.1-zh `zf_001` (3) | 9.1% | 82% | 92.4% | 2.2% | 0.0% | 3.5 |
| Kokoro v1.1-zh `zf_072` (39) | 9.6% | 77% | 92.4% | 2.2% | 3.3% | 2.9 |
| Kokoro v1.1-zh `zf_032` (21) | 11.1% | 75% | 91.4% | 2.2% | 5.0% | 2.9 |
| Kokoro v1.1-zh `zf_043` (27) | 11.6% | 74% | 89.9% | 6.5% | 1.7% | 3.0 |
| Kokoro v1.1-zh `zm_041` (75) | 13.6% | 77% | 91.9% | 2.2% | 1.7% | 3.2 |
| Kokoro v1.1-zh `zm_080` (93) | 13.1% | 79% | 92.4% | 0.0% | 11.7% | 2.4 |
| Kokoro v1.1-zh `zm_014` (63) | 16.7% | 74% | 88.9% | 2.2% | 5.0% | 3.2 |
| Kokoro v1.1-zh `zm_096` (99) | 68.7% (looping transcript) | 74% | 33.8% | 4.3% | 1.7% | 3.3 |
| Matcha baker (non-commercial, reference only) | 17.6% | 65% | 87.0% | 8.7% | 3.3% | 4.1 |
| MeloTTS zh_en | 42.2% | 28% | 62.1% | 17.4% | 18.3% | 4.8 |

The speaker-id to voice-name mapping assumes the catalogue's voice order (55 `zf_` then 45 `zm_`, sherpa ids 3-57 and 58-102).

### Platform-generated audio (set `3bbada33`, Kokoro v1.0 `zf_xiaobei`)

The 32 recordings the platform's sherpa-onnx runner produced for the first Mandarin set were scored with `--engine platform --manifest <manifest URL>`. The runner does not use espeak: its multi-character clips score 14.9% CER (67% exact, 86% pinyin; 24 clips) against 2.3% (92% exact, 98% pinyin) for local `zf_xiaobei` with misaki and 85% for the old local espeak path on the same clips. Platform output is therefore usable, clearly better than the old bundled audio, but worse than local misaki output (errors like 我生病了 heard as 我胜兵了, 我需要医生 as 莫须要以省). One single-character clip (十) made Whisper loop, which inflates the all-clips CER (116.8%) and is a harness artefact.

### Result

No other model clearly beats Kokoro v1.0 `zm_yunxi` with misaki phonemes. The closest eligible alternative, Kokoro v1.1-zh, is at least twice as bad on CER in the full sample for its best voices (and not worse than `zm_yunxi` only on the saturated 17-sentence screen); MeloTTS is much worse; Matcha baker is not licensable for this use. **The Mandarin set stays on `zm_yunxi`**; the platform catalogue (freeappstore-online/platform#886) already lists Kokoro v1.1-zh and MeloTTS, so they can be requested later if a larger review changes this. The platform's own Kokoro v1.0 runner output is a step behind local misaki rendering, so the bundled fallback (rendered locally with misaki) remains the better recording. All of this is ASR evidence; native-speaker review is still required.

### Limits of this evidence

ASR is a proxy, not native-speaker verification. Whisper can silently correct a wrong tone from context, cannot hear tone sandhi or naturalness, is unreliable on one-syllable clips, and returns characters rather than pitch. 57 sentences and one run per voice are a small sample; differences of a few points are noise. **Native-speaker review is still required**, and the recordings stay labelled unreviewed.

### Reproduce

```
KOKORO_MODELS=/path/to/models python scripts/compare-voices.py --g2p misaki --whisper small --out results.json
```

Setup (Python 3.12, a scratch venv; model files are not committed) is in the script's docstring. `--g2p espeak` reproduces the current generator's front end.

Kokoro is distributed under the Apache 2.0 license: https://github.com/hexgrad/kokoro/blob/main/LICENSE . The ONNX conversion and voice files used by Books are from https://github.com/thewh1teagle/kokoro-onnx .


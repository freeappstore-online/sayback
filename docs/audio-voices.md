# Audio and voice status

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

Regenerating the pack with `zm_yunxi` plus the misaki front end is tracked in #11. `generate-audio.py` is not changed by this issue.

### Limits of this evidence

ASR is a proxy, not native-speaker verification. Whisper can silently correct a wrong tone from context, cannot hear tone sandhi or naturalness, is unreliable on one-syllable clips, and returns characters rather than pitch. 57 sentences and one run per voice are a small sample; differences of a few points are noise. **Native-speaker review is still required**, and the recordings stay labelled unreviewed.

### Reproduce

```
KOKORO_MODELS=/path/to/models python scripts/compare-voices.py --g2p misaki --whisper small --out results.json
```

Setup (Python 3.12, a scratch venv; model files are not committed) is in the script's docstring. `--g2p espeak` reproduces the current generator's front end.

Kokoro is distributed under the Apache 2.0 license: https://github.com/hexgrad/kokoro/blob/main/LICENSE . The ONNX conversion and voice files used by Books are from https://github.com/thewh1teagle/kokoro-onnx .


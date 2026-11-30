"""Generate local AAC-in-MP4 (.m4a) recordings with the Books Kokoro ONNX engine.

usage: python scripts/generate-audio.py [--lang en|zh] [--force] [--shard K/N]

Renders only the recordings that are missing for the pack's entries (so a new batch of entries costs only
its own files). --force renders every selected file again, for example after the Mandarin voice changes;
--lang limits the run to one language; --shard K/N renders every N-th missing file starting at K (0-based), so N
processes can share a large batch. The voice of each language comes from web/src/audio/config.json,
the same file scripts/community.mjs reads, so the bundled fallback and the platform recordings share a voice.

Set KOKORO_MODELS to a directory containing kokoro-v1.0.onnx and voices-v1.0.bin.
Install kokoro-onnx==0.6.1, soundfile==0.14.0 and, for Mandarin, misaki with jieba, cn2an, pypinyin,
pypinyin-dict and ordered-set (install lines in compare-voices.py), and have ffmpeg on PATH. Each clip is written as WAV, then
encoded to mono 24 kHz AAC-LC at 32 kbps (the format the platform runners produce). Recordings require listening review.
"""
import argparse, json, os, subprocess, tempfile
from pathlib import Path
import soundfile as sf
from kokoro_onnx import Kokoro
from kokoro_zh import mandarin_renderer
root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--lang', choices=['en', 'zh'], help='render one language only')
parser.add_argument('--force', action='store_true', help='render files that already exist')
parser.add_argument('--shard', default='0/1', help='K/N: render every N-th file starting at K')
args = parser.parse_args()
shard, shards = (int(x) for x in args.shard.split('/'))
config = json.loads((root / 'web/src/audio/config.json').read_text(encoding='utf8'))
if config['engine'] != 'kokoro':
    raise SystemExit(f"generate-audio.py renders Kokoro only, config.json names {config['engine']}")
voices = [(lang, config['sets'][lang]['voice']) for lang in ('en', 'zh') if args.lang in (None, lang)]
models = Path(os.environ['KOKORO_MODELS'])
pack = json.loads((root / 'web/src/data/packs/en-zh-v1.json').read_text(encoding='utf8'))
out = root / 'web/public/audio/en-zh-v1'
out.mkdir(parents=True, exist_ok=True)
todo = [(entry, lang, voice, out / f"{entry['id']}-{lang}.m4a") for entry in pack['entries'] for lang, voice in voices]
todo = [t for t in todo if args.force or not t[4].exists() or t[4].stat().st_size == 0]
todo = todo[shard::shards]
print(f'{len(todo)} of {len(pack["entries"]) * len(voices)} recordings to render in this shard', flush=True)
if todo:
    k = Kokoro(str(models / 'kokoro-v1.0.onnx'), str(models / 'voices-v1.0.bin'))
    # English goes through kokoro-onnx's espeak front end; Mandarin through misaki's ZHG2P (scripts/kokoro_zh.py).
    render = {'en': lambda text, voice: k.create(text, voice=voice, lang='en-us', speed=1.0), 'zh': mandarin_renderer(k)}
for entry, lang, voice, path in todo:
    samples, sr = render[lang](entry[lang], voice)
    if not len(samples): raise ValueError(f'Empty audio: {path}')
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / 'clip.wav'
        sf.write(wav, samples, sr)
        part = path.with_name(path.name + '.part.m4a')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(wav), '-vn', '-ac', '1', '-ar', '24000',
                        '-c:a', 'aac', '-profile:a', 'aac_low', '-b:a', '32k', '-movflags', '+faststart', str(part)], check=True)
        part.replace(path)
    print(path.name, round(len(samples)/sr, 2), flush=True)

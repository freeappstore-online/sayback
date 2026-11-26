"""Generate local Ogg recordings with the Books Kokoro ONNX engine.

Set KOKORO_MODELS to a directory containing kokoro-v1.0.onnx and voices-v1.0.bin.
Install kokoro-onnx==0.6.1 and soundfile==0.14.0. Recordings require listening review.
"""
import json, os
from pathlib import Path
import soundfile as sf
from kokoro_onnx import Kokoro
root = Path(__file__).resolve().parents[1]
models = Path(os.environ['KOKORO_MODELS'])
k = Kokoro(str(models / 'kokoro-v1.0.onnx'), str(models / 'voices-v1.0.bin'))
pack = json.loads((root / 'web/src/data/packs/en-zh-v1.json').read_text(encoding='utf8'))
out = root / 'web/public/audio/en-zh-v1'
out.mkdir(parents=True, exist_ok=True)
for entry in pack['entries']:
    for lang, voice, code in [('en', 'af_heart', 'en-us'), ('zh', 'zf_xiaobei', 'cmn')]:
        path = out / f"{entry['id']}-{lang}.ogg"
        samples, sr = k.create(entry[lang], voice=voice, lang=code, speed=1.0)
        if not len(samples): raise ValueError(f'Empty audio: {path}')
        sf.write(path, samples, sr, format='OGG', subtype='VORBIS')
        print(path.name, round(len(samples)/sr, 2), flush=True)

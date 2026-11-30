# Audio and voice status

The bundled recordings (AAC-LC in MP4, `.m4a`, mono 24 kHz, 32 kbps, transcoded from the original Kokoro output so they play on iOS Safari) were generated locally using Kokoro v1.0 ONNX, the engine used by the Books narration workflow. English uses `af_heart` with `en-us`; Mandarin uses `zf_xiaobei` with `cmn`. The original phrase texts are in the versioned pack. Run `scripts/generate-audio.py` with model assets from the Books workflow to reproduce. Model files are not committed. No account, grant, paid product, or Books dataset upload is required.

The engine exposes eight Mandarin voice IDs. A meaningful listening comparison has not been completed: tone sandhi, polyphonic characters, pacing, naturalness and intelligibility have not been audited. The recordings are explicitly labelled unreviewed and must not be described as native-verified or a finished audio pack until they are evaluated.

Kokoro is distributed under the Apache 2.0 license: https://github.com/hexgrad/kokoro/blob/main/LICENSE . The ONNX conversion and voice files used by Books are from https://github.com/thewh1teagle/kokoro-onnx .

"""Mandarin front end for Kokoro: misaki's ZHG2P phonemes, not kokoro-onnx's built-in espeak 'cmn'.

Kokoro's Chinese voices are trained on misaki phonemes (which also apply tone sandhi). Feeding them espeak
phonemes is mostly unintelligible (CER 65-84% against 4-31% with misaki; see docs/audio-voices.md).
Shared by generate-audio.py and compare-voices.py. Needs `misaki`, `jieba`, `cn2an`, `pypinyin`,
`pypinyin-dict` and `ordered-set` (see compare-voices.py for the install lines).
"""


def mandarin_renderer(kokoro):
    """Returns render(text, voice, speed=1.0) -> (samples, sample_rate) for Mandarin text."""
    from misaki import zh
    g2p = zh.ZHG2P(version='1.0')  # Kokoro v1.0 phoneme set

    def render(text, voice, speed=1.0):
        return kokoro.create(g2p(text)[0], voice=voice, lang='cmn', is_phonemes=True, speed=speed)

    return render

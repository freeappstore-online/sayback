"""Compare Kokoro Mandarin voices with a local Whisper ASR intelligibility check.

For every Mandarin voice, render each sample sentence (all pack `zh` texts plus the
supplementary sandhi / polyphone / number cases below), transcribe it with a local
openai-whisper model (zh), and score:

  * CER      character error rate of the transcript against the intended text
  * pinyin   syllable+tone agreement of the transcript's pinyin against the pack's
             tone-marked pinyin (sandhi-variable 不/一 and neutral-tone syllables are
             compared on the base syllable only, because ASR returns characters, not
             the pitch that was actually produced)
  * pacing   mean clip duration and characters per second

ASR is a PROXY for intelligibility. It cannot hear tone sandhi, naturalness or accent;
native-speaker review is still required.

Setup (Python 3.12; torch 2.2 needs numpy<2):
    python3 -m venv venv && . venv/bin/activate
    pip install --only-binary :all: kokoro-onnx==0.6.1 soundfile pypinyin numba llvmlite "torch<2.3"
    pip install --no-build-isolation openai-whisper
    pip install --only-binary :all: "numpy<2"     # pip warns about kokoro-onnx; it still runs
    pip install --only-binary :all: --no-deps -U misaki   # only for --g2p misaki
    pip install jieba cn2an pypinyin-dict ordered-set      # (jieba builds from source)
Model files (not committed; same source as the Books workflow):
    kokoro-v1.0.onnx and voices-v1.0.bin from the thewh1teagle/kokoro-onnx release
    `model-files-v1.0`; put them in a directory and pass it as KOKORO_MODELS.

Usage:
    KOKORO_MODELS=/path/to/models python scripts/compare-voices.py \
        [--g2p espeak|misaki] [--whisper small] [--voices zf_xiaobei,zm_yunxi] [--out results.json] \
        [--keep-audio DIR]
Whisper weights are cached by openai-whisper (~/.cache/whisper). Output is a JSON file
plus Markdown tables on stdout. Kokoro inference is deterministic and Whisper uses
temperature 0, so reruns on the same models give the same numbers.
"""
import argparse, json, os, re, sys, tempfile, unicodedata
from pathlib import Path

import soundfile as sf
from pypinyin import Style, pinyin as py_pinyin
from pypinyin.pinyin_dict import pinyin_dict

root = Path(__file__).resolve().parents[1]
VOICES = ['zf_xiaobei', 'zf_xiaoni', 'zf_xiaoxiao', 'zf_xiaoyi',
          'zm_yunjian', 'zm_yunxi', 'zm_yunxia', 'zm_yunyang']

# Supplementary cases the pack does not cover: (id, group, text, pack-style pinyin).
EXTRA = [
    ('x-yi-qi', 'sandhi', '我们一起走', 'wǒmen yìqǐ zǒu'),
    ('x-yi-ge', 'sandhi', '我有一个朋友', 'wǒ yǒu yí ge péngyou'),
    ('x-bu-dui', 'sandhi', '不对', 'bú duì'),
    ('x-bu-cuo', 'sandhi', '不错', 'búcuò'),
    ('x-bu-zhidao', 'sandhi', '我不知道', 'wǒ bù zhīdào'),
    ('x-hen-hao', 'sandhi', '很好', 'hěn hǎo'),
    ('x-shuiguo', 'sandhi', '水果很好吃', 'shuǐguǒ hěn hǎochī'),
    ('x-yinhang', 'polyphone', '我去银行', 'wǒ qù yínháng'),
    ('x-chang', 'polyphone', '这条路很长', 'zhè tiáo lù hěn cháng'),
    ('x-zhang', 'polyphone', '孩子长大了', 'háizi zhǎngdà le'),
    ('x-haishi', 'polyphone', '你喝茶还是咖啡', 'nǐ hē chá háishi kāfēi'),
    ('x-huan', 'polyphone', '请还我钱', 'qǐng huán wǒ qián'),
    ('x-zhongyao', 'polyphone', '这很重要', 'zhè hěn zhòngyào'),
    ('x-chongfu', 'polyphone', '请重复一遍', 'qǐng chóngfù yí biàn'),
    ('x-kuaile', 'polyphone', '生日快乐', 'shēngrì kuàilè'),
    ('x-yinyue', 'polyphone', '我喜欢音乐', 'wǒ xǐhuan yīnyuè'),
    ('x-dei', 'polyphone', '我得走了', 'wǒ děi zǒu le'),
    ('x-de', 'polyphone', '他跑得很快', 'tā pǎo de hěn kuài'),
    ('x-liao', 'polyphone', '我吃不了', 'wǒ chī bu liǎo'),
    ('x-n-11', 'number', '十一', 'shíyī'),
    ('x-n-25', 'number', '二十五块', 'èrshíwǔ kuài'),
    ('x-n-120', 'number', '一百二十', 'yìbǎi èrshí'),
    ('x-n-liang', 'number', '两个人', 'liǎng ge rén'),
    ('x-n-time', 'number', '三点半', 'sān diǎn bàn'),
    ('x-n-digits', 'number', '一三五七九', 'yī sān wǔ qī jiǔ'),
]
# Pack entries that exercise the issue's categories; the rest are group "pack".
PACK_GROUPS = {'hello': 'sandhi', 'youre-welcome': 'sandhi', 'one-ticket': 'sandhi',
               'excuse-me': 'sandhi', 'no-peanuts': 'sandhi', 'i-am-lost': 'polyphone',
               'one': 'number', 'two': 'number', 'three': 'number', 'four': 'number',
               'five': 'number', 'ten': 'number'}
SANDHI_CHARS = set('不一')  # realised tone depends on context; ASR cannot reveal it
PUNCT = re.compile(r'[\s，。？！、,.?!；：:;“”"\'（）()]')
DIGITS = '零一二三四五六七八九'


def chars(text):
    return PUNCT.sub('', text)


def edit_distance(a, b):
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i]
        for j, y in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[-1] + 1, prev[j - 1] + (x != y)))
        prev = cur
    return prev[-1]


def cn_int(n):
    if n < 10: return DIGITS[n]
    if n < 20: return '十' + (DIGITS[n - 10] if n > 10 else '')
    if n < 100: return DIGITS[n // 10] + '十' + (DIGITS[n % 10] if n % 10 else '')
    if n < 1000:
        h, r = divmod(n, 100)
        s = DIGITS[h] + '百'
        if r == 0: return s
        if r < 10: return s + '零' + DIGITS[r]
        return s + ('一' + cn_int(r) if r < 20 else cn_int(r))
    return ''.join(DIGITS[int(d)] for d in str(n))


def digits_to_cn(text):
    """Whisper often writes numbers as Arabic digits; spell them out before scoring.
    Runs of 4+ digits are read digit by digit."""
    return re.sub(r'\d+', lambda m: cn_int(int(m.group())) if len(m.group()) < 4 else
                  ''.join(DIGITS[int(d)] for d in m.group()), text)


# --- pinyin handling -------------------------------------------------------
MARKS = {'̄': 1, '́': 2, '̌': 3, '̀': 4}


def _base(s):
    s = unicodedata.normalize('NFD', s).replace('ü', 'v')
    return ''.join(c for c in s if unicodedata.category(c) != 'Mn')


VALID = {_base(r) for v in pinyin_dict.values() for r in v.split(',')}


def parse_pack_pinyin(text, n):
    """Tone-marked pack pinyin -> [(base, tone)] with exactly n syllables."""
    letters, tones = [], []
    for c in unicodedata.normalize('NFD', text.lower()):
        if c in MARKS: tones[-1] = MARKS[c]
        elif c == '̈': letters[-1] = 'v'
        elif c.isalpha(): letters.append(c); tones.append(5)
    s = ''.join(letters)
    # reach[(pos, k)] = start of the last syllable on a path using k syllables to pos
    reach = {(0, 0): None}
    for i in range(len(s)):
        for k in range(n):
            if (i, k) not in reach: continue
            for j in range(i + 1, min(len(s), i + 6) + 1):
                if s[i:j] in VALID: reach.setdefault((j, k + 1), i)
    if (len(s), n) not in reach:
        raise ValueError(f'cannot segment pinyin {text!r} into {n} syllables')
    segs, pos = [], len(s)
    for k in range(n, 0, -1):
        start = reach[(pos, k)]
        segs.append((start, pos)); pos = start
    return [(s[a:b], next((t for t in tones[a:b] if t != 5), 5)) for a, b in reversed(segs)]


def text_pinyin(text):
    out = []
    for item in py_pinyin(chars(text), style=Style.TONE3, neutral_tone_with_five=True,
                          v_to_u=False, errors=lambda x: [x]):
        m = re.match(r'^([a-z]+?)([1-5])?$', item[0])
        out.append((m.group(1), int(m.group(2) or 5)) if m else (item[0], 0))
    return out


def pinyin_errors(exp_syls, ref_text, hyp_text):
    """Syllable edit distance between pack pinyin and the transcript's pinyin."""
    ref_chars = chars(ref_text)
    hyp = text_pinyin(hyp_text)

    def ok(i, j):
        e, g = exp_syls[i], hyp[j]
        if e[0] != g[0]: return False
        if ref_chars[i] in SANDHI_CHARS or e[1] == 5 or g[1] == 5: return True
        return e[1] == g[1]
    n, m = len(exp_syls), len(hyp)
    d = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n + 1): d[i][0] = i
    for j in range(m + 1): d[0][j] = j
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (not ok(i - 1, j - 1)))
    return d[n][m], n


def load_samples():
    pack = json.loads((root / 'web/src/data/packs/en-zh-v1.json').read_text(encoding='utf8'))
    samples = [{'id': e['id'], 'group': PACK_GROUPS.get(e['id'], 'pack'),
                'text': e['zh'], 'pinyin': e['pinyin']} for e in pack['entries']]
    samples += [{'id': i, 'group': g, 'text': t, 'pinyin': p} for i, g, t, p in EXTRA]
    for s in samples:
        s['syls'] = parse_pack_pinyin(s['pinyin'], len(chars(s['text'])))
    return samples


def aggregate(rows, pick):
    sel = [r for r in rows if pick(r)]
    return {'n': len(sel),
            'cer': sum(r['char_err'] for r in sel) / sum(r['chars'] for r in sel),
            'pinyin': 1 - sum(r['pinyin_err'] for r in sel) / sum(r['pinyin_n'] for r in sel),
            'exact': sum(r['char_err'] == 0 for r in sel) / len(sel),
            'mean_dur': sum(r['dur'] for r in sel) / len(sel),
            'cps': sum(r['chars'] for r in sel) / sum(r['dur'] for r in sel)}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--whisper', default='small', help='whisper model name (default small)')
    ap.add_argument('--g2p', choices=['espeak', 'misaki'], default='espeak',
                    help="text->phoneme front end: espeak = kokoro-onnx's built-in lang 'cmn' "
                         "(what generate-audio.py uses); misaki = misaki.zh.ZHG2P phonemes")
    ap.add_argument('--voices', default=','.join(VOICES))
    ap.add_argument('--out', default='voice-comparison.json')
    ap.add_argument('--keep-audio', help='directory to keep the rendered wav files in')
    args = ap.parse_args()

    from kokoro_onnx import Kokoro
    import whisper
    models = Path(os.environ['KOKORO_MODELS'])
    kokoro = Kokoro(str(models / 'kokoro-v1.0.onnx'), str(models / 'voices-v1.0.bin'))
    asr = whisper.load_model(args.whisper)
    samples = load_samples()
    if args.g2p == 'misaki':
        from misaki import zh
        g2p = zh.ZHG2P(version='1.0')  # Kokoro v1.0 phoneme set

        def render(text, voice):
            return kokoro.create(g2p(text)[0], voice=voice, lang='cmn', is_phonemes=True, speed=1.0)
    else:
        def render(text, voice):
            return kokoro.create(text, voice=voice, lang='cmn', speed=1.0)
    work = Path(args.keep_audio) if args.keep_audio else Path(tempfile.mkdtemp(prefix='sayback-voices-'))
    work.mkdir(parents=True, exist_ok=True)

    # Ceiling: dictionary pinyin of the intended text vs pack pinyin (voice-independent).
    errs = [pinyin_errors(s['syls'], s['text'], s['text']) for s in samples]
    results = {'whisper': args.whisper, 'g2p': args.g2p, 'samples': len(samples),
               'pinyin_ceiling': round(1 - sum(e for e, _ in errs) / sum(n for _, n in errs), 4),
               'voices': {}}
    for voice in args.voices.split(','):
        rows = []
        for s in samples:
            audio, sr = render(s['text'], voice)
            path = work / f"{voice}-{s['id']}.wav"
            sf.write(path, audio, sr)
            hyp = asr.transcribe(str(path), language='zh', temperature=0.0, fp16=False,
                                 condition_on_previous_text=False,
                                 initial_prompt='以下是普通话的句子。')['text'].strip()
            hyp_n, ref_n = digits_to_cn(chars(hyp)), chars(s['text'])
            perr, pn = pinyin_errors(s['syls'], s['text'], hyp_n)
            rows.append({'id': s['id'], 'group': s['group'], 'ref': s['text'], 'hyp': hyp,
                         'char_err': edit_distance(ref_n, hyp_n), 'chars': len(ref_n),
                         'pinyin_err': perr, 'pinyin_n': pn, 'dur': round(len(audio) / sr, 3)})
            print(voice, s['id'], s['text'], '->', hyp, file=sys.stderr, flush=True)
        results['voices'][voice] = {
            'all': aggregate(rows, lambda r: True),
            **{g: aggregate(rows, lambda r, g=g: r['group'] == g) for g in ('sandhi', 'polyphone', 'number')},
            'rows': rows}

    Path(args.out).write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding='utf8')
    print(f"\nG2P `{args.g2p}`, Whisper `{args.whisper}`, {len(samples)} sentences per voice; "
          f"pinyin ceiling (intended text vs pack pinyin) = {results['pinyin_ceiling']:.1%}\n")
    print('| Voice | CER | Exact | Pinyin | Sandhi CER | Polyphone CER | Number CER | Mean s | chars/s |')
    print('|---|---|---|---|---|---|---|---|---|')
    for v, r in results['voices'].items():
        a = r['all']
        print(f"| `{v}` | {a['cer']:.1%} | {a['exact']:.0%} | {a['pinyin']:.1%} | "
              f"{r['sandhi']['cer']:.1%} | {r['polyphone']['cer']:.1%} | {r['number']['cer']:.1%} | "
              f"{a['mean_dur']:.2f} | {a['cps']:.1f} |")
    print('\nMisrecognised sentences (reference -> transcript):')
    for v, r in results['voices'].items():
        bad = [f"{x['ref']}->{x['hyp']}" for x in r['rows'] if x['char_err']]
        print(f"- `{v}` ({len(bad)}): " + '; '.join(bad))


if __name__ == '__main__':
    main()

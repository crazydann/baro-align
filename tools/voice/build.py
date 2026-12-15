"""바로 코치 한국어 음성 제작. 앱 실행이나 배포에는 파이썬이 필요하지 않다."""
import argparse
import hashlib
import json
import subprocess
import tempfile
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

HERE = Path(__file__).resolve().parent
RATE = 44100


@lru_cache(maxsize=1)
def engine(model):
    import sherpa_onnx as sh
    files = ('duration_predictor.int8.onnx', 'text_encoder.int8.onnx', 'vector_estimator.int8.onnx',
             'vocoder.int8.onnx', 'tts.json', 'unicode_indexer.bin', 'voice.bin')
    voice = sh.OfflineTtsSupertonicModelConfig(*(str(model / f) for f in files))
    cfg = sh.OfflineTtsModelConfig(supertonic=voice, num_threads=1)
    return sh.OfflineTts(sh.OfflineTtsConfig(model=cfg, max_num_sentences=1, silence_scale=0.2))


def generate(model, group, text, path):
    import sherpa_onnx as sh
    cfg = sh.GenerationConfig()
    cfg.sid = 0
    clear = group in ('pace', 'polish', 'diction', 'score')
    cfg.speed, cfg.num_steps = (1.02, 12) if clear else (1.09, 9)
    cfg.extra = {'lang': 'ko', 'seed': '49' if clear else '83'}
    out = engine(model).generate(text, cfg)
    pcm = np.asarray(out.samples, dtype=np.float32).clip(-1, 1)
    wavfile.write(path, out.sample_rate, (pcm * 32767).astype('int16'))


def normalize(path):
    # 낮은 잡음을 걷어내고 10ms 단위로 앞뒤 공백만 줄인다. 짧은 받침과 숨소리를 남긴다.
    sr, samples = wavfile.read(path)
    if sr != RATE:
        raise ValueError(path)
    w = signal.sosfilt(signal.butter(2, 70, btype='highpass', fs=sr, output='sos'), samples / 32768.)
    unit = sr // 100
    rms = np.sqrt(np.mean(w[:len(w) // unit * unit].reshape(-1, unit) ** 2, axis=1))
    active = np.where(rms > rms.max() * .022)[0]
    if not len(active):
        raise ValueError(f'무음 {path}')
    w = w[max(0, (active[0] - 3) * unit):(active[-1] + 6) * unit]
    target = .113 / np.sqrt(np.mean(rms[rms > rms.max() * .11] ** 2))
    w *= min(.91 / np.max(abs(w)), target)
    n = sr // 125
    w[:n] *= np.linspace(0, 1, n)
    w[-n:] *= np.linspace(1, 0, n)
    return w


def encode(w, limit, target):
    length = len(w) / RATE
    speed = round(max(1, length / limit), 3) if limit else 1
    effect = f'atempo={speed}' if speed > 1 else 'anull'
    subprocess.run(['ffmpeg', '-nostdin', '-y', '-loglevel', 'error', '-threads', '1', '-filter_threads', '1',
                    '-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', 'pipe:0', '-af', effect, '-ar', '24000',
                    '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '56k', '-map_metadata', '-1', '-bitexact', str(target)],
                   input=(w * 32767).astype('<i2').tobytes(), check=True)
    return target.read_bytes(), round(1000 * length / speed)


def build(model, cache, output):
    cache.mkdir(exist_ok=True, parents=True)
    lines = json.loads((HERE / 'lines.json').read_text(encoding='utf-8'))

    @lru_cache(maxsize=96)
    def fragment(group, text):
        if group == 'pause':
            return np.zeros(round(RATE * text))
        path = cache / (group + '-' + hashlib.sha256(text.encode()).hexdigest()[:12] + '.wav')
        if not path.exists():
            generate(model, group, text, path)
        return normalize(path)

    index, seen, data = {}, {}, bytearray()
    with tempfile.TemporaryDirectory() as tmp:
        for key, (parts, limit) in lines.items():
            recipe = json.dumps([parts, limit])
            if recipe not in seen:
                samples = np.concatenate([fragment(*p) for p in parts])
                mp3, ms = encode(samples, limit, Path(tmp) / 'clip.mp3')
                seen[recipe] = [len(data), len(mp3), ms]
                data.extend(mp3)
            index[key] = seen[recipe]
    output.mkdir(exist_ok=True, parents=True)
    (output / 'ko.bin').write_bytes(data)
    entries = [json.dumps(k, ensure_ascii=False) + ': ' + json.dumps(v) for k, v in index.items()]
    (output / 'ko.json').write_text('{' + ',\n '.join(entries) + '}\n', encoding='utf-8')
    print(f'{len(index)}개 문구 · {len(seen)}개 음성 · {len(data):,}바이트')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('model', type=Path)
    parser.add_argument('cache', type=Path)
    parser.add_argument('--output', type=Path, default=HERE.parents[1] / 'vendor' / 'voice')
    args = parser.parse_args()
    build(args.model, args.cache, args.output)

"""Makes the background noises from the original recordings listed in src/sounds/SOUNDS.md.

    python3 noise-sounds.py <folder with the originals> <folder to write to> [name ...]

Nothing is generated. It cuts a quiet stretch out of each recording, takes away
rumble and hum, joins the end to the start so it can repeat, widens it and sets
the loudness. Needs ffmpeg, numpy and scipy.

Each file holds the loop with a little of its end before it and a little of its
start after it, so the join never falls on the edge of the compressed audio.
src/renderer/audio.js knows these two numbers as LEAD and TAIL.
"""
import subprocess, sys
from pathlib import Path
import numpy as np
from scipy.signal import butter, iirnotch, sosfiltfilt, filtfilt

SR = 48000
LEAD, TAIL = 0.5, 0.5
# from, to: the stretch to use, in seconds. low, high: what to keep, in Hz.
# shelf: (below this many Hz, by this many dB). hum: tones to soften. calm: (band, Hz, dB) holds
# sudden knocks or rustles in that band to this much above its usual level.
# join: seconds of overlap at the seam. wide: 1 is two separate ears, 0 is one. even: smooth slow changes in level.
SOUNDS = {
    'rain':     dict(file='200273', start=1.5, end=94.0, low=70, high=11500, join=5, wide=.65, lufs=-20),
    'ocean':    dict(file='610325', start=1.5, end=87.5, low=45, high=15000, join=7, wide=.55, lufs=-20, even=False),
    'forest':   dict(file='321995', start=.3, end=60.0, low=170, high=14000, join=4, wide=.6, lufs=-21.5, shelf=(700, -5)),
    'stream':   dict(file='549212', start=1.5, end=135.0, low=110, high=15000, join=5, wide=.65, lufs=-20.5, calm=('low', 250, 6)),
    'campfire': dict(file='187079', start=1.5, end=95.0, low=60, high=16000, join=5, wide=.5, lufs=-21, shelf=(350, -7)),
    'night':    dict(file='607193', start=1.0, end=110.5, low=160, high=13500, join=5, wide=.55, lufs=-24, calm=('low', 2200, 5)),
    'airplane': dict(file='456092', start=2.0, end=153.0, low=45, high=9000, join=6, wide=.5, lufs=-20.5, hum=[], calm=('high', 3000, 3)),
}


def load(folder, name):
    file = next(Path(folder).glob(f'{name}.*'))
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', file, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def band(x, kind, hz, order=4):
    return sosfiltfilt(butter(order // 2, hz, kind, fs=SR, output='sos'), x)


def level(x, seconds):
    """How loud it is over time, smoothed over this many seconds."""
    step = 480
    e = (x[:len(x) // step * step].reshape(-1, step) ** 2).mean(1)
    n = max(1, round(seconds * SR / step))
    e = np.convolve(np.pad(e, n, 'reflect'), np.hanning(n + 2)[1:-1] / np.hanning(n + 2)[1:-1].sum(), 'same')[n:-n]
    return np.sqrt(np.interp(np.arange(len(x)) / step - .5, np.arange(len(e)), e)) + 1e-9


def hold(x, db):
    """Turn down moments that stand out from the usual level by more than this."""
    e = level(x, .06)
    limit = np.median(e) * 10 ** (db / 20)
    return x * np.minimum(1, limit / e)


def lufs(x):
    out = subprocess.run(['ffmpeg', '-hide_banner', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-af', 'ebur128', '-f', 'null', '-'], input=x.astype(np.float32).tobytes(), capture_output=True).stderr.decode()
    return float(out.rsplit('I:', 1)[1].split('LUFS')[0])


def make(folder, file, start, end, low, high, join, wide, lufs_target, shelf=None, hum=(), calm=None, even=True):
    x = load(folder, file)
    x = band(band(x, 'highpass', low), 'lowpass', high)
    if shelf:
        x = x + band(x, 'lowpass', shelf[0], 2) * (10 ** (shelf[1] / 20) - 1)
    for hz in hum:
        soft = filtfilt(*iirnotch(hz, 12, SR), x)
        x = soft * .7 + x * .3
    if calm:
        part = band(x, 'lowpass' if calm[0] == 'low' else 'highpass', calm[1])
        x = x - part + hold(part, calm[2])
    x = x[int(start * SR):int(end * SR)]
    if even:
        e = level(x, 9)
        x = x * np.clip(np.median(e) / e, .7, 1.42)
    n, f = len(x) - int(join * SR), int(join * SR)
    k = np.linspace(0, np.pi / 2, f)
    loop = x[:n].copy()
    loop[:f] = x[:f] * np.sin(k) + x[n:] * np.cos(k)
    # The other ear hears the same place at another moment. That is what makes it wide.
    other = np.roll(loop, int(n * .47))
    c = 1 - wide
    y = np.stack([loop + c * other, other + c * loop], 1)
    y *= 10 ** ((lufs_target - lufs(y)) / 20)
    top = .89
    y = np.where(np.abs(y) > top * .6, np.sign(y) * top * (.6 + .4 * np.tanh((np.abs(y) / top - .6) / .4)), y)
    return y


if __name__ == '__main__':
    folder, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[3:] or SOUNDS:
        spec = dict(SOUNDS[name]); spec['lufs_target'] = spec.pop('lufs')
        y = make(folder, **spec)
        a, b = int(LEAD * SR), int(TAIL * SR)
        whole = np.concatenate([y[-a:], y, y[:b]])
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libopus', '-b:a', '112k', '-map_metadata', '-1', out / f'{name}.ogg'], input=whole.astype(np.float32).tobytes(), check=True)
        print(f'{name:9} {len(y) / SR:6.2f} s  {lufs(y):6.1f} LUFS  peak {np.abs(y).max():.2f}  {(out / f"{name}.ogg").stat().st_size / 1e6:.2f} MB')

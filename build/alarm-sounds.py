"""Cuts the themes' alarm sounds from the original recordings listed in src/themes/SOUNDS.md.

    python3 alarm-sounds.py <folder with the originals> <folder to write to>

It only trims, layers, fades, retunes and sets the loudness. Needs ffmpeg and numpy.
"""
import re, subprocess, sys
from pathlib import Path
import numpy as np

SR = 44100
src, out = Path(sys.argv[1]), Path(sys.argv[2])
rng = np.random.default_rng(7)


def load(name, tune=1.0):
    """Stereo samples. `tune` above 1 plays the recording faster and higher, like a smaller bell."""
    af = f'asetrate={round(SR * tune)},aresample={SR}' if tune != 1 else 'anull'
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', src / name, '-ar', str(SR), '-af', f'aresample={SR},{af}', '-ac', '2', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def cut(x, start=None, length=None, fade_in=0.004, fade_out=0.05):
    """From just before the first loud moment, unless a start is given."""
    a = int(start * SR) if start is not None else max(0, int(np.argmax(np.abs(x).max(1) > np.abs(x).max() * 0.05)) - int(0.006 * SR))
    x = x[a:a + int(length * SR)] if length else x[a:]
    x = x.copy()
    i, o = int(fade_in * SR), min(len(x), int(fade_out * SR))
    x[:i] *= np.sin(np.linspace(0, np.pi / 2, i))[:, None] ** 2
    x[-o:] *= np.cos(np.linspace(0, np.pi / 2, o))[:, None] ** 2
    return x


def lay(length, *parts):
    y = np.zeros((int(length * SR), 2))
    for at, gain, x in parts:
        a = int(at * SR)
        n = min(len(x), len(y) - a)
        y[a:a + n] += x[:n] * gain
    return y


def pan(x, p):
    return x * [np.cos((p + 1) * np.pi / 4) * np.sqrt(2), np.sin((p + 1) * np.pi / 4) * np.sqrt(2)]


def air(x, seconds, wet):
    """A little outdoor space around a very dry recording."""
    n = int(seconds * SR)
    tail = rng.standard_normal((n, 2)) * np.exp(-5 * np.arange(n) / n)[:, None]
    tail = np.stack([np.convolve(tail[:, c], np.ones(12) / 12, 'same') for c in (0, 1)], 1)
    tail /= np.sqrt((tail ** 2).sum(0))
    m = len(x) + n
    y = np.fft.irfft(np.fft.rfft(x, m, 0) * np.fft.rfft(tail, m, 0), m, 0)
    y[:len(x)] = x + y[:len(x)] * wet
    y[len(x):] *= wet
    return y


def measure(x, extra='anull'):
    p = subprocess.run(['ffmpeg', '-hide_banner', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-af', f'apad=pad_dur=1,{extra},ebur128=peak=true', '-f', 'null', '-'], input=x.astype(np.float32).tobytes(), capture_output=True).stderr.decode()
    return max(float(v) for v in re.findall(r' M:\s*(-?[\d.]+)', p)), float(re.findall(r'Peak:\s+(-?[\d.]+) dBFS', p)[-1])


def save(name, x, loud=-15.0, peak=-1.5):
    """The same loudest moment for every theme, and never close to clipping."""
    m, p = measure(x)
    x = x * 10 ** (min(loud - m, peak - p) / 20)
    f = out / f'{name}.mp3'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '160k', '-map_metadata', '-1', f], input=x.astype(np.float32).tobytes(), check=True)
    m, p = measure(x)
    s, _ = measure(x, 'highpass=f=200:p=2')
    print(f'{name}: {len(x) / SR:.1f} s, loudest moment {m} LUFS, {s} on laptop speakers, peak {p} dB, {f.stat().st_size // 1024} KB')


# Regular: a counter bell, tapped twice, like a kitchen calling "order up".
bell = load('149270.wav')
save('regular', lay(4.2, (0, 0.8, cut(bell, None, 4, fade_out=2)), (0.34, 1, cut(bell, None, 3.8, fade_out=2))))

# Zen: one soft stroke on a large gong, left to ring.
save('zen', cut(load('gong_mf.wav'), None, 15, fade_in=0.012, fade_out=7), loud=-13.5)

# Agate: a struck crystal glass, then the same glass retuned as three smaller ones.
notes = [(0, 1, -0.3, 0.9), (0.26, 5 / 4, 0.25, 0.75), (0.52, 3 / 2, -0.1, 0.7), (0.9, 2, 0.35, 0.6)]
save('agate', lay(6.5, *[(at, g, pan(cut(load('206150.wav', t), None, 5.5 / t, fade_out=2.5 / t), p)) for at, t, p, g in notes]))

# Field Guide: three calls of one blackbird, with the pauses a bird leaves.
calls = [('189542.wav', 0, 2.2, 0), ('189543.wav', 0, 2.0, 2.9), ('189551.wav', 0, 1.75, 5.6)]
parts = [cut(load(n), a, l, fade_in=0.01, fade_out=0.09) for n, a, l, _ in calls]
parts = [(at, 10 ** (-(measure(x)[0] + 15) / 20), x) for x, (_, _, _, at) in zip(parts, calls)]
save('mushroom', air(lay(7.5, *parts), 1.1, 0.16))

# Kintsugi: three pieces of a tea bowl click into place, each a little higher, then the whole bowl rings.
# The clicks are retuned to go with the ring (778 Hz): D, G and B above it.
pieces = [('60470.wav', 1167 / 1588, 0, -0.35, 0.5), ('60469.wav', 1556 / 1593, 0.46, 0.3, 0.75), ('60473.wav', 1945 / 1947, 0.92, -0.1, 0.8)]
parts = []
for name, tune, at, side, gain in pieces:
    x = cut(load(name, tune), None, 0.6, fade_in=0.002, fade_out=0.25)
    parts.append((at, gain * 0.32 / abs(x).max(), pan(x, side)))
ring = cut(load('417117.wav'), None, 9, fade_in=0.004, fade_out=4.5)
save('kintsugi', air(lay(10.6, *parts, (1.5, 1, ring)), 0.9, 0.12))

# Old Maps: four bells, struck in pairs, on a ship's bell retuned a little deeper.
one = lambda gain, tune: gain * cut(load('353233.wav', tune), None, 5, fade_out=3)
save('old-maps', air(lay(6.4, (0, 1, one(0.86, 0.8)), (0.42, 1, one(1, 0.801)), (1.62, 1, one(0.84, 0.8)), (2.04, 1, one(0.96, 0.799))), 1.3, 0.16))

# Night Sky: one glockenspiel bar, struck once and retuned as five, like stars coming out, with bar chimes far behind.
def star(ratio, length, fade): return cut(load('373364.wav', ratio), None, length, fade_out=fade)
C, D, G, LOW, HIGH = 1, 2 ** (2 / 12), 2 ** (7 / 12), 2 ** (-5 / 12), 2
chimes = cut(load('375627.wav', 0.75), 0.3, 6, fade_in=1.2, fade_out=3)
night = lay(7, (0, 1.0, pan(star(LOW, 5, 3), -0.35)), (0.42, 0.9, pan(star(C, 5, 3), 0.1)), (0.84, 0.8, pan(star(D, 4.5, 3), 0.4)),
            (1.32, 0.85, pan(star(G, 4.5, 3), -0.1)), (2.0, 0.35, pan(star(HIGH, 3, 2), 0.5)), (2.4, 0.7, pan(star(LOW, 4.5, 3), 0)),
            (0.7, 0.24, chimes))
night = air(night, 1.6, 0.35)[:int(7.4 * SR)]
save('night-sky', cut(night, 0, 7.4, fade_out=1.6))

# Tea: a china cup rings, tea is poured into a cup until it is full, and two cups ring to say it is ready.
def ding(at, tune, length):
    return cut(load('325252.wav', tune), at / tune, length, fade_out=length * 0.6)
def quiet(x, loud):
    return x * 10 ** ((loud - measure(x)[0]) / 20)
pour = cut(load('347385.wav'), 5.08, 3.7, fade_in=0.1, fade_out=0.35)
low = np.fft.rfft(pour, axis=0); f = np.fft.rfftfreq(len(pour), 1 / SR)
pour = np.fft.irfft(low * (1 / (1 + (130 / np.maximum(f, 1)) ** 6))[:, None], len(pour), axis=0)  # takes out the rumble of the table
one, two = quiet(ding(1.36, 1, 2.4), -15), quiet(ding(6.22, 4 / 3, 1.75), -16)
save('tea', air(lay(7.4,
    (0, 0.9, pan(one, -0.25)),
    (0.45, 1, quiet(pour, -19.5)),
    (4.45, 0.8, pan(one, -0.25)),
    (4.73, 0.9, pan(two, 0.3)),
    (5.1, 1, pan(one, -0.25))), 0.5, 0.05))

# Web: two slow calls of low horns over a soft drum. Each call opens and closes like a mouth, "womp", and the second is fuller.
def low(x, hz, order=2):
    """Lets everything above hz fade out."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(np.fft.rfft(x, axis=0) * (1 / np.sqrt(1 + (f / hz) ** (2 * order)))[:, None], len(x), 0)
def held(name, tune, start, length):
    """The even middle of a long note, all notes equally strong."""
    x = cut(load(name, tune), start, length, fade_in=0.03, fade_out=0.1)
    return x / np.sqrt((x ** 2).mean())
def womp(x, rise, hold, fall, dark, bright):
    """Quick to open and slow to close: the tone goes from dark to bright (both in Hz) and back, and the loudness with it."""
    def swell(t):
        return np.where(t < rise, np.sin(np.clip(t / rise, 0, 1) * np.pi / 2), np.cos(np.clip((t - rise - hold) / fall, 0, 1) * np.pi / 2)) ** 2
    size, step, n = 2048, 256, int((rise + hold + fall) * SR)
    window, f = np.hanning(size + 1)[:size, None], np.fft.rfftfreq(size, 1 / SR)
    x = np.pad(x[:n], ((size, size + max(0, n - len(x))), (0, 0)))
    y = np.zeros_like(x)
    for k in range(0, len(x) - size, step):
        top = dark * (bright / dark) ** swell((k - size / 2) / SR)
        shape = 1 / np.sqrt(1 + (f / top) ** 6) * (1 + 0.5 * np.exp(-((f / top - 0.8) / 0.35) ** 2))
        y[k:k + size] += np.fft.irfft(np.fft.rfft(x[k:k + size] * window, axis=0) * shape[:, None], size, 0) * window
    return y[size:size + n] / 3 * swell(np.arange(n) / SR)[:, None] ** 0.8
def hall(x, seconds, wet):
    """A warm hall, where the high tones die away long before the low ones."""
    n = int(seconds * SR)
    t, f, tail = np.arange(n) / SR, np.fft.rfftfreq(n, 1 / SR), np.zeros((n, 2))
    for a, b, last in ((60, 180, 1), (180, 500, 0.8), (500, 1400, 0.5), (1400, 4000, 0.28)):
        band = np.fft.rfft(rng.standard_normal((n, 2)), axis=0) * ((f >= a) & (f < b))[:, None]
        tail += np.fft.irfft(band, n, 0) * np.exp(-6.9 * t / (seconds * last))[:, None]
    tail *= np.minimum(1, t / 0.03)[:, None]
    tail /= np.sqrt((tail ** 2).sum(0))
    m = len(x) + n
    y = np.fft.irfft(np.fft.rfft(x, m, 0) * np.fft.rfft(tail, m, 0), m, 0) * wet
    y[:len(x)] += x
    return y
horns = lay(3.2,
    (0, 0.8, pan(held('374953.wav', 0.5, 0.5, 3.2), -0.5)),      # trombones, an octave down
    (0.014, 0.8, pan(held('374951.wav', 0.5015, 0.5, 3.2), 0.5)),
    (0.006, 0.8, held('374265.wav', 0.998, 0.15, 2.4)),          # tubas
    (0.01, 0.75, held('374266.wav', 0.5, 0.15, 3.2)))
fuller = lay(3, (0, 0.75, pan(held('375035.wav', 1, 0.25, 3), 0.25)), (0, 0.5, pan(held('374263.wav', 1.001, 0.3, 3), -0.25)), (0, 0.55, horns))
drum = low(cut(load('373919.wav', 0.482), None, 4, fade_in=0.015, fade_out=2), 420)
drum /= np.abs(drum).max()
web = lay(5.4,
    (0, 5, drum), (0.03, 1, womp(low(horns, 700), 0.28, 0.2, 1.3, 90, 480)),
    (1.72, 4.4, drum), (1.75, 1.05, womp(fuller, 0.3, 0.35, 2.2, 90, 560)))
web = hall(np.tanh(web / np.abs(web).max() * 1.4), 3, 0.6)       # the rounding adds overtones, so small speakers can hint at the deep notes
f = np.fft.rfftfreq(len(web), 1 / SR)
deep = (1 / (1 + (f / 130) ** 4))[:, None]                       # the deepest part goes to the middle, and what no speaker plays goes away
tones = np.fft.rfft(web, axis=0) / np.sqrt(1 + (32 / np.maximum(f, 1)) ** 6)[:, None]
web = np.fft.irfft(tones * (1 - deep) + tones.mean(1, keepdims=True) * deep, len(web), 0)
save('web', cut(web, 0, 6.6, fade_in=0.002, fade_out=1.4))

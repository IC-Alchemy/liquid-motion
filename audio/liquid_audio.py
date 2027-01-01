"""Sound for liquid-motion films, synthesised from score.json. No samples.

    from liquid_audio import *
    song = Song(__file__)                       # reads score.json next to the script
    song.add('drop', plip(74), song.T['land'], .8)
    song.master(song.mixdown())                 # writes out/music.wav

Times are film seconds and notes are MIDI numbers. Instruments return mono or stereo arrays at 48 kHz.
"""
import json
import os

import numpy as np
from numba import njit
from scipy.io import wavfile
from scipy.ndimage import minimum_filter1d
from scipy.signal import butter, fftconvolve, sosfilt

SR = 48000
TAU = 2 * np.pi
BUSES = ('drums', 'bass', 'pad', 'pluck', 'fx', 'drop')
rng = np.random.default_rng(7)


# --- building blocks ---

def seed(n):
    """Start the random numbers again, so that a film sounds the same on every run."""
    global rng
    rng = np.random.default_rng(n)


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def times(seconds):
    return np.arange(int(seconds * SR)) / SR


def noise(seconds):
    return rng.standard_normal(int(seconds * SR))


def filt(x, freq, kind='low', order=2):
    """kind is low, high or band. A band takes [low, high]."""
    return sosfilt(butter(order, np.array(freq) / (SR / 2), kind, output='sos'), x, axis=0)


@njit(cache=True)
def sweep(x, cutoff, q):
    """State-variable low-pass whose cutoff moves. cutoff is one value per sample."""
    y = np.empty_like(x)
    a = b = 0.
    k = 1. / q
    for i in range(len(x)):
        g = np.tan(np.pi * min(cutoff[i], 20000.) / 48000.)
        a1 = 1. / (1. + g * (g + k))
        v3 = x[i] - b
        v1 = a1 * a + g * a1 * v3
        v2 = b + g * v1
        a = 2 * v1 - a
        b = 2 * v2 - b
        y[i] = v2
    return y


def fade(x, attack=.002, release=.01):
    n = len(x)
    e = np.ones(n)
    i, j = max(int(attack * SR), 1), max(int(release * SR), 1)
    e[:i] *= np.linspace(0, 1, i)
    e[-j:] *= np.linspace(1, 0, j)
    return x * (e if x.ndim == 1 else e[:, None])


# --- instruments ---

def plip(note, seconds=.5, bend=.55, decay=9.):
    """A drop hitting water: the air cavity closes, so the pitch runs up into the note."""
    t = times(seconds)
    phase = TAU * np.cumsum(hz(note) * (1 - bend * np.exp(-t * 42))) / SR
    return fade(np.sin(phase) * np.exp(-t * decay) + .22 * np.sin(2.01 * phase) * np.exp(-t * decay * 2.4)
                + .10 * filt(noise(seconds), 3500, 'high') * np.exp(-t * 160), .001)


def pluck(note, seconds=.7, bright=1.):
    """A warm mallet."""
    t = times(seconds)
    f = hz(note)
    mod = np.sin(TAU * f * 3.0 * t) * np.exp(-t * 26) * 1.5 * bright
    return fade((np.sin(TAU * f * t + mod) + .35 * np.sin(TAU * 2 * f * t) * np.exp(-t * 7)) * np.exp(-t * 5.2), .001)


def bell(note, seconds=2.):
    t = times(seconds)
    f = hz(note)
    partials = [(1, 1, 2, 0), (2.0, .5, 3, 1), (3.01, .25, 5, 2), (5.4, .12, 9, .5)]
    return fade(sum(a * np.sin(TAU * f * r * t + p) * np.exp(-t * k) for r, a, k, p in partials), .001)


def saws(notes, seconds, cutoff, detune=.11, voices=5):
    """A stereo chord of detuned saws. cutoff is one frequency, or one per sample for a filter sweep."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for note in notes:
        for v in range(voices):
            f = hz(note + detune * (v - (voices - 1) / 2) / 2 * 1.6)
            phase = (rng.random() + f * t) % 1.
            step = f / SR
            w = 2 * phase - 1
            a = phase < step  # rounds off the jump, which would alias
            q = phase[a] / step
            w[a] -= q + q - q * q - 1
            b = phase > 1 - step
            q = (phase[b] - 1) / step
            w[b] -= q * q + q + q + 1
            pan = (v / (voices - 1) * 2 - 1) * .8
            out[:, 0] += w * (1 - pan) / 2
            out[:, 1] += w * (1 + pan) / 2
    cutoff = np.broadcast_to(np.asarray(cutoff, float), (n,)).copy()
    return np.stack([sweep(out[:, c].copy(), cutoff, .8) for c in (0, 1)], 1) / len(notes) / 2.2


def kick(seconds=.42, freq=46):
    t = times(seconds)
    return fade(np.sin(TAU * np.cumsum(freq + 150 * np.exp(-t * 34)) / SR) * np.exp(-t * 7.5)
                + .25 * filt(noise(seconds), 2500, 'high') * np.exp(-t * 320), .0005)


def clap():
    n = filt(noise(.4), [900, 7500], 'band')
    t = times(.4)
    hands = sum(np.where(t >= o, np.exp(-(t - o) * 190), 0) for o in (0, .011, .021)) * .7
    return fade(n * (hands + np.where(t > .028, np.exp(-(t - .028) * 17), 0)) * .8)


def hat(seconds=.05, is_open=False):
    seconds = .32 if is_open else seconds
    return fade(filt(noise(seconds), 7600, 'high') * np.exp(-times(seconds) * (13 if is_open else 85)), .0005)


def shaker():
    return fade(filt(noise(.09), [4200, 11000], 'band') * np.sin(np.pi * times(.09) / .09) ** 2)


def boom(seconds=2.6):
    t = times(seconds)
    return fade(np.tanh(1.7 * np.sin(TAU * np.cumsum(33 + 62 * np.exp(-t * 9)) / SR) * np.exp(-t * 1.9)), .001, .3)


def splash(seconds=1.6):
    t = times(seconds)
    x = np.stack([noise(seconds), noise(seconds)], 1)
    return fade(filt(x, 1400, 'high') * (np.exp(-t * 4.5) * .8 + np.exp(-t * 45))[:, None], .001, .2)


def whoosh(seconds, up=True, low=300, high=7000):
    """Filtered air. up=True rises into a hit, so start it `seconds` before the hit."""
    t = np.linspace(0, 1, int(seconds * SR))
    k = t if up else 1 - t
    cutoff = low * (high / low) ** k
    x = np.stack([sweep(noise(seconds), cutoff, 1.6) for _ in (0, 1)], 1)
    return fade(x * ((k ** 2.2 if up else (1 - t) ** 1.6)[:, None]), .01, .004 if up else .1)


def space(seconds, decay, low, high, delay=.012):
    """A room or hall to put sounds in, as an impulse response for reverb()."""
    n = int(seconds * SR)
    x = rng.standard_normal((n, 2)) * np.exp(-np.arange(n) / SR * decay)[:, None]
    x = filt(filt(x, low, 'high', 1), high, 'low', 1)
    x = np.concatenate([np.zeros((int(delay * SR), 2)), x])
    return x / np.sqrt((x ** 2).sum(0))


def reverb(x, impulse):
    return np.stack([fftconvolve(x[:, c], impulse[:, c])[:len(x)] for c in (0, 1)], 1)


# --- measuring and mastering ---

def loudness(x):
    """Integrated loudness in LUFS (ITU-R BS.1770)."""
    y = sosfilt([[1.53512485958697, -2.69169618940638, 1.19839281085285, 1, -1.69065929318241, .73248077421585]], x, axis=0)
    y = sosfilt([[1, -2, 1, 1, -1.99004745483398, .99007225036621]], y, axis=0)
    window, hop = int(.4 * SR), int(.1 * SR)
    power = np.array([(y[i:i + window] ** 2).mean(0).sum() for i in range(0, len(y) - window, hop)])
    level = -.691 + 10 * np.log10(power + 1e-12)
    if not (level > -70).any():
        return -np.inf
    relative = -.691 + 10 * np.log10(power[level > -70].mean()) - 10
    return -.691 + 10 * np.log10(power[(level > -70) & (level > relative)].mean())


@njit(cache=True)
def _follow(x, need, lowest, release):
    out = np.empty_like(x)
    e = 1.
    for i in range(len(x)):
        e = min(lowest[i], e + (1. - e) * release) if lowest[i] >= e else e + (lowest[i] - e) * .03
        out[i] = x[i] * min(e, need[i])
    return out


def limit(x, ceiling, release):
    """Look-ahead limiter: turns the level down 5 ms before a peak, so nothing passes the ceiling."""
    need = np.minimum(1., ceiling / np.maximum(np.abs(x).max(1), 1e-9))
    ahead = 240
    lowest = minimum_filter1d(need, ahead, origin=-(ahead // 2), mode='constant', cval=1.)
    return _follow(x, need, lowest, release)


class Song:
    """Six stereo tracks (drums, bass, pad, pluck, fx, drop) as long as the film."""

    def __init__(self, script, random_seed=7):
        self.folder = os.path.dirname(os.path.abspath(script))
        with open(os.path.join(self.folder, 'score.json'), encoding='utf8') as f:
            self.score = json.load(f)
        self.T = self.score.get('T', {})
        self.seconds = self.score['DURATION']
        self.length = int(self.seconds * SR)
        self.tracks = {k: np.zeros((self.length + SR * 6, 2)) for k in BUSES}
        self.kicks = []  # times at which pad and bass duck
        seed(random_seed)

    def add(self, track, sound, at, gain=1., pan=0.):
        """Place a sound. pan runs from -1 to 1 and works on mono sounds."""
        i = int(round(at * SR))
        if i < 0:
            sound, i = sound[-i:], 0
        if sound.ndim == 1:
            angle = (pan + 1) * np.pi / 4
            sound = np.stack([sound * np.cos(angle), sound * np.sin(angle)], 1) * 1.414
        target = self.tracks[track]
        n = min(len(sound), len(target) - i)
        if n > 0:
            target[i:i + n] += sound[:n] * gain

    def kick(self, at, gain=.7, sound=None):
        """A kick that also ducks the pad and bass."""
        self.kicks.append(at)
        self.add('drums', kick() if sound is None else sound, at, gain)

    def hit(self, at, gain=1.):
        """Boom, splash and kick together, for the big moments."""
        self.add('fx', boom(), at, .75 * gain)
        self.add('fx', splash(), at, .24 * gain)
        self.add('drums', kick(.5), at, .8 * gain)

    def mixdown(self, levels=None):
        """Duck, add the rooms and sum. levels changes a track's volume, such as {'pad': .6}."""
        level = {'drums': .95, 'bass': .85, 'pad': .80, 'pluck': 1., 'fx': .95, 'drop': 1., **(levels or {})}
        hall, room = space(3.4, 1.9, 280, 7000, .022), space(.7, 9, 200, 8000, .004)
        t = self.tracks
        duck = np.ones(len(t['fx']))
        m = int(.30 * SR)
        for k in self.kicks:
            i = int(k * SR)
            dip = 1 - .62 * (1 - np.linspace(0, 1, m) ** .7)
            duck[i:i + m] = np.minimum(duck[i:i + m], dip[:len(duck[i:i + m])])
        bus = {k: v * duck[:, None] if k in ('pad', 'bass') else v for k, v in t.items()}
        bus['pad'] = filt(bus['pad'], 130, 'high')
        wet = reverb(bus['pluck'] * .30 + bus['drop'] * .55 + bus['pad'] * .16 + bus['fx'] * .13, hall) * .85
        wet += reverb(bus['drums'] * .16 + bus['pluck'] * .1, room) * .6
        return sum(bus[k] * level[k] for k in level) + wet

    def silence(self, mix, start, end, tail=.09):
        """True silence, reverb included. The best way to make the next hit feel big."""
        i, j, f = int(start * SR), int(end * SR), int(tail * SR)
        mix[i:i + f] *= np.linspace(1, 0, f)[:, None] ** 2
        mix[i + f:j] = 0

    def tape_stop(self, mix, at, resume, seconds=.42):
        """Everything slows to a halt at `at` and is silent until `resume`."""
        i, j, d = int(at * SR), int(resume * SR), int(seconds * SR)
        source = mix[i:i + d].copy()
        position = np.minimum(np.cumsum(np.clip(1 - np.linspace(0, 1, d) ** .8, 0, 1)), d - 1)
        slowed = np.stack([np.interp(position, np.arange(d), source[:, c]) for c in (0, 1)], 1)
        mix[i:j] = 0
        mix[i:i + d] = slowed * np.linspace(1, 0, d)[:, None] ** .5

    def master(self, mix, lufs=None, fade_out=1.3):
        """Limit, set the loudness (-14 LUFS suits YouTube and social feeds) and write out/music.wav."""
        target = float(os.environ.get('LUFS', -14)) if lufs is None else lufs
        x = filt(mix[:self.length], 24, 'high')
        n = int(fade_out * SR)
        x[-n:] *= np.linspace(1, 0, n)[:, None] ** 1.5
        if np.abs(x).max() == 0:
            raise ValueError('The mix is silent. Add some sounds first.')
        x = x / np.abs(x).max()
        for _ in range(4):
            x = x * 10 ** ((target - loudness(x)) / 20)
            x = limit(np.tanh(x * .9) / .9, 10 ** (-1.6 / 20), .00012)
        folder = os.path.join(self.folder, 'out')
        os.makedirs(folder, exist_ok=True)
        wavfile.write(os.path.join(folder, 'music.wav'), SR, (np.clip(x, -1, 1) * 32767).astype(np.int16))
        print(f'out/music.wav: {len(x) / SR:.2f} s, {loudness(x):.1f} LUFS, peak {20 * np.log10(np.abs(x).max()):.1f} dBFS')
        return x


def levels(x, sections):
    """Print the level of each section: {'intro': (0, 2), ...}. A check for anyone who cannot listen."""
    for name, (start, end) in sections.items():
        part = x[int(start * SR):int(end * SR)]
        print(f'{name:12s} {20 * np.log10(np.sqrt((part ** 2).mean()) + 1e-9):6.1f} dB')

"""The Swarmory soundtrack. Every hit sits on an event in score.mjs that the picture also reads."""
import numpy as np

from liquid_audio import *
import liquid_audio as la

song = Song(__file__)
S, T = song.score, song.T

# --- harmony: D major with an open top ---
CH = {'D': [50, 57, 62, 66, 69, 76], 'Bm': [47, 54, 62, 66, 69, 73], 'G': [43, 55, 59, 62, 66, 69], 'A': [45, 57, 61, 64, 69, 71], 'Em': [40, 55, 59, 62, 66, 71], 'F#m': [42, 57, 61, 64, 66, 73]}
BARS = {6: 'Bm', 7: 'G', 8: 'D', 9: 'A', 10: 'Bm', 11: 'G', 12: 'Em', 13: 'A', 14: 'G', 15: 'D', 16: 'Bm', 17: 'G', 18: 'D', 19: 'A', 20: 'D', 21: 'G', 22: 'D'}
SCALE = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86, 88, 90, 93]
def tone(bar, k):  # k-th chord tone above middle D, so every event is in key with its bar
    p = sorted({(n % 12) for n in CH[BARS.get(bar, 'D')]}); up = [n for n in range(62, 100) if n % 12 in p]; return up[k % len(up)]

# 0-12: one drop, one goal, one breath
song.add('drop', plip(74, 1.2, .62, 4.2), T['land'], .85); song.add('drop', plip(62, 1.4, .5, 3.4), T['land'], .5); song.add('fx', boom(1.8), T['land'], .32)
t = times(2.05); song.add('fx', fade(np.sin(TAU * np.cumsum(60 + 50 * (t / 2) ** 3) / SR) * (t / 2) ** 2, .2, .3), 0, .10)
drone = saws([38, 50, 57], 9.6, np.linspace(160, 900, int(9.6 * SR)), .07); e = np.minimum(np.linspace(0, 6, len(drone)), 1); song.add('pad', fade(drone * e[:, None], .01, .1), 1.98, .30)
for i, m in enumerate([69, 74, 78, 81]): song.add('pluck', bell(m, 2.6), T['words1'] + i * .125, .10, (-.5, .4, -.2, .6)[i])
x = whoosh(1.7, True, 250, 2600); song.add('fx', x * np.sin(np.linspace(0, np.pi, len(x)))[:, None], 3.4, .05)
song.add('drop', plip(57, .8, .4, 6), T['pill'], .35); song.add('fx', whoosh(.5, False, 300, 4000), T['pill'], .06)
walk = [0, 2, 4, 2, 5, 4, 7, 5, 4, 5, 7, 8, 7, 5, 7, 9, 8, 7, 9, 10, 9, 11, 12]
for i, k in enumerate(S['KEYS']):
    c = filt(noise(.03), [1800, 6500], 'band') * np.exp(-times(.03) * 190); song.add('fx', fade(c), k['t'], .16 if k['ch'] != ' ' else .10, -.35 + .7 * i / len(S['KEYS']))
    if k['ch'] != ' ': song.add('pluck', pluck(SCALE[walk[i]] - 12, .5, .5 + i / 40), k['t'], .10 + .006 * i, -.4 + .8 * i / 23)
for b in range(12, 20): song.add('drums', kick(.3, 42), b * .5 + (0 if b % 2 == 0 else 0), .16 if b % 2 == 0 else 0)
song.add('drop', plip(81, .5), T['send'], .5); song.add('drop', plip(69, .6), T['send'] + .06, .35)
d = T['hush'] - T['send']; n = int(d * SR); u = np.linspace(0, 1, n); song.add('fx', whoosh(d, True, 200, 9000), T['send'], .22)
r = saws([45, 57, 64, 69], d, 250 * 26 ** u, .2 ) * (u ** 1.5)[:, None]; song.add('pad', fade(r, .05, .004), T['send'], .55)
q = T['send'] + .5
while q < T['hush'] - .01:
    k = (q - T['send']) / d; song.add('drums', filt(noise(.09), [700 + 1500 * k, 7000], 'band') * np.exp(-times(.09) * 45), q, .05 + .22 * k); song.add('pluck', pluck(SCALE[min(int(k * 13), 13)], .2), q, .05 + .12 * k, np.sin(q * 40) * .6); q += .125 if k < .6 else .0625
# 11.5-12: nothing at all. The room is held by the gate further down.

# 12-24: the swarm
song.hit(T['burst'])
for i in range(26): song.add('drop', plip(SCALE[la.rng.integers(4, 14)] + 12 * (la.rng.random() < .3), .35, .5, 14), T['burst'] + .05 + 1.5 * la.rng.random() ** 1.6, .13 * (1 - i / 40), la.rng.uniform(-.9, .9))
def groove(b0, b1, style):
    for bar in range(b0, b1):
        o = bar * 2.
        K = {'half': [0, .75, 1.25], 'full': [0, .5, 1, 1.5], 'lite': [0, .75]}[style]
        for k in K: song.kicks.append(o + k); song.add('drums', kick(), o + k, .72 if k in (0, 1) else .52)
        for c in ([1.] if style != 'full' else [.5, 1.5]): song.add('drums', clap(), o + c, .34)
        for s in range(16):
            if style == 'lite' and s % 2: continue
            sw = .012 if s % 2 else 0; song.add('drums', hat() if s % 4 != 2 else hat(is_open=style == 'full'), o + s * .125 + sw, (.10 if s % 4 == 2 else .055) * (1.1 if style == 'full' else .85), .25 * (-1) ** s); song.add('drums', shaker(), o + s * .125 + sw, .05 if s % 2 else .03, -.4)
        ch = CH[BARS[bar]]; root = ch[0] if ch[0] < 48 else ch[0] - 12
        for s, l in ([(0, .7), (.75, .45), (1.25, .7)] if style != 'full' else [(.25, .2), (.5 + .25, .2), (1.25, .2), (1.75, .2), (0, .2), (1, .2)]):
            t = times(l); sq = saws([root, root + 12], l, 180 + 900 * np.exp(-t * 9), .04, 3).mean(1); song.add('bass', fade(np.sin(TAU * hz(root) * t) * .8 + sq * 1.5, .004, .03), o + s, .42)
def pad(b0, b1, g=.4, f0=700, f1=2600):
    for bar in range(b0, b1):
        n = int(2.12 * SR); fc = np.linspace(f0, f1, b1 - b0 + 1); x = saws(CH[BARS[bar]][1:], 2.12, np.linspace(fc[bar - b0], fc[bar - b0 + 1], n)); song.add('pad', fade(x, .03, .12), bar * 2., g)
groove(6, 12, 'half'); pad(6, 8, .46, 1500, 1100); pad(8, 12, .38, 900, 2400)
for i, a in enumerate(S['AGENTS']): song.add('drop', plip(tone(7, 2 + i), .6), T['names'] + i * .25, .30, (-1, -.7, .7, .7, -.7)[i] * .6 if i else 0)
pan = [0, -.6, .5, .55, -.65]
for m in S['TASKS']: song.add('pluck', pluck(tone(int(m['land'] // 2), m['to'] + 2), .9), m['land'], .34, pan[m['to']]); song.add('drop', plip(tone(int(m['land'] // 2), m['to'] + 2), .5), m['land'], .30, pan[m['to']]); song.add('fx', whoosh(.35, True, 500, 3500), m['land'] - .4, .025, pan[m['to']] * 0)
note = {a['id']: i for i, a in enumerate(S['AGENTS'])}
for i, m in enumerate(S['TALK']):  # each landing plays its receiver
    h = m['heard']
    if T['pause'] <= h < T['resume'] and h > T['pause'] + .01: continue
    k = tone(int(h // 2), [0, 3, 5, 7, 9][m['to']]); song.add('pluck', pluck(k, .8, 1.2), h, .27, pan[m['to']]); song.add('drop', plip(k + 12, .4, .5, 13), h, .17, pan[m['to']])
# 24-28: the owner's hand on it
groove(12, 13, 'lite'); pad(12, 13, .34, 1500, 900); song.add('drop', plip(62, .7), T['budget'], .35)
for k in range(8): song.add('fx', fade(np.sin(TAU * 2400 * times(.02)) * np.exp(-times(.02) * 220)), 24.25 + k * .25, .05, .3)  # the meter ticking
song.kicks.append(26.); song.add('drums', kick(), 26., .7); x = saws(CH['A'][1:], .8, 1200); song.add('pad', x, 26., .4)
# 28-32: into the phone
groove(14, 16, 'half'); pad(14, 16, .40, 1300, 3000)
for i, a in enumerate(S['ABSORB']):
    k = [69, 71, 74, 78, 81][i]; song.add('drop', plip(k, .8, .6, 6), a['t'], .5, [-.3, .1, -.2, .2, 0][i]); song.add('drums', kick(.3, 60 + 8 * i), a['t'], .30)
song.hit(T['open'], .55)
for i, m in enumerate([74, 78, 81, 86, 90]): song.add('pluck', bell(m, 2.2), T['open'] + i * .0625, .13, -.6 + i * .3)
song.add('drop', plip(86, .5), T['open'] + 1.8, .22)  # the timer's next step
song.add('fx', whoosh(.95, True, 250, 9000), T['icons'] - .95, .20)
# 32-36: one a beat
song.hit(T['icons'], .8); groove(16, 18, 'full'); pad(16, 18, .30, 2200, 3600); mel = [78, 81, 83, 86, 85, 81, 83, 88]
for i, c in enumerate(S['ICONS']):
    ch = CH[BARS[int(c['t'] // 2)]]; n = int(.42 * SR); st = saws(ch[2:], .42, 700 + 5200 * np.exp(-np.arange(n) / SR * 9)); song.add('pluck', fade(st * np.exp(-np.arange(n) / SR * 5)[:, None], .002, .03), c['t'], .62)
    song.add('drop', plip(mel[i], .5, .6, 8), c['t'], .34, .4 * (-1) ** i); song.add('pluck', bell(mel[i], .9), c['t'], .16, -.3 * (-1) ** i); song.add('pluck', pluck(mel[i] - 12, .3), c['t'] + .25, .14, .5 * (-1) ** i)
# 36-39: three facts
for i, c in enumerate(S['OWN']):
    ch = CH[['D', 'F#m', 'G'][i]]; song.hit(c['t'], .55); song.kicks.append(c['t']); x = saws(ch[1:], 1.02, 600 + 3000 * np.exp(-times(1.02) * 2.4)); song.add('pad', fade(x, .004, .06), c['t'], .55)
    for j in range(3): song.add('pluck', pluck(ch[3 + j] + 12, .6), c['t'] + .25 * (j + 1), .18, -.4 + .4 * j)
    for s in range(8): song.add('drums', hat(), c['t'] + s * .125, .06, .25 * (-1) ** s)
    root = ch[0] - (12 if ch[0] > 47 else 0); t = times(.9); song.add('bass', fade(np.sin(TAU * hz(root) * t) * np.exp(-t * 1.4), .004, .05), c['t'], .5)
d = .5; song.add('fx', whoosh(d, True, 400, 10000), T['inhale'], .30); r = saws(CH['A'][1:], d, 400 * 18 ** np.linspace(0, 1, int(d * SR)), .2) * (np.linspace(0, 1, int(d * SR)) ** 1.6)[:, None]; song.add('pad', fade(r, .02, .004), T['inhale'], .6)
# 40: the name
song.hit(T['logo'], 1.1); n = int(6.8 * SR); u = np.arange(n) / SR; x = saws([50, 57, 62, 66, 69, 74, 76], 6.8, 500 + 4200 * np.exp(-u * .75), .13); song.add('pad', fade(x * np.exp(-u * .24)[:, None], .003, 1.2), T['logo'], .80)
t = times(5); song.add('bass', fade(np.sin(TAU * hz(38) * t) * np.exp(-t * .5), .004, .8), T['logo'], .5)
for i, m in enumerate([74, 78, 81, 86, 90, 93]): song.add('pluck', bell(m, 3.), T['logo'] + i * .083, .16, -.7 + i * .28)
for i in range(5): song.add('drop', plip([74, 76, 78, 81, 86][i], .8, .6, 6), 41.95 + i * .13, .36, [-.6, .5, -.3, .4, 0][i])
for i, m in enumerate([81, 86]): song.add('pluck', bell(m, 3), T['soon'] + i * .125, .12, .3 * (-1) ** i)
song.add('drop', plip(74, 1.4, .62, 3.6), T['last'], .42)

mix = song.mixdown()

# the pause: the tape runs down, the room hums, then it spins back up
song.tape_stop(mix, T['pause'] + .03, T['resume'])
i, j = int(T['pause'] * SR) + int(.03 * SR), int(T['resume'] * SR)
n = j - i
u = np.linspace(0, 1, n)
air = saws([57, 64, 69, 76], n / SR, 350 + 900 * np.sin(np.pi * u) ** 2, .16) * (np.sin(np.pi * u) ** 1.2)[:, None] * .17
mix[i:j] += reverb(air, space(1.2, 3, 200, 5000)) * .8 + air * .4
click = filt(noise(.03), [1500, 6000], 'band') * np.exp(-times(.03) * 200)
for at in (T['pause'], T['resume']):
    k = int(at * SR)
    mix[k:k + len(click)] += click[:, None] * .35
up = whoosh(.5, True, 200, 9000) * .32
mix[j:j + len(up)] += up
for s in range(8):
    h = filt(noise(.07), [900 + 300 * s, 8000], 'band') * np.exp(-times(.07) * 50)
    k = int((T['resume'] + s * .0625) * SR)
    mix[k:k + len(h)] += h[:, None] * (.10 + .035 * s)

# true silence before the two big landings
song.silence(mix, T['hush'], T['burst'])
song.silence(mix, T['inhale'] + .5, T['logo'])

levels(song.master(mix), {'one goal': (2, 6), 'typing': (6, 10), 'silence': (11.65, 12), 'burst': (12, 16), 'talk': (20, 24), 'pause': (26.5, 27.4), 'icons': (32, 36), 'silence 2': (39.62, 40), 'logo': (40, 43), 'end': (43, 47)})

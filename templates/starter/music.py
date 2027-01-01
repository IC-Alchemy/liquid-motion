"""The sound. Every hit reads its time from score.mjs, like the picture does."""
import numpy as np

from liquid_audio import *

song = Song(__file__)
T = song.T
CHORDS = {'D': [50, 57, 62, 66, 69], 'Bm': [47, 54, 62, 66, 71], 'G': [43, 55, 59, 62, 67], 'A': [45, 57, 61, 64, 69]}

# a hum that opens up, the drop, and bells under the title
song.add('pad', fade(saws([38, 50, 57], 5.5, np.linspace(200, 1100, int(5.5 * SR)), .07), 1.5, .2), 0, .35)
song.add('drop', plip(74, 1.2, .62, 4.2), T['land'], .85)
song.add('fx', boom(1.8), T['land'], .3)
for i, note in enumerate([69, 74, 78, 81]):
    song.add('pluck', bell(note, 2.6), T['title'] + i * .125, .12, (-.5, .4, -.2, .6)[i])
song.add('fx', whoosh(1.4), T['burst'] - 1.5, .2)

# the burst
song.hit(T['burst'])
song.add('pad', fade(saws(CHORDS['Bm'], 1.1, 1500), .01, .1), T['burst'], .4)
for i in range(12):
    song.add('drop', plip(74 + [0, 2, 4, 7, 9][i % 5], .35, .5, 14), T['burst'] + .06 * i, .12, (-1) ** i * .6)

# one icon a beat
for i, item in enumerate(song.score['SHOW']):
    chord = CHORDS[['D', 'Bm', 'G', 'A'][i % 4]]
    song.kick(item['t'])
    song.add('drums', clap(), item['t'] + .375, .3)
    song.add('pad', fade(saws(chord, .8, 700 + 4200 * np.exp(-times(.8) * 6)), .003, .08), item['t'], .55)
    song.add('bass', fade(np.sin(TAU * hz(chord[0] - 12 if chord[0] > 47 else chord[0]) * times(.7)), .004, .1), item['t'], .45)
    song.add('pluck', bell(chord[-1] + 12, .9), item['t'], .2)
    song.add('drop', plip(chord[-2] + 12, .5), item['t'], .35)
    for s in range(6):
        song.add('drums', hat(), item['t'] + s * .125, .07, .25 * (-1) ** s)

# the name
song.hit(T['name'])
song.add('pad', fade(saws([50, 57, 62, 66, 69, 74], 2, 500 + 4000 * np.exp(-times(2) * .8)), .003, .8), T['name'], .8)
for i, note in enumerate([74, 78, 81, 86]):
    song.add('pluck', bell(note, 2), T['name'] + i * .083, .18, -.5 + i * .33)

mix = song.mixdown()
song.silence(mix, T['burst'] - .2, T['burst'], .05)
levels(song.master(mix, fade_out=.5), {'drop': (2, 5), 'silence': (5.87, 6), 'burst': (6, 7), 'icons': (7, 10), 'name': (10, 12)})

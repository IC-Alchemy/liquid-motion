import test from 'node:test'
import assert from 'node:assert/strict'
import { SR, TAU, BUSES, seed, rand, noise, hz, filt, sweep, plip, pluck, bell, saws, kick, clap, hat, shaker, boom, splash, whoosh, space, reverb, loudness, limit, Song, wav } from '../src/sound/synth.mjs'

// Reference numbers below come from audio/liquid_audio.py.

const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got} is not ${want}`)
const peak = x => (Array.isArray(x) ? x : [x]).reduce((m, c) => c.reduce((p, v) => Math.max(p, Math.abs(v)), m), 0)
const seconds = (n, f) => Float64Array.from({ length: Math.floor(n * SR) }, (_, i) => f(i / SR))

test('filters answer an impulse as scipy butter does', () => {
  const want = [
    [1, 'low', 1000, [0.0615117685, 0.115456142, 0.101252319, 0.0525224124, 0.00256488106]],
    [1, 'high', 3500, [0.81091998, -0.306657532, -0.190691907, -0.0177306802, -3.18664595e-7]],
    [1, 'band', [900, 7500], [0.315540261, 0.405549759, 0.0892857229, -0.0748316888, -0.00200844456]],
    [2, 'low', 1000, [0.00391612666, 0.0149413589, 0.0277854662, 0.058341529, 0.00407687314]],
    [2, 'high', 3500, [0.722483141, -0.457759671, -0.281241055, 0.0452626016, 3.33575519e-5]],
    [2, 'band', [900, 7500], [0.113986681, 0.304440988, 0.27329202, -0.115531787, 0.0145850016]],
  ]
  const impulse = new Float64Array(64)
  impulse[0] = 1
  for (const [order, kind, freq, values] of want) {
    const h = filt(impulse, freq, kind, order)
    ;[0, 1, 2, 7, 30].forEach((i, k) => near(h[i], values[k], 1e-8, `${kind} ${order} at ${i}`))
  }
  assert.equal(impulse[0], 1, 'the input is left alone')
})

test('pluck, bell and boom match the Python sample for sample', () => {
  for (const [sound, length, values] of [
    [pluck(69), 33600, [-1.216449, 1.012189, -0.2692544, 0]],
    [bell(72), 96000, [0.7850587, -0.540516, 0.3005175, 0.1227959]],
    [boom(1), 48000, [0.922569, -0.8369386, -0.8027557, 0.03131134]],
  ]) {
    assert.equal(sound.length, length)
    ;[100, 1000, 10000, 30000].forEach((i, k) => near(sound[i], values[k], 1e-6, `sample ${i}`))
  }
  assert.equal(hz(69), 440)
})

test('loudness and limit match the Python', () => {
  near(loudness([seconds(3, t => 0.3 * Math.sin(TAU * 440 * t)), seconds(3, t => 0.2 * Math.sin(TAU * 3000 * t))]), -10.999370550986, 1e-6, 'LUFS')
  assert.equal(loudness([new Float32Array(SR), new Float32Array(SR)]), -Infinity)
  const [l, r] = limit([seconds(0.5, t => 1.5 * Math.sin(TAU * 220 * t) * (t % 0.1 < 0.03)), seconds(0.5, t => 0.7 * Math.sin(TAU * 333 * t))], 0.8, 0.00012)
  const want = [[100, 0.215418533, -0.364405592], [4700, 0, -0.23416482], [5000, -0.400007278, -0.344921301], [12000, 0, 0.411541817], [23000, 0, -0.174562282]]
  for (const [i, a, b] of want) { near(l[i], a, 1e-8, `left ${i}`); near(r[i], b, 1e-8, `right ${i}`) }
  assert.ok(peak([l, r]) <= 0.8 + 1e-9)
})

test('reverb is a convolution cut to the length of the input', () => {
  seed(3)
  const x = [noise(0.2), noise(0.2)], h = [noise(0.011), noise(0.011)]
  x[0].fill(0, 2000, 6000)
  const y = reverb(x, h)
  for (const c of [0, 1]) {
    assert.equal(y[c].length, x[c].length)
    for (let i = 0; i < x[c].length; i += 487) {
      let want = 0
      for (let k = 0; k <= Math.min(i, h[c].length - 1); k++) want += x[c][i - k] * h[c][k]
      near(y[c][i], want, 1e-3, `channel ${c} sample ${i}`)
    }
  }
})

test('a sweep that stays still is a steady low-pass, and an opening one lets more through', () => {
  const x = seconds(0.2, t => Math.sin(TAU * 4000 * t))
  assert.deepEqual(sweep(x, 500, 0.8), sweep(x, new Float64Array(x.length).fill(500), 0.8))
  const opening = sweep(x, seconds(0.2, t => 100 + 60000 * t), 0.8)
  assert.ok(peak(opening.subarray(8000)) > 5 * peak(opening.subarray(0, 1000)))
})

test('every instrument gives finite sound of the right shape, and the same seed gives it again', () => {
  const all = () => {
    seed(11)
    return [noise(0.1), plip(74), pluck(50), bell(80), saws([57, 60], 0.5, 2000), kick(), clap(), hat(), hat(0.05, true), shaker(), boom(), splash(), whoosh(0.5), whoosh(0.5, false), space(0.7, 9, 200, 8000)]
  }
  const first = all()
  for (const s of first) for (const c of Array.isArray(s) ? s : [s]) {
    assert.ok(c instanceof Float32Array && c.length > 0 && c.every(Number.isFinite))
  }
  assert.deepEqual(all(), first)
  assert.equal(hat(0.05, true).length, 0.32 * SR)
  seed(1)
  const values = Array.from({ length: 1000 }, rand)
  assert.ok(values.every(v => v >= 0 && v < 1))
  near(values.reduce((a, b) => a + b) / 1000, 0.5, 0.05, 'mean of rand')
  const n = noise(1)
  near(Math.sqrt(n.reduce((a, v) => a + v * v, 0) / n.length), 1, 0.02, 'noise deviation')
})

test('sounds off either edge of the song are cut', () => {
  const song = new Song({ seconds: 1 })
  assert.deepEqual(Object.keys(song.tracks), [...BUSES])
  const size = song.tracks.fx[0].length
  assert.equal(size, 7 * SR)
  const ones = new Float32Array(1000).fill(1)
  song.add('fx', ones, -400 / SR)
  song.add('fx', [ones, ones], (size - 300) / SR, 0.5, -1)
  song.add('fx', ones, -2)
  song.add('fx', ones, 100)
  const [l, r] = song.tracks.fx
  near(l[0], Math.SQRT1_2 * 1.414, 1e-6, 'centre pan')
  assert.equal(r[599], l[599])
  assert.equal(l[600], 0)
  assert.equal(l[size - 300], 0.5)
  assert.equal(r[size - 1], 0.5)
  assert.equal(l.length, size)
  song.add('bass', ones, 0, 1, -1)
  assert.equal(song.tracks.bass[1][0], 0)
})

test('silence() and tapeStop() leave exact zeros', () => {
  const song = new Song({ seconds: 2 })
  const mix = [0, 1].map(() => new Float32Array(3 * SR).fill(0.5))
  song.silence(mix, 0.5, 1)
  song.tapeStop(mix, 1.5, 2, 0.2)
  for (const c of mix) {
    assert.equal(c[0.5 * SR - 1], 0.5)
    assert.ok(c.subarray(Math.floor(0.59 * SR), SR).every(v => v === 0))
    assert.equal(c[SR], 0.5)
    assert.ok(c.subarray(Math.floor(1.7 * SR), 2 * SR).every(v => v === 0))
    assert.equal(c[2 * SR], 0.5)
  }
})

function tune() {
  const song = new Song({ seconds: 5.5 })
  for (let b = 0; b < 10; b++) { song.kick(b * 0.5); song.add('drums', hat(), b * 0.5 + 0.25, 0.3, 0.3) }
  song.add('pad', saws([57, 60, 64], 5, 1800), 0, 0.6)
  song.add('pluck', pluck(72), 1, 0.5, -0.4)
  song.add('drop', plip(74), 2)
  song.hit(3)
  return wav(song.master(song.mixdown({ pad: 0.6 })))
}

test('master hits the loudness target under 0 dBFS, the same bytes every time', () => {
  const song = new Song({ seconds: 5.5 })
  for (let b = 0; b < 10; b++) song.kick(b * 0.5)
  song.add('pad', saws([57, 60, 64], 5.5, 1800), 0)
  const mix = song.mixdown()
  for (const lufs of [-14, -20]) {
    const out = song.master(mix, { lufs })
    assert.deepEqual(out.map(c => [c.constructor, c.length]), [[Float32Array, 5.5 * SR], [Float32Array, 5.5 * SR]])
    near(loudness(out), lufs, 0.7, 'LUFS')
    assert.ok(peak(out) < 1)
    assert.equal(Math.abs(out[0].at(-1)), 0, 'faded out')
  }
  assert.ok(Buffer.from(tune()).equals(Buffer.from(tune())))
})

test('a silent or tiny song masters without NaN', () => {
  const song = new Song({ seconds: 1.5 })
  const out = song.master(song.mixdown())
  assert.equal(out[0].length, 1.5 * SR)
  assert.equal(peak(out), 0)
  const short = new Song({ seconds: 0.2 })
  short.add('fx', pluck(60), 0)
  const clip = short.master(short.mixdown())
  assert.ok(clip[0].length === 0.2 * SR && clip[0].every(Number.isFinite) && peak(clip) <= 1)
})

test('wav writes a 16-bit stereo header and clips', () => {
  const bytes = wav([new Float32Array([0, 1, 2]), new Float32Array([-1, -2, 0.5])])
  const view = new DataView(bytes.buffer)
  const text = (a, b) => String.fromCharCode(...bytes.subarray(a, b))
  assert.equal(bytes.length, 44 + 12)
  assert.deepEqual([text(0, 4), text(8, 16), text(36, 40)], ['RIFF', 'WAVEfmt ', 'data'])
  assert.deepEqual([view.getUint32(4, true), view.getUint32(16, true), view.getUint16(20, true), view.getUint16(22, true)], [48, 16, 1, 2])
  assert.deepEqual([view.getUint32(24, true), view.getUint32(28, true), view.getUint16(32, true), view.getUint16(34, true), view.getUint32(40, true)], [48000, 192000, 4, 16, 12])
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(i => view.getInt16(44 + i * 2, true)), [0, -32767, 32767, -32767, 32767, 16383])
})

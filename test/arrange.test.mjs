// The soundtrack a film gets: in time with the picture, as loud as it should be, and silent before each landing.
import test from 'node:test'
import assert from 'node:assert/strict'
import { normalize, timeline, SHOT_ORDER, TEMPLATES, MOODS } from '../src/kit/index.mjs'
import { arrange, CUES } from '../src/sound/arrange.mjs'
import { loudness } from '../src/sound/synth.mjs'

const level = (x, a, b) => { let n = 0; for (let i = Math.floor(a * 48000); i < b * 48000; i++) n += x[i] ** 2; return 10 * Math.log10(n / ((b - a) * 48000) + 1e-12) }

test('every cue a shot can ask for has a sound', () => {
  for (const type of SHOT_ORDER) for (const shots of [[{ type }], [{ type }, { type: 'logo' }]]) for (const cue of timeline(normalize({ shots })).cues) assert.ok(CUES.includes(cue.do), `${type}: ${cue.do}`)
})

for (const mood of MOODS) test(`${mood}: as long as the film, at broadcast loudness, with real silence and a landing after it`, () => {
  const t = timeline(normalize({ ...TEMPLATES[2].film, mood })), { left, right, rate } = arrange(t)
  assert.equal(rate, 48000)
  assert.ok(Math.abs(left.length / rate - t.duration) < 0.01 && left.length === right.length)
  assert.ok(left.every(Number.isFinite))
  const lufs = loudness([left, right])
  assert.ok(Math.abs(lufs + 14) < 1, `${lufs.toFixed(1)} LUFS`)
  for (const { at, length } of t.cues.filter(c => c.do === 'silence')) {
    const quiet = level(left, at + length * 0.5, at + length - 0.01), loud = level(left, at + length, at + length + 0.3)
    assert.ok(quiet < -60 && loud > -25, `silence ${quiet.toFixed(0)} dB, landing ${loud.toFixed(0)} dB`)
  }
})

test('the same film sounds the same every time, and a one-shot film works', () => {
  const t = timeline(normalize({ shots: [{ type: 'freeze', beats: 8 }] })), a = arrange(t), b = arrange(t)
  assert.deepEqual(a.left.slice(48000, 52000), b.left.slice(48000, 52000))
  for (const type of SHOT_ORDER) { const r = arrange(timeline(normalize({ bpm: 160, shots: [{ type, beats: 1 }] }))); assert.ok(r.left.every(Number.isFinite), type) }
})

test('every shot can be heard on its own', () => {
  for (const type of SHOT_ORDER) { const t = timeline(normalize({ shots: [{ type }] })), r = arrange(t); assert.ok(level(r.left, 0, t.duration) > -30, type) }
})

// Writes the music for a film. Every note comes from a cue in the film's timeline, so picture and sound cannot drift.
import { Song, SR, TAU, seed, rand, noise, hz, filt, fade, plip, pluck, bell, saws, kick, clap, hat, shaker, boom, whoosh, space, reverb } from './synth.mjs'

// Chords in semitones from the key: the bass first, then five notes spread out above it.
const MAJOR = { I: [0, 7, 12, 16, 19, 26], ii: [-10, 5, 9, 12, 16, 21], iii: [-8, 7, 11, 14, 16, 23], IV: [-7, 5, 9, 12, 16, 19], V: [-5, 7, 11, 14, 19, 21], vi: [-3, 4, 12, 16, 19, 23] }
const MINOR = { i: [0, 7, 12, 15, 19, 26], III: [3, 10, 15, 19, 22, 29], iv: [-7, 8, 12, 15, 20, 24], v: [-5, 10, 14, 17, 19, 26], VI: [-4, 8, 12, 15, 19, 22], VII: [-2, 10, 14, 17, 22, 24] }

// Drums on a grid of sixteen steps to four beats: k kick, c clap. Each groove is thinned or filled by its style.
const MOODS = {
  bright: { key: 50, chords: MAJOR, order: ['vi', 'IV', 'I', 'V', 'vi', 'IV', 'ii', 'V'], home: 'I', scale: [0, 2, 4, 7, 9], k: { half: [0, 6, 10], full: [0, 4, 8, 12], lite: [0, 6], pulse: [0, 8] }, c: { half: [8], full: [4, 12] }, hats: 1, shaker: 1, bass: { half: [[0, 1.4], [6, 0.9], [10, 1.4]], full: [[0, 0.4], [2, 0.4], [6, 0.4], [8, 0.4], [10, 0.4], [14, 0.4]] }, open: 1, levels: {} },
  drive: { key: 45, chords: MINOR, order: ['i', 'VI', 'III', 'VII', 'i', 'VI', 'iv', 'v'], home: 'i', scale: [0, 3, 5, 7, 10], k: { half: [0, 4, 8, 12], full: [0, 4, 8, 12], lite: [0, 8], pulse: [0, 4, 8, 12] }, c: { half: [4, 12], full: [4, 12] }, hats: 1.25, shaker: 0.6, bass: { half: [[2, 0.4], [6, 0.4], [10, 0.4], [14, 0.4], [15, 0.2]], full: [[0, 0.3], [2, 0.3], [3, 0.3], [6, 0.3], [8, 0.3], [10, 0.3], [11, 0.3], [14, 0.3]] }, open: 1.15, levels: { bass: 1.15 } },
  deep: { key: 43, chords: MINOR, order: ['i', 'VI', 'iv', 'VII'], home: 'i', scale: [0, 2, 3, 7, 10], k: { half: [0, 10], full: [0, 6, 10], lite: [0], pulse: [0] }, c: { half: [8], full: [8] }, hats: 0.55, shaker: 0.5, bass: { half: [[0, 2.2], [10, 1.3]], full: [[0, 1.3], [6, 0.8], [10, 1.3]] }, open: 0.6, levels: { pad: 1.1 } },
  dream: { key: 48, chords: MAJOR, order: ['I', 'vi', 'IV', 'V', 'iii', 'vi', 'ii', 'IV'], home: 'I', scale: [0, 2, 4, 7, 9], k: { half: [0, 10], full: [0, 8], lite: [0], pulse: [] }, c: { half: [], full: [8] }, hats: 0.35, shaker: 0.9, bass: { half: [[0, 3], [10, 1.4]], full: [[0, 1.6], [8, 1.6]] }, open: 0.7, levels: { pad: 1.15, drums: 0.75 } },
}
const WALK = [0, 2, 4, 2, 5, 4, 7, 5, 4, 5, 7, 8, 7, 5, 7, 9, 8, 7, 9, 10, 9, 11, 12]
const ramp = (seconds, fn) => { const n = Math.max(Math.floor(seconds * SR), 1); return Float64Array.from({ length: n }, (_, i) => fn(i / n, i / SR)) }
const shaped = (stereo, fn) => stereo.map(side => side.map((v, i) => v * fn(i / SR, i / side.length)))
const sine = (freq, seconds, decay = 0) => ramp(seconds, (_, t) => Math.sin(TAU * freq * t) * Math.exp(-t * decay))
const burst = (seconds, low, high, decay) => filt(noise(seconds), [low, high], 'band').map((v, i) => v * Math.exp((-i / SR) * decay))

/** The whole soundtrack as { left, right, rate }. `timeline` is what timeline() in the kit returns. */
export function arrange({ duration, beat, shots, cues, mood }) {
  seed(7)
  const M = MOODS[mood] || MOODS.bright, song = new Song({ seconds: duration }), add = (...a) => song.add(...a), K = M.key, S = beat / 4 // S is one step
  const scale = n => K + 12 + M.scale[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5), up = n => (n > 96 ? n - 12 : n)

  // a new chord every four beats, counted from the start of each shot and carried on from one shot to the next
  const harmony = []
  let turn = 0
  for (const s of shots) {
    const closing = s.type === 'logo'
    for (let b = 0; b < s.beats; b += 4) {
      const name = closing ? M.home : M.order[turn++ % M.order.length]
      harmony.push({ at: s.start + b * beat, end: s.start + Math.min(b + 4, s.beats) * beat, notes: M.chords[name].map(n => K + n) })
    }
    if (closing) turn = 0
  }
  const chordAt = t => { let c = harmony[0]; for (const h of harmony) if (h.at <= t + 1e-3) c = h; return c.notes }
  /** The k-th note of the chord that is playing, from the key's second octave up. */
  const tone = (t, k) => { const set = new Set(chordAt(t).map(n => n % 12)), all = []; for (let n = K + 12; n < 100; n++) if (set.has(n % 12)) all.push(n); const n = all.length; return all[((k % n) + n) % n] }
  const bassOf = notes => (notes[0] > 47 ? notes[0] - 12 : notes[0] < 34 ? notes[0] + 12 : notes[0])

  const play = {
    hum: (t, c) => add('fx', fade(ramp(c.length * beat + 0.05, (k, s) => Math.sin(TAU * (60 * s + 12 * k ** 3 * s)) * k * k), 0.2, 0.3), t, 0.1),
    land(t, { gain = 1, step = 0 }) { const n = tone(t, step % 4); add('drop', plip(n + 12, 1.2, 0.62, 4.2), t, 0.85 * gain); add('drop', plip(n, 1.4, 0.5, 3.4), t, 0.5 * gain); add('fx', boom(1.8), t, 0.32 * gain) },
    drone(t, c) { const d = c.length * beat, x = saws([K - 12, K, K + 7], d, ramp(d, k => 160 + 740 * k), 0.07); add('pad', fade(shaped(x, s => Math.min(s / 1.6, 1)), 0.01, 0.15), t, 0.3) },
    swish(t, c) { const d = Math.max(c.length * beat, 0.3); add('fx', shaped(whoosh(d, true, 250, 2600), (_, k) => Math.sin(Math.PI * k)), t, 0.05) },
    puff(t) { add('fx', whoosh(0.5, false, 300, 4000), t, 0.06) },
    plip: (t, c) => add('drop', c.soft ? plip(tone(t, c.step + 2), 1.2, 0.6, 4) : plip(tone(t, c.step + 2), 0.6), t, c.gain, c.pan || 0),
    pluck: (t, c) => add('pluck', pluck(tone(t, c.step), 0.8, 1.2), t, c.gain, c.pan || 0),
    bell: (t, c) => add('pluck', bell(tone(t, c.step + 2), 2.6), t, c.gain, c.pan || 0),
    tick: t => add('fx', fade(sine(2400, 0.02, 220)), t, 0.05, 0.3),
    key(t, c) { add('fx', fade(burst(0.03, 1800, 6500, 190)), t, c.space ? 0.1 : 0.16, -0.35 + 0.7 * c.k); if (!c.space) add('pluck', pluck(scale(WALK[c.i % WALK.length] + (c.i >= WALK.length ? 3 : 0)), 0.5, 0.5 + c.k * 0.5), t, 0.1 + 0.12 * c.k, -0.4 + 0.8 * c.k) },
    gather(t, c) { add('fx', whoosh(c.length, true, 300, 5200), t, 0.1); add('pluck', fade(bell(tone(t, 4), Math.max(c.length, 0.3)).slice().reverse(), 0.01, 0.02), t, 0.07) },
    rise(t, c) {
      const d = Math.max(c.length, 0.15)
      add('fx', whoosh(d, true, 200, 9000), t, 0.24)
      add('pad', fade(shaped(saws(chordAt(t).slice(1, 5), d, ramp(d, k => 250 * 26 ** k), 0.2), (_, k) => k ** 1.5), Math.min(0.05, d / 4), 0.004), t, 0.55)
      for (let q = 0; q < d - 0.01; q += q / d < 0.6 ? S : S / 2) { const k = q / d; add('drums', burst(0.09, 700 + 1500 * k, 7000, 45), t + q, 0.05 + 0.22 * k); add('pluck', pluck(scale(Math.floor(k * 13)), 0.2), t + q, 0.05 + 0.12 * k, Math.sin(q * 40) * 0.6) }
    },
    hit: (t, c) => song.hit(t, c.gain),
    scatter(t, c) { for (let i = 0; i < c.count; i++) add('drop', plip(up(scale(4 + Math.floor(rand() * 10)) + (rand() < 0.3 ? 12 : 0)), 0.35, 0.5, 14), t + 0.05 + 1.5 * rand() ** 1.6, 0.13 * (1 - i / (c.count * 1.6)), rand() * 1.8 - 0.9) },
    splat(t, c) { add('drop', plip(tone(t, c.step + 2), 0.8, 0.6, 6), t, 0.5, c.pan); add('drums', kick(0.3, 60 + 4 * c.step), t, 0.3) },
    sparkle(t) { for (let i = 0; i < 5; i++) add('pluck', bell(up(tone(t, 4 + i)), 2.2), t + (i * S) / 2, 0.13, -0.6 + i * 0.3) },
    stab(t, c) { const notes = chordAt(t), n = up(tone(t, 4 + [0, 1, 2, 4, 3, 1, 2, 5][c.step % 8])), side = -Math.sign(c.pan || 1) * 0.3; add('pluck', fade(shaped(saws(notes.slice(2), 0.42, ramp(0.42, (_, s) => 700 + 5200 * Math.exp(-s * 9))), s => Math.exp(-s * 5)), 0.002, 0.03), t, 0.62); add('drop', plip(n, 0.5, 0.6, 8), t, 0.34, c.pan); add('pluck', bell(n, 0.9), t, 0.16, side); add('pluck', pluck(n - 12, 0.3), t + beat / 2, 0.14, -side) },
    chord(t, c) { const d = c.length * beat + 0.02, notes = chordAt(t); song.kick(t, 0.5); add('pad', fade(saws(notes.slice(1), d, ramp(d, (_, s) => 600 + 3000 * Math.exp(-s * 2.4))), 0.004, 0.06), t, 0.55); for (let j = 0; j < 3; j++) add('pluck', pluck(up(tone(t, 3 + j + c.step)), 0.6), t + (beat / 2) * (j + 1), 0.18, -0.4 + 0.4 * j); add('bass', fade(sine(hz(bassOf(notes)), d, 1.4), 0.004, 0.05), t, 0.5) },
    hats(t, c) { for (let s = 0; s < c.length * 4 - 0.5; s++) add('drums', hat(), t + s * S, 0.06 * M.hats, 0.25 * (-1) ** s) },
    groove(t, c) {
      const style = c.style, kicks = M.k[style], claps = M.c[style] || [], bass = M.bass[style] || (style === 'lite' ? [[0, 1.4]] : []), quiet = style === 'pulse'
      for (let s = 0; s < c.length * 4 - 0.5; s++) {
        const q = t + s * S, step = s % 16, late = s % 2 ? 0.012 : 0
        if (kicks.includes(step)) { if (quiet) add('drums', kick(0.3, 42), q, 0.16); else song.kick(q, [0, 8].includes(step) ? 0.72 : 0.52) }
        if (claps.includes(step)) add('drums', clap(), q, 0.34)
        if (quiet || (style === 'lite' && s % 2)) continue
        const open = s % 4 === 2
        add('drums', open ? hat(0.05, style === 'full') : hat(), q + late, (open ? 0.1 : 0.055) * M.hats * (style === 'full' ? 1.1 : 0.85), 0.25 * (-1) ** s)
        add('drums', shaker(), q + late, (s % 2 ? 0.05 : 0.03) * M.shaker, -0.4)
        for (const [at, long] of bass) if (at === step) {
          const root = bassOf(chordAt(q)), d = Math.min(long * beat, t + c.length * beat - q + 0.05), sub = hz(root)
          if (d < 0.04) continue
          const [l, r] = saws([root, root + 12], d, ramp(d, (_, x) => 180 + 900 * M.open * Math.exp(-x * 9)), 0.04, 3)
          add('bass', fade(ramp(d, (_, x) => Math.sin(TAU * sub * x) * 0.8).map((v, i) => v + ((l[i] + r[i]) / 2) * 1.5), 0.004, 0.03), q, 0.42)
        }
      }
    },
    pad(t, c) {
      const end = t + c.length * beat, from = c.bright ? 1500 : 800, to = c.bright ? 1900 : 2200
      for (const h of harmony) {
        const a = Math.max(h.at, t), b = Math.min(h.end, end), d = b - a + 0.12
        if (b - a < 0.05) continue
        const open = x => (from + ((to - from) * (x - t)) / (end - t)) * M.open
        add('pad', fade(saws(h.notes.slice(1), d, ramp(d, k => open(a + k * (b - a)))), 0.03, 0.12), a, 0.4 * c.gain)
      }
    },
    finale(t, c) {
      const d = Math.min(c.length * beat, duration - t) + 0.5, home = M.chords[M.home].map(n => K + n)
      add('pad', fade(shaped(saws([...home, home[2] + 12], d, ramp(d, (_, s) => (500 + 4200 * Math.exp(-s * 0.75)) * Math.max(M.open, 0.8)), 0.13), s => Math.exp(-s * 0.24)), 0.003, Math.min(1.2, d / 3)), t, 0.8)
      add('bass', fade(sine(hz(bassOf(home)), Math.min(5, d), 0.5), 0.004, Math.min(0.8, d / 3)), t, 0.5)
      for (let i = 0; i < 6; i++) add('pluck', bell(up(tone(t, 3 + i)), 3), t + (i * S) / 1.5, 0.16, -0.7 + i * 0.28)
    },
  }
  for (const cue of cues) play[cue.do]?.(cue.at, cue)

  const mix = song.mixdown(M.levels)
  // a pause runs the tape down, lets the room hum, and spins it back up
  for (const { at, length } of cues.filter(c => c.do === 'freeze')) {
    song.tapeStop(mix, at + 0.03, at + length)
    const from = Math.floor((at + 0.03) * SR), d = length - 0.03, air = shaped(saws([K + 7, K + 14, K + 19, K + 26], d, ramp(d, k => 350 + 900 * Math.sin(Math.PI * k) ** 2), 0.16), (_, k) => Math.sin(Math.PI * k) ** 1.2 * 0.17), wet = reverb(air, space(1.2, 3, 200, 5000)), lay = (sound, when, gain) => { const s = Math.floor(when * SR); mix.forEach((side, c) => { const x = Array.isArray(sound) ? sound[c] : sound; for (let i = 0; i < x.length && s + i < side.length; i++) side[s + i] += x[i] * gain }) }
    lay(air, from / SR, 0.4)
    lay(wet.map(x => x.subarray(0, air[0].length)), from / SR, 0.8)
    for (const when of [at, at + length]) lay(burst(0.03, 1500, 6000, 200), when, 0.35)
    lay(whoosh(0.5, true, 200, 9000), at + length, 0.32)
    for (let s = 0; s < 8; s++) lay(burst(0.07, 900 + 300 * s, 8000, 50), at + length + (s * S) / 2, 0.1 + 0.035 * s)
  }
  // nothing at all before a landing: the room is held shut as well
  for (const { at, length } of cues.filter(c => c.do === 'silence')) song.silence(mix, at, at + length, Math.min(0.09, length * 0.3))
  const [left, right] = song.master(mix, { fadeOut: Math.min(1.1, duration / 4) })
  return { left, right, rate: SR }
}
/** Everything a cue can ask for, for the tests. */
export const CUES = ['hum', 'land', 'drone', 'swish', 'puff', 'plip', 'pluck', 'bell', 'tick', 'key', 'gather', 'rise', 'hit', 'scatter', 'splat', 'sparkle', 'stab', 'chord', 'hats', 'groove', 'pad', 'finale', 'freeze', 'silence']

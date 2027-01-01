// Sound for liquid-motion films, synthesised in JavaScript. No samples. A port of audio/liquid_audio.py.
//
// Mono is a Float32Array or Float64Array, stereo is [left, right]. Everything runs at 48 kHz.
// Times are film seconds and notes are MIDI numbers. Works in Node and in a Web Worker.

export const SR = 48000
export const TAU = Math.PI * 2
export const BUSES = Object.freeze(['drums', 'bass', 'pad', 'pluck', 'fx', 'drop'])

// --- random numbers ---

/** A small seeded generator (sfc32), with a spare slot for the second normal number. */
function generator(n) {
  let s = n >>> 0
  const split = () => {
    s = (s + 0x9e3779b9) >>> 0
    let z = s
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad)
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97)
    return (z ^ (z >>> 15)) >>> 0
  }
  return { a: split(), b: split(), c: split(), d: split(), spare: null }
}

let rng = generator(7)

/** Start the random numbers again, so that a film sounds the same on every run. */
export function seed(n) { rng = generator(n) }

/** A random number from 0 up to 1. */
export function rand() {
  const r = rng
  const t = (((r.a + r.b) | 0) + r.d) | 0
  r.d = (r.d + 1) | 0
  r.a = r.b ^ (r.b >>> 9)
  r.b = (r.c + (r.c << 3)) | 0
  r.c = (r.c << 21) | (r.c >>> 11)
  r.c = (r.c + t) | 0
  return (t >>> 0) / 4294967296
}

/** White noise with a standard deviation of 1. */
export function noise(seconds) {
  const out = new Float32Array(samples(seconds))
  let i = 0
  if (rng.spare !== null && out.length) { out[i++] = rng.spare; rng.spare = null }
  while (i < out.length) {
    let u, v, s
    do { u = rand() * 2 - 1; v = rand() * 2 - 1; s = u * u + v * v } while (s >= 1 || s === 0)
    const k = Math.sqrt(-2 * Math.log(s) / s)
    out[i++] = u * k
    if (i < out.length) out[i++] = v * k
    else rng.spare = v * k
  }
  return out
}

// --- building blocks ---

export const hz = note => 440 * 2 ** ((note - 69) / 12)

const samples = seconds => Math.max(0, Math.floor(seconds * SR))
const isStereo = x => Array.isArray(x)
const perChannel = (x, f) => (isStereo(x) ? x.map(f) : f(x, 0))

/** n numbers from a to b, both ends included, as numpy's linspace. */
const ramp = (a, b, n, i) => (n > 1 ? a + (b - a) * i / (n - 1) : a)

/** Butterworth filter as second-order sections [b0, b1, b2, a1, a2], designed as scipy's butter does. */
function butter(order, freq, kind) {
  const warp = f => {
    if (!(f > 0 && f < SR / 2)) throw new RangeError(`filter frequency ${f} must be between 0 and ${SR / 2} Hz`)
    return 4 * Math.tan(Math.PI * f / SR)
  }
  let w0, bw
  if (kind === 'band') {
    const lo = warp(freq[0]), hi = warp(freq[1])
    if (!(hi > lo)) throw new RangeError('a band needs [low, high]')
    w0 = Math.sqrt(lo * hi)
    bw = hi - lo
  } else if (kind === 'low' || kind === 'high') w0 = warp(freq)
  else throw new RangeError(`unknown filter kind ${kind}`)

  // Poles of the analog filter, as [re, im].
  const analog = []
  for (let m = 1 - order; m < order; m += 2) {
    const re = -Math.cos(Math.PI * m / (2 * order)), im = m === 0 ? 0 : -Math.sin(Math.PI * m / (2 * order))
    if (kind === 'low') analog.push([re * w0, im * w0])
    else if (kind === 'high') analog.push([w0 * re / (re * re + im * im), -w0 * im / (re * re + im * im)])
    else {
      const pr = re * bw / 2, pi = im * bw / 2
      const dr = pr * pr - pi * pi - w0 * w0, di = 2 * pr * pi, mag = Math.hypot(dr, di)
      const sr = Math.sqrt(Math.max(0, (mag + dr) / 2))
      const si = (di < 0 ? -1 : 1) * Math.sqrt(Math.max(0, (mag - dr) / 2))
      analog.push([pr + sr, pi + si], [pr - sr, pi - si])
    }
  }
  // Bilinear transform to the digital plane.
  const poles = analog.map(([re, im]) => {
    const d = (4 - re) ** 2 + im * im
    return [((4 + re) * (4 - re) - im * im) / d, 8 * im / d]
  })

  const [b0, b1, b2] = kind === 'low' ? [1, 2, 1] : kind === 'high' ? [1, -2, 1] : [1, 0, -1]
  const sos = poles.filter(p => p[1] > 1e-10).map(([re, im]) => [b0, b1, b2, -2 * re, re * re + im * im])
  const real = poles.filter(p => Math.abs(p[1]) <= 1e-10).map(p => p[0])
  for (let i = 0; i < real.length; i += 2) {
    sos.push(i + 1 < real.length
      ? [b0, b1, b2, -(real[i] + real[i + 1]), real[i] * real[i + 1]]
      : [1, kind === 'low' ? 1 : -1, 0, -real[i], 0])
  }

  // Scale to a gain of 1 in the middle of the pass band.
  let zr = kind === 'high' ? -1 : 1, zi = 0
  if (kind === 'band') { zr = (16 - w0 * w0) / (16 + w0 * w0); zi = 8 * w0 / (16 + w0 * w0) }
  // z^-1 is the conjugate of z on the unit circle.
  const ur = zr, ui = -zi, vr = ur * ur - ui * ui, vi = 2 * ur * ui
  let gain = 1
  for (const [c0, c1, c2, a1, a2] of sos) {
    gain *= Math.hypot(c0 + c1 * ur + c2 * vr, c1 * ui + c2 * vi) / Math.hypot(1 + a1 * ur + a2 * vr, a1 * ui + a2 * vi)
  }
  for (let i = 0; i < 3; i++) sos[0][i] /= gain
  return sos
}

/** Run one section over y, in place. Tiny states are dropped, as denormals are very slow. */
function biquad(y, [b0, b1, b2, a1, a2]) {
  let z1 = 0, z2 = 0
  for (let start = 0; start < y.length; start += 512) {
    const end = Math.min(y.length, start + 512)
    for (let i = start; i < end; i++) {
      const x = y[i], v = b0 * x + z1
      z1 = b1 * x - a1 * v + z2
      z2 = b2 * x - a2 * v
      y[i] = v
    }
    if (Math.abs(z1) < 1e-30) z1 = 0
    if (Math.abs(z2) < 1e-30) z2 = 0
  }
  return y
}

/** kind is low, high or band. A band takes [low, high]. */
export function filt(x, freq, kind = 'low', order = 2) {
  const sos = butter(order, freq, kind)
  return perChannel(x, c => sos.reduce(biquad, c.slice()))
}

/** State-variable low-pass whose cutoff moves. cutoff is a number, or one value per sample. */
export function sweep(x, cutoff, q) {
  return perChannel(x, c => svf(c, new c.constructor(c.length), cutoff, q))
}

/** The filter behind sweep. y may be x. tan() is taken every 16 samples and joined by straight lines. */
function svf(x, y, cutoff, q) {
  const n = x.length, k = 1 / q, moving = typeof cutoff !== 'number'
  const gain = f => Math.tan(Math.PI * Math.min(f, 20000) / SR)
  const last = moving ? cutoff.length - 1 : 0
  let a = 0, b = 0, g = gain(moving ? cutoff[0] : cutoff)
  for (let start = 0; start < n; start += 16) {
    const end = Math.min(n, start + 16)
    const step = moving ? (gain(cutoff[Math.min(start + 16, last)]) - g) / 16 : 0
    for (let i = start; i < end; i++) {
      const a1 = 1 / (1 + g * (g + k))
      const v3 = x[i] - b
      const v1 = a1 * a + g * a1 * v3
      const v2 = b + g * v1
      a = 2 * v1 - a
      b = 2 * v2 - b
      y[i] = v2
      g += step
    }
    if (Math.abs(a) < 1e-30) a = 0
    if (Math.abs(b) < 1e-30) b = 0
  }
  return y
}

/** Fade the two ends of a fresh signal, in place. */
function faded(x, attack = 0.002, release = 0.01) {
  return perChannel(x, c => {
    const n = c.length
    const i = Math.max(Math.floor(attack * SR), 1), j = Math.max(Math.floor(release * SR), 1)
    for (let k = 0; k < Math.min(i, n); k++) c[k] *= ramp(0, 1, i, k)
    for (let k = Math.max(0, j - n); k < j; k++) c[n - j + k] *= ramp(1, 0, j, k)
    return c
  })
}

export function fade(x, attack = 0.002, release = 0.01) {
  return faded(perChannel(x, c => c.slice()), attack, release)
}

/** A signal of the given length, where f(t, i) gives each sample. */
function render(seconds, f) {
  const out = new Float32Array(samples(seconds))
  for (let i = 0; i < out.length; i++) out[i] = f(i / SR, i)
  return out
}

// --- instruments ---

/** A drop hitting water: the air cavity closes, so the pitch runs up into the note. */
export function plip(note, seconds = 0.5, bend = 0.55, decay = 9) {
  const f = hz(note)
  const click = filt(noise(seconds), 3500, 'high')
  let cycles = 0
  return faded(render(seconds, (t, i) => {
    cycles += f * (1 - bend * Math.exp(-t * 42))
    const phase = TAU * cycles / SR
    return Math.sin(phase) * Math.exp(-t * decay) + 0.22 * Math.sin(2.01 * phase) * Math.exp(-t * decay * 2.4)
      + 0.1 * click[i] * Math.exp(-t * 160)
  }), 0.001)
}

/** A warm mallet. */
export function pluck(note, seconds = 0.7, bright = 1) {
  const f = hz(note)
  return faded(render(seconds, t => {
    const mod = Math.sin(TAU * f * 3 * t) * Math.exp(-t * 26) * 1.5 * bright
    return (Math.sin(TAU * f * t + mod) + 0.35 * Math.sin(TAU * 2 * f * t) * Math.exp(-t * 7)) * Math.exp(-t * 5.2)
  }), 0.001)
}

export function bell(note, seconds = 2) {
  const f = hz(note)
  const partials = [[1, 1, 2, 0], [2.0, 0.5, 3, 1], [3.01, 0.25, 5, 2], [5.4, 0.12, 9, 0.5]]
  return faded(render(seconds, t => {
    let v = 0
    for (const [r, a, k, p] of partials) v += a * Math.sin(TAU * f * r * t + p) * Math.exp(-t * k)
    return v
  }), 0.001)
}

/** A stereo chord of detuned saws. cutoff is one frequency, or one per sample for a filter sweep. */
export function saws(notes, seconds, cutoff, detune = 0.11, voices = 5) {
  const n = samples(seconds)
  const left = new Float32Array(n), right = new Float32Array(n)
  for (const note of notes) {
    for (let v = 0; v < voices; v++) {
      const f = hz(note + detune * (v - (voices - 1) / 2) / 2 * 1.6)
      const start = rand(), step = f / SR
      const pan = voices > 1 ? (v / (voices - 1) * 2 - 1) * 0.8 : 0
      const gl = (1 - pan) / 2, gr = (1 + pan) / 2
      for (let i = 0; i < n; i++) {
        let phase = start + f * (i / SR)
        phase -= Math.floor(phase)
        let w = 2 * phase - 1
        // Round off the jump, which would alias.
        if (phase < step) { const q = phase / step; w -= q + q - q * q - 1 } else if (phase > 1 - step) { const q = (phase - 1) / step; w -= q * q + q + q + 1 }
        left[i] += w * gl
        right[i] += w * gr
      }
    }
  }
  const scale = 1 / (notes.length || 1) / 2.2
  return [left, right].map(c => {
    svf(c, c, cutoff, 0.8)
    for (let i = 0; i < n; i++) c[i] *= scale
    return c
  })
}

export function kick(seconds = 0.42, freq = 46) {
  const click = filt(noise(seconds), 2500, 'high')
  let cycles = 0
  return faded(render(seconds, (t, i) => {
    cycles += freq + 150 * Math.exp(-t * 34)
    return Math.sin(TAU * cycles / SR) * Math.exp(-t * 7.5) + 0.25 * click[i] * Math.exp(-t * 320)
  }), 0.0005)
}

export function clap() {
  const n = filt(noise(0.4), [900, 7500], 'band')
  return faded(render(0.4, (t, i) => {
    let hands = 0
    for (const o of [0, 0.011, 0.021]) if (t >= o) hands += Math.exp(-(t - o) * 190)
    return n[i] * (hands * 0.7 + (t > 0.028 ? Math.exp(-(t - 0.028) * 17) : 0)) * 0.8
  }))
}

export function hat(seconds = 0.05, isOpen = false) {
  const length = isOpen ? 0.32 : seconds
  const n = filt(noise(length), 7600, 'high')
  return faded(render(length, (t, i) => n[i] * Math.exp(-t * (isOpen ? 13 : 85))), 0.0005)
}

export function shaker() {
  const n = filt(noise(0.09), [4200, 11000], 'band')
  return faded(render(0.09, (t, i) => n[i] * Math.sin(Math.PI * t / 0.09) ** 2))
}

export function boom(seconds = 2.6) {
  let cycles = 0
  return faded(render(seconds, t => {
    cycles += 33 + 62 * Math.exp(-t * 9)
    return Math.tanh(1.7 * Math.sin(TAU * cycles / SR) * Math.exp(-t * 1.9))
  }), 0.001, 0.3)
}

export function splash(seconds = 1.6) {
  const x = filt([noise(seconds), noise(seconds)], 1400, 'high')
  for (const c of x) for (let i = 0; i < c.length; i++) c[i] *= Math.exp(-i / SR * 4.5) * 0.8 + Math.exp(-i / SR * 45)
  return faded(x, 0.001, 0.2)
}

/** Filtered air. up=true rises into a hit, so start it `seconds` before the hit. */
export function whoosh(seconds, up = true, low = 300, high = 7000) {
  const n = samples(seconds)
  const cutoff = new Float64Array(n), env = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const t = ramp(0, 1, n, i), k = up ? t : 1 - t
    cutoff[i] = low * (high / low) ** k
    env[i] = up ? k ** 2.2 : (1 - t) ** 1.6
  }
  const x = [0, 1].map(() => {
    const c = noise(seconds)
    if (n) svf(c, c, cutoff, 1.6)
    for (let i = 0; i < n; i++) c[i] *= env[i]
    return c
  })
  return faded(x, 0.01, up ? 0.004 : 0.1)
}

/** A room or hall to put sounds in, as an impulse response for reverb(). */
export function space(seconds, decay, low, high, delay = 0.012) {
  const lead = samples(delay)
  return [0, 1].map(() => {
    const x = noise(seconds)
    for (let i = 0; i < x.length; i++) x[i] *= Math.exp(-i / SR * decay)
    const y = filt(filt(x, low, 'high', 1), high, 'low', 1)
    let energy = 0
    for (let i = 0; i < y.length; i++) energy += y[i] * y[i]
    const out = new Float32Array(lead + y.length), scale = 1 / (Math.sqrt(energy) || 1)
    for (let i = 0; i < y.length; i++) out[lead + i] = y[i] * scale
    return out
  })
}

// --- convolution ---

/** Forward FFT, decimation in frequency: takes normal order, leaves bit-reversed order. */
function fft(re, im, cos, sin) {
  const n = re.length
  for (let half = n >> 1, stride = 1; half >= 1; half >>= 1, stride <<= 1) {
    for (let start = 0; start < n; start += half << 1) {
      for (let i = start, w = 0; i < start + half; i++, w += stride) {
        const j = i + half
        const dr = re[i] - re[j], di = im[i] - im[j]
        re[i] += re[j]
        im[i] += im[j]
        re[j] = dr * cos[w] - di * sin[w]
        im[j] = dr * sin[w] + di * cos[w]
      }
    }
  }
}

/** Inverse FFT without the 1/n, decimation in time: takes bit-reversed order, leaves normal order. */
function ifft(re, im, cos, sin) {
  const n = re.length
  for (let half = 1, stride = n >> 1; half < n; half <<= 1, stride >>= 1) {
    for (let start = 0; start < n; start += half << 1) {
      for (let i = start, w = 0; i < start + half; i++, w += stride) {
        const j = i + half
        const tr = re[j] * cos[w] + im[j] * sin[w], ti = im[j] * cos[w] - re[j] * sin[w]
        re[j] = re[i] - tr
        im[j] = im[i] - ti
        re[i] += tr
        im[i] += ti
      }
    }
  }
}

/** x convolved with h, cut to the length of x. Overlap-add, two blocks of x in each transform. */
function convolve(x, h) {
  const n = x.length, m = h.length, out = new Float32Array(n)
  if (!n || !m) return out
  let size = 1024
  while (size < 3 * m && size < n + m - 1) size *= 2
  while (size < m) size *= 2
  const cos = new Float64Array(size / 2), sin = new Float64Array(size / 2)
  for (let i = 0; i < size / 2; i++) { cos[i] = Math.cos(TAU * i / size); sin[i] = -Math.sin(TAU * i / size) }
  const hr = new Float64Array(size), hi = new Float64Array(size)
  hr.set(h)
  fft(hr, hi, cos, sin)
  const block = size - m + 1
  const re = new Float64Array(size), im = new Float64Array(size)
  const silent = at => { for (let i = at; i < Math.min(n, at + block); i++) if (x[i] !== 0) return false; return true }
  const addAt = (part, at) => { for (let i = 0, end = Math.min(size, n - at); i < end; i++) out[at + i] += part[i] / size }
  for (let at = 0; at < n; at += 2 * block) {
    if (silent(at) && silent(at + block)) continue
    re.fill(0)
    im.fill(0)
    re.set(x.subarray(at, at + block))
    if (at + block < n) im.set(x.subarray(at + block, at + 2 * block))
    fft(re, im, cos, sin)
    for (let i = 0; i < size; i++) {
      const r = re[i]
      re[i] = r * hr[i] - im[i] * hi[i]
      im[i] = r * hi[i] + im[i] * hr[i]
    }
    ifft(re, im, cos, sin)
    addAt(re, at)
    if (at + block < n) addAt(im, at + block)
  }
  return out
}

export function reverb(x, impulse) {
  return [0, 1].map(c => convolve(isStereo(x) ? x[c] : x, impulse[c]))
}

// --- measuring and mastering ---

/** Integrated loudness in LUFS (ITU-R BS.1770). -Infinity for silence or less than 0.4 s. */
export function loudness(x) {
  const channels = isStereo(x) ? x : [x]
  const n = channels[0].length, hop = Math.floor(0.1 * SR), window = 4 * hop
  const energy = new Float64Array(Math.ceil(n / hop))
  for (const c of channels) {
    // The two K-weighting filters: a high shelf and a high-pass.
    let s1 = 0, s2 = 0, h1 = 0, h2 = 0
    for (let k = 0; k < energy.length; k++) {
      let sum = 0
      for (let i = k * hop, end = Math.min(n, i + hop); i < end; i++) {
        const v = c[i]
        const a = 1.53512485958697 * v + s1
        s1 = -2.69169618940638 * v + 1.69065929318241 * a + s2
        s2 = 1.19839281085285 * v - 0.73248077421585 * a
        const y = a + h1
        h1 = -2 * a + 1.99004745483398 * y + h2
        h2 = a - 0.99007225036621 * y
        sum += y * y
      }
      energy[k] += sum
      if (Math.abs(s1) < 1e-30) s1 = 0
      if (Math.abs(s2) < 1e-30) s2 = 0
      if (Math.abs(h1) < 1e-30) h1 = 0
      if (Math.abs(h2) < 1e-30) h2 = 0
    }
  }
  const power = []
  for (let k = 0; k * hop < n - window; k++) power.push((energy[k] + energy[k + 1] + energy[k + 2] + energy[k + 3]) / window)
  const level = p => -0.691 + 10 * Math.log10(p + 1e-12)
  const mean = list => list.reduce((a, b) => a + b, 0) / list.length
  const heard = power.filter(p => level(p) > -70)
  if (!heard.length) return -Infinity
  const relative = -0.691 + 10 * Math.log10(mean(heard)) - 10
  return -0.691 + 10 * Math.log10(mean(heard.filter(p => level(p) > relative)))
}

/** The limiter behind limit, working in place. */
function limitInPlace(channels, ceiling, release) {
  const n = channels[0].length, ahead = 240
  const need = new Float64Array(n)
  for (const c of channels) for (let i = 0; i < n; i++) need[i] = Math.max(need[i], Math.abs(c[i]))
  for (let i = 0; i < n; i++) need[i] = Math.min(1, ceiling / Math.max(need[i], 1e-9))
  // lowest[i] is the smallest need from i to 5 ms later: a sliding minimum, run backwards.
  const lowest = new Float64Array(n), queue = new Int32Array(n)
  for (let i = n - 1, head = 0, tail = 0; i >= 0; i--) {
    while (tail > head && need[queue[tail - 1]] >= need[i]) tail--
    queue[tail++] = i
    if (queue[head] >= i + ahead) head++
    lowest[i] = need[queue[head]]
  }
  let e = 1
  for (let i = 0; i < n; i++) {
    e = lowest[i] >= e ? Math.min(lowest[i], e + (1 - e) * release) : e + (lowest[i] - e) * 0.03
    const g = Math.min(e, need[i])
    for (const c of channels) c[i] *= g
  }
}

/** Look-ahead limiter: turns the level down 5 ms before a peak, so nothing passes the ceiling. */
export function limit(x, ceiling, release) {
  const y = perChannel(x, c => c.slice())
  limitInPlace(isStereo(y) ? y : [y], ceiling, release)
  return y
}

/** Six stereo tracks (drums, bass, pad, pluck, fx, drop) as long as the film. */
export class Song {
  constructor({ seconds, randomSeed = 7 }) {
    this.seconds = seconds
    this.length = samples(seconds)
    const size = this.length + SR * 6
    this.tracks = Object.fromEntries(BUSES.map(k => [k, [new Float32Array(size), new Float32Array(size)]]))
    /** Times at which pad and bass duck. */
    this.kicks = []
    seed(randomSeed)
  }

  /** Place a sound. pan runs from -1 to 1 and works on mono sounds. */
  add(track, sound, at, gain = 1, pan = 0) {
    const target = this.tracks[track]
    if (!target) throw new RangeError(`unknown track ${track}`)
    let i = Math.round(at * SR), skip = 0
    if (i < 0) { skip = -i; i = 0 }
    const angle = (pan + 1) * Math.PI / 4
    const sides = isStereo(sound) ? [gain, gain] : [Math.cos(angle) * 1.414 * gain, Math.sin(angle) * 1.414 * gain]
    for (let c = 0; c < 2; c++) {
      const source = isStereo(sound) ? sound[c] : sound, into = target[c], g = sides[c]
      const n = Math.min(source.length - skip, into.length - i)
      for (let k = 0; k < n; k++) into[i + k] += source[skip + k] * g
    }
  }

  /** A kick that also ducks the pad and bass. */
  kick(at, gain = 0.7, sound = null) {
    this.kicks.push(at)
    this.add('drums', sound ?? kick(), at, gain)
  }

  /** Boom, splash and kick together, for the big moments. */
  hit(at, gain = 1) {
    this.add('fx', boom(), at, 0.75 * gain)
    this.add('fx', splash(), at, 0.24 * gain)
    this.add('drums', kick(0.5), at, 0.8 * gain)
  }

  /** Duck, add the rooms and sum. levels changes a track's volume, such as { pad: 0.6 }. */
  mixdown(levels) {
    const level = { drums: 0.95, bass: 0.85, pad: 0.8, pluck: 1, fx: 0.95, drop: 1, ...levels }
    const hall = space(3.4, 1.9, 280, 7000, 0.022), room = space(0.7, 9, 200, 8000, 0.004)
    const size = this.length + SR * 6
    const duck = new Float64Array(size).fill(1)
    const m = Math.floor(0.3 * SR)
    const dip = new Float64Array(m)
    for (let k = 0; k < m; k++) dip[k] = 1 - 0.62 * (1 - ramp(0, 1, m, k) ** 0.7)
    for (const at of this.kicks) {
      const i = Math.floor(at * SR)
      for (let k = Math.max(0, -i); k < m && i + k < size; k++) duck[i + k] = Math.min(duck[i + k], dip[k])
    }
    const bus = { ...this.tracks }
    for (const k of ['pad', 'bass']) bus[k] = bus[k].map(c => c.map((v, i) => v * duck[i]))
    bus.pad = filt(bus.pad, 130, 'high')

    const send = gains => [0, 1].map(c => {
      const out = new Float32Array(size)
      for (const [name, g] of Object.entries(gains)) {
        const from = bus[name][c]
        for (let i = 0; i < size; i++) out[i] += from[i] * g
      }
      return out
    })
    const big = reverb(send({ pluck: 0.3, drop: 0.55, pad: 0.16, fx: 0.13 }), hall)
    const small = reverb(send({ drums: 0.16, pluck: 0.1 }), room)
    const mix = send(Object.fromEntries(BUSES.map(k => [k, level[k]])))
    for (let c = 0; c < 2; c++) for (let i = 0; i < size; i++) mix[c][i] += big[c][i] * 0.85 + small[c][i] * 0.6
    return mix
  }

  /** True silence, reverb included. The best way to make the next hit feel big. */
  silence(mix, start, end, tail = 0.09) {
    const i = Math.floor(start * SR), j = Math.floor(end * SR), f = Math.floor(tail * SR)
    for (const c of mix) {
      for (let k = Math.max(0, -i); k < f && i + k < c.length; k++) c[i + k] *= ramp(1, 0, f, k) ** 2
      c.fill(0, Math.max(0, i + f), Math.max(0, j))
    }
  }

  /** Everything slows to a halt at `at` and is silent until `resume`. */
  tapeStop(mix, at, resume, seconds = 0.42) {
    const i = Math.max(0, Math.floor(at * SR)), j = Math.max(0, Math.floor(resume * SR)), d = Math.floor(seconds * SR)
    for (const c of mix) {
      const source = c.slice(i, i + d)
      c.fill(0, i, j)
      let position = 0
      for (let k = 0; k < source.length; k++) {
        position += Math.min(1, Math.max(0, 1 - ramp(0, 1, d, k) ** 0.8))
        const p = Math.min(position, source.length - 1), a = Math.floor(p), b = Math.min(a + 1, source.length - 1)
        c[i + k] = (source[a] + (source[b] - source[a]) * (p - a)) * ramp(1, 0, d, k) ** 0.5
      }
    }
  }

  /** Limit and set the loudness (-14 LUFS suits YouTube and social feeds). Returns [left, right]. */
  master(mix, { lufs = -14, fadeOut = 1.3 } = {}) {
    const length = this.length
    const x = filt(mix.map(c => {
      const out = new Float32Array(length)
      out.set(c.subarray(0, length))
      return out
    }), 24, 'high')
    const n = Math.floor(fadeOut * SR)
    let peak = 0
    for (const c of x) {
      for (let k = Math.max(0, n - length); k < n; k++) c[length - n + k] *= ramp(1, 0, n, k) ** 1.5
      for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(c[i]))
    }
    if (Number.isNaN(peak)) throw new Error('The sound has a value that is not a number.')
    if (!(peak > 0)) return x.map(c => c.fill(0))
    for (const c of x) for (let i = 0; i < length; i++) c[i] /= peak
    const ceiling = 10 ** (-1.6 / 20)
    for (let pass = 0; pass < 4; pass++) {
      const now = loudness(x)
      // Too short or too quiet to measure: leave the level as it is.
      const gain = Number.isFinite(now) ? 10 ** ((lufs - now) / 20) : 1
      for (const c of x) for (let i = 0; i < length; i++) c[i] = Math.tanh(c[i] * gain * 0.9) / 0.9
      limitInPlace(x, ceiling, 0.00012)
    }
    return x
  }
}

/** [left, right] as the bytes of a 16-bit PCM WAV file. */
export function wav([left, right], rate = SR) {
  const n = left.length, out = new Uint8Array(44 + n * 4), view = new DataView(out.buffer)
  const text = (at, s) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i) }
  text(0, 'RIFF')
  view.setUint32(4, 36 + n * 4, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 2, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 4, true)
  view.setUint16(32, 4, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, n * 4, true)
  const pcm = v => Math.trunc(Math.max(-1, Math.min(1, v)) * 32767)
  for (let i = 0; i < n; i++) {
    view.setInt16(44 + i * 4, pcm(left[i]), true)
    view.setInt16(46 + i * 4, pcm(right[i]), true)
  }
  return out
}

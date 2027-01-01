// Easing, springs, keyframes and small vector maths. Everything here is a pure function.

export const TAU = Math.PI * 2
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
/** Blend two numbers or two arrays. */
export const mix = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k)
/** How far t is from a to b, held at 0 and 1 outside. */
export const seg = (t, a, b) => clamp((t - a) / (b - a))

/** Easing curves: in, out and io (in-out), by power. X is exponential, S is sine. */
export const E = {
  lin: x => x,
  in2: x => x * x,
  in3: x => x ** 3,
  in4: x => x ** 4,
  out2: x => 1 - (1 - x) ** 2,
  out3: x => 1 - (1 - x) ** 3,
  out5: x => 1 - (1 - x) ** 5,
  io2: x => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2),
  io3: x => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2),
  ioS: x => 0.5 - 0.5 * Math.cos(Math.PI * x),
  inX: x => (x <= 0 ? 0 : 2 ** (10 * x - 10)),
  outX: x => (x >= 1 ? 1 : 1 - 2 ** (-10 * x)),
  ioX: x => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 2 ** (20 * x - 10) / 2 : (2 - 2 ** (-20 * x + 10)) / 2),
  back: x => 1 + 2.9 * (x - 1) ** 3 + 1.9 * (x - 1) ** 2,
}

/** 0 to 1 with overshoot, t in seconds. f is wobbles per second, d is damping. */
export const spring = (t, f = 2.6, d = 7) =>
  t <= 0 ? 0 : 1 - Math.exp(-d * t) * (Math.cos(TAU * f * t) + (d / (TAU * f)) * Math.sin(TAU * f * t))
/** Rings down from 1 to 0 after a hit at t = 0. */
export const ring = (t, f = 3, d = 4) => (t < 0 ? 0 : Math.exp(-d * t) * Math.cos(TAU * f * t))

/** Keyframes: [[time, value, easeIntoThisKey], …]. Values are numbers or arrays. */
export function kf(t, keys) {
  if (t <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1, ease = E.io3] = keys[i]
    if (t < t1) return mix(keys[i - 1][1], v1, ease(seg(t, keys[i - 1][0], t1)))
  }
  return keys.at(-1)[1]
}

export const add = (a, b) => a.map((v, i) => v + b[i])
export const sub = (a, b) => a.map((v, i) => v - b[i])
export const mul = (a, k) => a.map(v => v * k)
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const len = a => Math.hypot(...a)
export const norm = a => mul(a, 1 / (len(a) || 1))
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** '#RRGGBB' to [r, g, b] from 0 to 1. Drops and icons take these. */
export const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
/** Display colour to light. Backgrounds take these: linear(hex('#B48CFF')). */
export const linear = c => c.map(v => v ** 2.2)

/** Repeatable random number from 0 to 1. Use it instead of Math.random, or frames stop matching. */
export const hash = (i, seed = 0) => {
  const x = Math.sin(i * 127.1 + seed * 311.7 + 1.3) * 43758.5453
  return x - Math.floor(x)
}
/** Slow, smooth wandering between about -1 and 1. */
export const drift = (t, seed) =>
  Math.sin(t * 0.71 + seed * 5.1) * 0.5 + Math.sin(t * 1.13 + seed * 2.3) * 0.3 + Math.sin(t * 1.9 + seed * 7.7) * 0.2

/** Rotation from yaw, pitch and roll, as the columns of a 3×3 matrix. */
export function rot(yaw = 0, pitch = 0, roll = 0) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch), cz = Math.cos(roll), sz = Math.sin(roll)
  return [
    cy * cz + sy * sx * sz, cx * sz, -sy * cz + cy * sx * sz,
    -cy * sz + sy * sx * cz, cx * cz, sy * sz + cy * sx * cz,
    sy * cx, -sx, cy * cx,
  ]
}
/** Rotate a vector. */
export const apply = (R, v) => [0, 1, 2].map(i => R[i] * v[0] + R[3 + i] * v[1] + R[6 + i] * v[2])

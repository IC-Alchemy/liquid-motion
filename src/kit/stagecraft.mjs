// What the shots share: a layout for any frame shape, type that fits any words, and colours that suit any palette.
import { clamp, mix, E, hex, linear, TAU, drift, hash } from '../math.mjs'

/**
 * Where things go in a frame. Wide frames put the picture beside the words; the others stack them.
 * hx and hy are half the stage in scene units. ky scales heights that were staged for 9:16, and k scales the picture.
 */
export function layout(view) {
  const wide = view.aspect > 1.2, hy = view.home / view.lens, hx = hy * view.aspect, ky = wide ? 1 : hy / 6.8
  return { wide, hx, hy, ky, k: wide ? 1 : clamp(hy / 6.1, 0.64, 1), VW: view.VW, VH: view.VH, D: view.home }
}

// --- type ---

/** Every way to cut words into n lines, kept to the one whose longest line is shortest. */
function wrap(words, n, width) {
  const best = Array.from({ length: n + 1 }, () => [])
  const w = (i, j) => width(words.slice(i, j).join(' '))
  for (let j = 0; j <= words.length; j++) best[0][j] = j ? null : { max: 0, cuts: [] }
  for (let k = 1; k <= n; k++) for (let j = 0; j <= words.length; j++) {
    best[k][j] = null
    for (let i = k - 1; i < j; i++) {
      const before = best[k - 1][i]
      if (!before) continue
      const max = Math.max(before.max, w(i, j))
      if (!best[k][j] || max < best[k][j].max) best[k][j] = { max, cuts: [...before.cuts, j] }
    }
  }
  const found = best[n][words.length]
  if (!found) return null
  let from = 0
  return found.cuts.map(to => { const line = words.slice(from, to).join(' '); from = to; return line })
}

/** The largest setting of some words in a box. A line break in the text is always kept. */
export function fitText(type, text, { w, h, size, weight = 700, lead = 1.06, lines: most = 4 }) {
  const paragraphs = String(text ?? '').split('\n').map(p => p.trim().split(/\s+/).filter(Boolean).slice(0, 40)).filter(p => p.length)
  if (!paragraphs.length) return { lines: [], size, lead }
  const width = s => type.width(s, 1, weight)
  let best = null
  for (let n = 1; n <= most; n++) {
    const lines = paragraphs.length > 1 ? paragraphs.flatMap(p => wrap(p, Math.min(n, p.length), width)) : n <= paragraphs[0].length ? wrap(paragraphs[0], n, width) : null
    if (!lines) break
    const s = Math.min(size, w / Math.max(...lines.map(width)), h / (1 + (lines.length - 1) * lead))
    if (!best || s > best.size * 1.04) best = { lines, size: s, lead }
  }
  return best
}

/** Draw fitted words round the middle height y, one line after the other. */
export function drawText(ctx, type, block, x, y, { t, in: start, step = 0.12, ...rest }) {
  const gap = block.size * block.lead
  block.lines.forEach((line, i) => type.line(ctx, line, x, y + (i - (block.lines.length - 1) / 2) * gap, { t, in: start + i * step, size: block.size, ...rest }))
}
/** Height of a fitted block in design pixels. */
export const textHeight = b => (b.lines.length ? b.size * (1 + (b.lines.length - 1) * b.lead) : 0)

// --- colour ---

export function toHsl([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min
  if (!d) return [0, 0, l]
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h / 6, d / (1 - Math.abs(2 * l - 1)), l]
}
export function fromHsl(h, s, l) {
  const f = n => { const k = (n + (h - Math.floor(h)) * 12) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
  return [f(0), f(8), f(4)]
}
export const css = c => '#' + c.map(v => Math.round(clamp(v) * 255).toString(16).padStart(2, '0')).join('')
/** How bright a display colour looks, in light. */
export const brightness = c => { const [r, g, b] = linear(c); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
export const INK = '#0B0D12', PAPER = '#F2F4F8'
/** Type that can be read on a colour. */
export const typeOn = c => (brightness(c) > 0.2 ? INK : PAPER)
/** Two tones of glass that stand out from a coloured stage, by going round the colour wheel. */
export const glassOn = c => { const [h] = toHsl(c); return [fromHsl(h + 0.42, 1, 0.8), fromHsl(h + 0.48, 0.95, 0.62)] }
/** A second tone beside a colour, for glass on a dark stage. Warm colours go warmer and cool ones cooler. */
export const deeper = c => { const [h, s, l] = toHsl(c); return fromHsl(h + (h < 0.47 ? -0.06 : 0.07), Math.min(1, s * 1.1 + 0.05), l * 0.72) }
/** A very dark version of a colour, for a backdrop. */
export const shade = c => { const [h, s] = toHsl(c); return fromHsl(h, Math.min(s, 0.24), 0.105) }

/** Light the scene for a dark or a bright backdrop. */
export function dress(s, stage) {
  const bright = 0.2126 * stage[0] + 0.7152 * stage[1] + 0.0722 * stage[2] > 0.1
  Object.assign(s, bright ? { glow: 0, lit: 1.75, env: 1.05 } : { glow: 1, lit: 1.65, env: 1 })
  Object.assign(s.fx, bright ? { bloom: 0.07, vig: 0.25 } : { bloom: 0.16, vig: 0.55 })
  s.bg.dots = bright ? 0 : 1
}

// --- liquid ---

export const SEED = 0.62, SEED_AT = [0, 0, 0.3]
/** The drop that every shot gathers into and grows out of. Always the same six drops, so motion blur can pair them. */
export function drawSeed(s, { size, colors, spin = 0, tremble = 0, squeeze = 0 }) {
  const many = colors.length > 1, r = size * (1 - 0.14 * squeeze)
  s.drop(SEED_AT, many ? r * 0.72 : r, many ? [0.9, 0.95, 1] : colors[0], { density: many ? 0.3 : 1 })
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + spin, e = 0.5 * r * (1 + 0.1 * Math.sin(spin * 9 + i * 2) * tremble)
    s.drop([Math.cos(a) * e, Math.sin(a) * e, SEED_AT[2] + 0.35 * Math.sin(a * 2 + 1) * r], many ? r * 0.56 : 0, colors[i % colors.length])
  }
}

/** Small drops thrown off by a hit, gone within about a second. */
export function spray(s, { u, at, count, seed, speed = 1, color, flat = 0.7, size = 1, life = 1 }) {
  for (let j = 0; j < count; j++) {
    const a = hash(j, seed + 1) * TAU, v = (3 + 7 * hash(j, seed + 2)) * speed, d = v * (1 - Math.exp(-Math.max(u, 0) * 2.2)) * 0.62, z = (hash(j, seed + 5) - 0.5) * 3
    const r = u < 0 ? 0 : size * (0.07 + 0.13 * hash(j, seed + 3)) * (1 - E.in2(clamp(u / (life * (1 + hash(j, seed + 4))))))
    const p = k => [at[0] + Math.cos(a) * d * k * 1.25, at[1] + Math.sin(a) * d * k * flat - 0.3 * u * u, at[2] + z * k]
    s.drop(p(1), r, typeof color === 'function' ? color(j) : color, { tail: p(0.86), tailRadius: r * 0.4 })
  }
}

/** A hand-held breath of movement. */
export const breathe = (t, k = 1) => [drift(t * 0.5, 1) * 0.1 * k, drift(t * 0.45, 2) * 0.08 * k, 0]
export const blend = (a, b, k) => (k <= 0 ? a : k >= 1 ? b : mix(a, b, k))
export { hex, linear }

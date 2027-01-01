// Kinetic type. Letters condense out of liquid: they arrive small, blurred and low, then spring to size.
import { clamp, seg, E, spring } from './math.mjs'

/** Drawing tools for animated type. scale is the real pixels per design pixel; family is a font the film loads. */
export function makeType({ scale = 1, family = 'Rubik' } = {}) {
  const cache = new Map(), ruler = new OffscreenCanvas(8, 8).getContext('2d')
  const tracking = weight => (weight >= 600 ? -0.022 : -0.005)

  function measure(str, size, weight, track) {
    const key = [str, size, weight, track].join('|')
    if (cache.has(key)) return cache.get(key)
    ruler.font = `${weight} ${size}px ${family}`
    const at = []
    for (let i = 0; i <= str.length; i++) at.push(ruler.measureText(str.slice(0, i)).width + track * size * i)
    const m = { at, w: at[str.length] - track * size }
    cache.set(key, m)
    return m
  }

  /**
   * One line of type that arrives at `in` and leaves at `out` (both in film seconds).
   * stag is the delay between letters, dur how long each takes. x and y are the line's anchor and vertical middle.
   */
  function line(ctx, str, x, y, { t, in: start, out = Infinity, size, weight = 700, color = '#fff', align = 'center', stag = 0.03, dur = 0.5, track = tracking(weight) }) {
    if (t < start || t > out + 0.5 + stag * str.length) return
    const m = measure(str, size, weight, track), x0 = align === 'center' ? x - m.w / 2 : align === 'right' ? x - m.w : x
    ctx.save()
    ctx.font = `${weight} ${size}px ${family}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = color
    for (let i = 0; i < str.length; i++) {
      const u = t - start - i * stag
      if (str[i] === ' ' || u <= 0) continue
      const a = clamp(u / dur), k = spring(u, 1.05 / dur, 3.6 / dur)
      const leave = out === Infinity ? 0 : seg(t, out + i * stag * 0.5, out + i * stag * 0.5 + 0.26), q = E.in2(leave)
      const blur = Math.min(size * 0.1, 14) * (1 - E.out3(a) + q * 1.2) * scale
      const grow = (0.5 + 0.5 * k) * (1 - 0.35 * q)
      ctx.globalAlpha = clamp(a * 3.2) * (1 - E.in3(leave))
      ctx.filter = blur > 0.4 * scale ? `blur(${blur.toFixed(1)}px)` : 'none'
      ctx.save()
      ctx.translate(x0 + (m.at[i] + m.at[i + 1]) / 2, y + size * (0.62 * (1 - k) - 0.42 * q))
      ctx.scale(grow * (1 - 0.12 * (1 - a)), grow * (1 + 0.35 * (1 - E.out2(a))))
      ctx.fillText(str[i], 0, 0)
      ctx.restore()
    }
    ctx.restore()
  }

  /** One line of still type, with the same spacing. */
  function plain(ctx, str, x, y, { size, color = '#fff', align = 'left', weight = 700, track = tracking(weight) }) {
    ctx.save()
    ctx.font = `${weight} ${size}px ${family}`
    ctx.letterSpacing = `${track * size}px`
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.fillStyle = color
    ctx.fillText(str, x, y)
    ctx.restore()
  }

  /** Width of a line in design pixels. */
  const width = (str, size = 1, weight = 700) => (measure(str, 100, weight, tracking(weight)).w / 100) * size

  return { line, plain, width }
}

// A group of drops that send each other beads of liquid. Two shots are built on it.
import { clamp, mix, E, spring, ring, hash, drift, hex, add, sub, mul, len, norm, TAU } from '../../math.mjs'
import { fitText } from '../stagecraft.mjs'

/** The drops of a list field, each with its colour. */
export const people = (items, accents) => items.map((x, i) => ({ ...x, rgb: x.color ? hex(x.color) : accents[(i + 1) % 5] }))

/** A name under a drop. */
export function label(ctx, type, s, { p, r }, name, { on, gone = 0, L, color, bright, size = L.wide ? 33 : 36, weight = 700 }) {
  const a = clamp(on) * (1 - gone)
  if (!name || a <= 0.01) return
  const at = s.project(p), pop = E.back(clamp(on))
  ctx.save()
  ctx.globalAlpha = a
  if (!bright) { ctx.shadowColor = 'rgba(0,0,0,.9)'; ctx.shadowBlur = 14 * L.VW / 1920 }
  type.plain(ctx, name, clamp(at[0], 20 + type.width(name, size) / 2, L.VW - 20 - type.width(name, size) / 2), at[1] + r * at[2] + 34 + 16 * (1 - pop), { size, color, align: 'center', weight })
  ctx.restore()
}

/**
 * where(i, w) and bead(m, w) at world time w. messages: [{ from, to, land, say }] with land in seconds.
 * centre, spread and pose place the group; the first drop is the big one in the middle.
 */
export function makeSwarm({ crew, messages, L, spots, arrive = 0 }) {
  const size = i => (i ? 0.66 : 0.92) * (L.wide ? 1 : Math.max(L.k, 0.72) * 0.94), flight = 0.95
  function where(i, w) {
    const j = hash(i, 3) * 9, k = spring(w - arrive - i * 0.05, 1.05, 4.6)
    const p = add(mul(spots[i], k), mul([drift(w * 0.9, j) * 0.16, drift(w * 0.8, j + 4) * 0.15, drift(w * 0.7, j + 8) * 0.22], clamp(k)))
    let r = size(i) * mix(0.5, 1, clamp(k))
    for (const m of messages) {
      const after = w - m.land, before = w - (m.land - flight)
      if (m.to === i && after > 0 && after < 1.4) r *= 1 + 0.1 * ring(after, 3.4, 5.5)
      if (m.from === i && before > 0 && before < 1) r *= 1 - 0.07 * Math.sin(Math.PI * clamp(before / 0.4))
    }
    return { p, r }
  }
  function bead(m, w) {
    const x = (w - (m.land - flight)) / flight
    if (x <= 0 || x >= 1.18) return null
    const a = where(m.from, w), b = where(m.to, w), d = sub(b.p, a.p), far = len(d) || 1, s0 = (a.r * 0.55) / far, s1 = 1 - (b.r * 0.5) / far, g = x < 0.18 ? 0 : E.io2(clamp((x - 0.18) / 0.82))
    const at = k => add(a.p, mul(d, mix(s0, s1, clamp(k))))
    const r = (L.wide ? 0.235 : 0.22) * (x < 0.18 ? 0.5 + 0.5 * E.out2(x / 0.18) : x > 1 ? 1 - E.in2(clamp((x - 1) / 0.18)) : 1)
    // the thread shoots out ahead of the bead and is drawn in after it
    const reach = E.out3(clamp(x / 0.34)), pull = E.io3(clamp((x - 0.5) / 0.55))
    return { p: at(g), tail: at(g - 0.06 * Math.sin(Math.PI * g)), r, g, thread: [at(pull * 0.98), at(reach), 0.046 * clamp((1.16 - x) * 6)] }
  }
  /** Everything, pulled together by g as the shot ends. */
  function draw(s, w, g = 0) {
    const pull = E.io3(g), home = p => mix(p, [0, 0, 0.3], pull), shrink = mix(1, 0.34, pull) * (1 - E.in3(clamp((g - 0.8) / 0.2)))
    crew.forEach((who, i) => { const { p, r } = where(i, w); s.drop(home(p), r * shrink, who.rgb) })
    // eight fixed slots, so a bead keeps its place in the list across the shutter
    for (let slot = 0; slot < 8; slot++) {
      const m = messages.find((m, n) => n % 8 === slot && w > m.land - flight && w < m.land + flight * 0.18), q = m && bead(m, w)
      if (!q) { s.drop([0, -90, 0], 0, [0, 0, 0]); s.drop([0, -90, 0], 0, [0, 0, 0]); continue }
      const from = crew[m.from].rgb, to = crew[m.to].rgb
      s.drop(home(q.thread[0]), q.thread[2] * (1 - g), mix(from, to, 0.5), { tail: home(q.thread[1]), tailRadius: q.thread[2] * 0.8 * (1 - g), density: 1.3 })
      s.drop(home(q.p), q.r * (1 - g), mix(from, to, E.io2(clamp(q.g * 1.3 - 0.3))), { tail: home(q.tail), tailRadius: q.r * 0.5 * (1 - g), density: 1.1 })
    }
  }
  return { where, draw, size }
}

/** Places for n drops: one in the middle and the rest round it. Two or three stand in a row. */
export function ringOf(n, { at, rx, ry, D = 12, depth = 1 }) {
  // a drop that stands nearer looks further out, so it is drawn in to match
  return stand(n, { at, rx, ry }).map(([x, y, z]) => { const k = 1 - (z * depth * 1.25) / D; return [x * k, y * k, z * depth] })
}
function stand(n, { at, rx, ry }) {
  if (n === 2) return [[at[0] - rx * 0.62, at[1], 0], [at[0] + rx * 0.62, at[1], 0.2]]
  if (n === 3) return [[at[0], at[1] + ry * 0.55, 0.2], [at[0] - rx * 0.8, at[1] - ry * 0.55, -0.4], [at[0] + rx * 0.8, at[1] - ry * 0.55, 0.3]]
  const turn = n === 5 ? [140, 40, -40, -140] : n === 4 ? [90, -30, 210] : [90, 18, -54, -126, 162]
  return [[...at, 0], ...turn.map((deg, i) => { const a = (deg * Math.PI) / 180; return [at[0] + (Math.cos(a) * rx) / (n === 5 ? 0.766 : 1), at[1] + (Math.sin(a) * ry) / (n === 5 ? 0.643 : 1), [-1.1, 1.1, -0.9, 0.9, -0.4][i]] })]
}

/** Who talks to whom: a bead lands every half beat, and nobody speaks to the same drop twice running. */
export function chatter(n, { from, to, beat, seed }) {
  const list = []
  let last = 0
  for (let at = from, i = 0; at <= to + 1e-6; at += 0.5, i++) {
    let a = Math.floor(hash(i, seed) * n), b = Math.floor(hash(i, seed + 9) * (n - 1))
    if (b >= a) b++
    if (b === last && n > 2) b = [...Array(n).keys()].find(k => k !== a && k !== last)
    last = b
    list.push({ from: a, to: b, land: at * beat, beatAt: at })
  }
  return list
}

/** A speech bubble at a drop. u is the time since it opened and life how long it stays. */
export function bubble(ctx, type, s, { p, r }, text, { u, life, color, ink, L, gone = 0 }) {
  if (!text || u < 0 || u > life) return
  const at = s.project(p), size = L.wide ? 32 : 35, k = spring(u, 2.2, 9), a = clamp(u / 0.1) * (1 - clamp((u - life + 0.25) / 0.25)) * (1 - gone), w = type.width(text, size) + 52, h = size + 34
  const x = clamp(at[0], w / 2 + 40, L.VW - 40 - w / 2), y = Math.max(at[1] - r * at[2] - h / 2 - 22, h / 2 + 30)
  ctx.save()
  ctx.globalAlpha = a
  ctx.translate(x, y + h / 2)
  ctx.scale(k, k)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(-w / 2, -h, w, h, [26, 26, 26, 8])
  ctx.fill()
  type.plain(ctx, text, 0, -h / 2 + 2, { size, color: ink, align: 'center', weight: 700 })
  ctx.restore()
}

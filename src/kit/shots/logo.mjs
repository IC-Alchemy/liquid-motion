// The gathered drop bursts open as the logo in glass, and the last drops fall into it.
import { clamp, mix, seg, E, spring, ring, rot, hash, linear, kf, TAU } from '../../math.mjs'
import { deeper, css, shade, fitText, drawText, textHeight, spray } from '../stagecraft.mjs'

const opensAt = () => 2
const times = (p, c) => { const hit = c.first ? opensAt() : 0, room = c.beats - hit; return { hit, name: hit + Math.min(1, room * 0.12), merge: hit + Math.min(4, room * 0.42), last: room >= 10 ? hit + 10 : null } }
export default {
  name: 'Logo', about: 'Your logo bursts out of a drop, cast in glass', group: 'Close', uses: ['symbol'], icons: () => ['Logo'], hit: true, opensAt,
  beats: { default: 14, min: 4, max: 24 },
  fields: [
    { key: 'name', kind: 'lines', label: 'Name', max: 40, default: 'Your name' },
    { key: 'tagline', kind: 'text', label: 'Tagline', max: 70, default: 'One goal. A whole swarm.' },
    { key: 'call', kind: 'text', label: 'What to do next', max: 60, default: 'Coming soon' },
    { key: 'small', kind: 'lines', label: 'Small print', max: 200, default: '' },
  ],
  lead: (p, accents) => accents[0],
  cues(p, c) {
    const t = times(p, c)
    return [
      ...(c.first ? [{ at: 0, do: 'rise', length: t.hit * c.beat }] : []),
      { at: t.hit, do: 'hit', gain: 1.1 }, { at: t.hit, do: 'finale', length: c.beats - t.hit },
      ...[0, 1, 2, 3, 4].map(i => ({ at: t.merge + i * 0.25, do: 'plip', step: i * 2, gain: 0.36, pan: [-0.6, 0.5, -0.3, 0.4, 0][i] })),
      ...(p.call ? [{ at: t.merge + 2, do: 'bell', step: 6, gain: 0.12 }] : []), ...(t.last ? [{ at: t.last, do: 'plip', step: 0, gain: 0.42, soft: true }] : []),
    ]
  },
  stage({ L, type }, p, c) {
    const { B } = c, t = times(p, c), hit = t.hit * B, merge = t.merge * B, last = t.last ? t.last * B : Infinity, a = c.accents[0], deep = deeper(a), tint = c.bright ? c.ground : linear(shade(a)).map(v => v * 1.15)
    const name = fitText(type, p.name, { w: L.VW * 0.86, h: L.VH * 0.24, size: L.wide ? 200 : 184, lines: 2 }), tag = fitText(type, p.tagline, { w: L.VW * 0.84, h: 150, size: L.wide ? 58 : 62, weight: 400, lines: 2, lead: 1.2 }), call = fitText(type, p.call, { w: L.VW * 0.84, h: 110, size: L.wide ? 46 : 52, lines: 2, lead: 1.2 }), small = fitText(type, p.small, { w: L.VW * 0.88, h: 110, size: L.wide ? 23 : 26, weight: 400, lines: 4, lead: 1.35 })
    // the logo stands over its words, and the whole lot is centred
    const words = [[name, 0], [tag, 44], [call, 36]].filter(([b]) => b.lines.length), tall = words.reduce((n, [b, gap]) => n + textHeight(b) + gap, 0), unit = L.VH / (2 * L.hy), scale = Math.min(L.wide ? 1.42 : 1.55, ((L.VH * 0.9 - tall) / unit) * 0.36), icon = scale * 1.12 * unit, gap = tall ? 58 : 0
    const top = (L.VH - (icon * 2 + gap + tall)) / 2 - (small.lines.length ? 26 : 0), at = [0, (L.VH / 2 - top - icon) / unit, 0], rows = []
    let y = top + icon * 2 + gap
    for (const [block, space] of words) { y += space; rows.push([block, y + textHeight(block) / 2]); y += textHeight(block) }

    function scene(u, s) {
      const v = u - hit
      if (v < 0) { s.cam.pos = [0, 0, L.D * mix(0.95, 0.72, E.io3(u / hit))]; return }
      const g = c.leave(u), pull = E.io3(g), on = spring(v, 1.25, 4.6), here = mix(mix([0, 0, 0.3], at, E.out3(clamp(v / 0.45))), [0, 0, 0.3], pull), breath = 1 + 0.012 * Math.sin(v * 1.6) + (u > last ? 0.05 * ring(u - last, 2.6, 5) - 0.05 * Math.exp(-(u - last) * 30) : 0)
      const col = mix(a, c.next, E.io2(g)), col2 = mix(deep, c.next, E.io2(g)), leaving = g > 0
      s.icon = { on: true, pos: here, a: leaving ? 'Logo' : 'Drop', b: leaving ? 'Drop' : 'Logo', m: leaving ? E.io2(clamp(g * 1.3)) : E.out3(clamp(v / 0.3)), s: mix(mix(0.52, scale, on) * breath, 0.5, pull), rot: rot((0.75 * Math.exp(-v * 1.6) * Math.cos(v * 4) + 0.2 * Math.sin(v * 0.9)) * (1 - g), (0.05 * Math.sin(v * 1.2) + 0.25 * Math.exp(-v * 2) * Math.sin(v * 5)) * (1 - g)), col: [...col, 1], col2: [...col2, 1], fat: 0 }
      // five drops circle the mark, then fall into it one after another
      for (let i = 0; i < 5; i++) {
        const h = E.io3(seg(u, merge - 0.85 + i * 0.25 * B, merge + i * 0.25 * B)), e = mix(E.outX(clamp(v / 0.9)) * (L.wide ? 4.3 : Math.min(3, L.hx * 0.8)), 0.3, h), turn = (i / 5) * TAU + 0.4 + v * 0.9 + h * 1.6, q = w => [here[0] + Math.cos(w) * e * (L.wide ? 1.25 : 1), here[1] + Math.sin(w) * e * (L.wide ? 0.62 : 1.05), Math.sin(w + 1) * e * 0.35], r = (0.3 + 0.05 * hash(i, 1)) * (1 - E.in2(seg(h, 0.85, 1))) * (1 - g)
        s.drop(q(turn), r, c.accents[(i + 1) % 5], { tail: q(turn - 0.16), tailRadius: r * 0.45 })
      }
      spray(s, { u: v, at: here, count: 14, seed: 20, speed: L.wide ? 1.1 : 0.8, flat: L.wide ? 0.7 : 1.3, color: a })
      const spread = 26 * E.out3(clamp(v / 0.9))
      s.stage(c.ground, mix(tint, c.ground, E.io2(g)), { x: here[0], y: here[1], radius: spread, dots: c.bright ? 0 : 1 })
      s.ripple(here[0], here[1], c.start + hit, 1.7)
      for (let i = 0; i < 5; i++) s.ripple(here[0], here[1], c.start + merge + i * 0.25 * B, 0.24)
      if (last < Infinity) s.ripple(here[0], here[1], c.start + last, 0.9)
      Object.assign(s, { k: 0.3, wob: 0.012 })
      if (!c.bright) Object.assign(s, { lit: 2.3, env: 1.15, glow: 0.9 })
      s.cam.ap = 0.02
      s.cam.pos = [0.35 * Math.sin(v * 0.35), 0.1, L.D * kf(v, [[0, 0.8], [0.9, 1, E.outX], [Math.max(c.dur - hit, 2), 0.96, E.lin]])]
      s.flash(c.start + hit, 0.7, mix(a, [1, 1, 1], 0.5))
      s.fx.ca += 0.04 * Math.exp(-v * 4)
    }
    function paint(u, s, layers) {
      if (u < hit) return
      const ctx = layers.begin('hud'), soft = css(c.bright ? mix(a, [0, 0, 0], 0.4) : mix(a, [1, 1, 1], 0.25))
      for (const [block, mid] of rows) {
        const o = { t: u, out: c.out, color: c.type }
        if (block === name) drawText(ctx, type, block, L.VW / 2, mid, { ...o, in: t.name * B, stag: 0.045, dur: 0.6 })
        if (block === tag) drawText(ctx, type, block, L.VW / 2, mid, { ...o, in: merge, weight: 400, color: soft, stag: 0.016, dur: 0.5 })
        if (block === call) drawText(ctx, type, block, L.VW / 2, mid, { ...o, in: merge + Math.min(2 * B, (c.dur - merge) * 0.3), stag: 0.01, dur: 0.5 })
      }
      if (!small.lines.length) return
      ctx.globalAlpha = E.out2(seg(u, merge + 0.6, merge + 1.4)) * (1 - clamp(c.leave(u) * 4))
      small.lines.forEach((line, i) => type.plain(ctx, line, L.VW / 2, L.VH - (L.wide ? 42 : 90) - (small.lines.length - 1 - i) * small.size * small.lead, { size: small.size, weight: 400, color: c.dim, align: 'center' }))
    }
    return { scene, paint }
  },
}

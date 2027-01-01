// One drop falls, lands, and swims past the headline, which shows through it.
import { clamp, mix, seg, E, spring, ring, kf, hex } from '../../math.mjs'
import { fitText, drawText, textHeight, SEED } from '../stagecraft.mjs'

const landAt = c => (c.first ? (c.beats >= 10 ? 4 : 3) : 2)

export default {
  name: 'One drop', about: 'A drop falls, lands, and swims past your headline', group: 'Open', uses: [], ownSeed: true,
  beats: { default: 12, min: 8, max: 24 },
  fields: [
    { key: 'small', kind: 'text', label: 'Small line', max: 60, default: 'It starts with' },
    { key: 'headline', kind: 'lines', label: 'Headline', max: 60, default: 'one drop.' },
    { key: 'color', kind: 'color', label: 'Drop', default: '' },
  ],
  lead: (p, accents) => (p.color ? hex(p.color) : accents[0]),
  cues(p, c) {
    const land = landAt(c)
    return [
      ...(c.first ? [{ at: 0, do: 'hum', length: land }] : []),
      { at: land, do: 'land' }, { at: land + 0.2, do: 'drone', length: c.beats - land - 1.2 },
      ...[0, 1, 2, 3].map(i => ({ at: land + 1 + i * 0.25, do: 'bell', step: i * 2, gain: 0.1, pan: [-0.5, 0.4, -0.2, 0.6][i] })),
      { at: land + 2.5, do: 'swish', length: c.beats - land - 3.5 },
    ]
  },
  stage({ L, type, view }, p, c) {
    const { B } = c, land = landAt(c) * B, words = land + B * 0.9, top = L.wide ? 1.5 : 1.75, near = L.wide ? 5 : L.D * 0.55, pinch = Math.max(land - 0.5, 0.1)
    const small = fitText(type, p.small, { w: L.VW * 0.8, h: 80, size: L.wide ? 70 : 74, weight: 400, lines: 1 })
    const head = fitText(type, p.headline, { w: L.VW * (L.wide ? 0.78 : 0.86), h: L.VH * (L.wide ? 0.5 : 0.42), size: 330, lead: 0.94, lines: L.wide ? 2 : 4 })
    const block = textHeight(head), y = small.lines.length ? 45 : 0
    // it swims past once the words have arrived, and comes home as the shot ends
    const home = c.last ? c.dur - 0.5 * B : c.dur - 0.05, left = Math.min(words + 0.4, c.dur * 0.55), right = Math.max(left + 0.6, c.last ? c.dur - 1.6 * B : c.gatherAt - 0.1)
    const reach = L.wide ? Math.min(type.width(head.lines[0] || '', head.size) / 270 + 1.2, 5.6) : L.hx * 0.66, low = L.wide ? -0.36 : -1.2 * L.ky
    const pathX = u => kf(u, [[left - 0.55, 0], [left, -reach], [right, reach, E.ioS], [Math.max(home, right + 0.3), 0]])
    const pathY = u => kf(u, [[left - 0.55, 0], [left, low], [right, low], [Math.max(home, right + 0.3), 0]])
    const big = L.wide ? 0.98 : 0.8 * Math.max(L.k, 0.8)

    function scene(u, s) {
      const color = mix(c.lead, c.next, E.io2(c.leave(u)))
      s.wob = 0.012
      s.cam.ap = 0.03
      if (c.first) {
        const cy = (L.wide ? 0.62 : 0.5) * (1 - E.io3(seg(u, land - 0.65, land + 0.05)))
        s.cam.pos = [0, cy, kf(u, [[0, near], [land - 0.1, near * 1.04, E.lin], [land, near * 1.05, E.lin], [land + 1.3, L.D, E.out5]])]
        s.cam.tgt = [0, cy, 0]
        s.glow *= mix(0.35, 1, seg(u, land, land + 0.6))
        s.bg.dots *= seg(u, land, land + 0.2)
      }
      s.cam.focus = s.cam.pos[2] - 0.3
      s.lit = mix(2.4, 1.6, seg(u, land, land + 1))
      if (u < land) {
        if (!c.first) {
          // a drop that arrives from another shot hops before it lands
          const v = u / land, y = 1.5 * L.ky * 4 * v * (1 - v), stretch = 0.5 * (1 - 2 * v) * (v > 0.05 ? 1 : 0)
          s.drop([0, y, 0.3], SEED, color, { tail: [0, y - stretch, 0.3], tailRadius: SEED * 0.7 })
          s.drop([0, 9, 0], 0, color)
        } else if (u < pinch) {
          const g = E.in2(u / pinch), y = mix(top, 1.2, g) + 0.02 * Math.sin(u * 9), r = mix(0.34, 0.56, E.io2(clamp(u / (pinch * 0.87))))
          s.drop([0, y, 0], r, color, { tail: [0, 4.2, 0], tailRadius: mix(0.62, 0.035, E.out3(clamp(u / pinch))) })
          s.drop([0, 4.4, 0], 0.8, color)
        } else {
          const v = u - pinch, y = 1.2 - 4.8 * v * v
          s.drop([0, y, 0], 0.58, color, { tail: [0, y + mix(1.9, 0.75, E.out3(clamp(v / 0.22))), 0], tailRadius: mix(0.05, 0.1, clamp(v * 4)) })
          s.drop([0, 4.4 + v * 1.4, 0], 0.8, color, { tail: [0, 3.6 + v * 3, 0], tailRadius: 0.1 })
        }
      } else {
        const v = u - land, q = ring(v, 2.5, 2.6) * 0.55, g = c.leave(u), r = mix(mix(0.58, big, spring(v, 1.6, 4)), SEED, E.io2(g))
        const x = pathX(u), y = pathY(u) + 0.08 * Math.sin(u * 2.2) * (1 - g), speed = (pathX(u + 0.02) - x) / 0.02
        const squash = Math.abs(q) * 0.9, dir = q > 0 ? [squash, 0] : [0, squash], drag = clamp(speed * 0.035, -0.5, 0.5), z = mix(0.9, 0.3, g), thick = r * (1 - Math.abs(q) * 0.22)
        s.drop([x + (dir[0] + drag) / 2, y + dir[1] / 2, z], thick, color, { tail: [x - (dir[0] + drag) / 2, y - dir[1] / 2, z], tailRadius: thick * (1 - Math.abs(drag) * 0.25), density: mix(0.55, 1, g) })
        s.drop([0, 9, 0], 0, color)
        s.clear = 0.55 * (1 - g)
      }
      s.ripple(0, 0, c.start + land, 1.25)
    }
    function paint(u, s, layers) {
      if (u < words - 0.2) return
      const ctx = layers.begin('type'), out = c.last ? Infinity : c.out - 0.15
      drawText(ctx, type, small, 0, y - block / 2 - 66, { t: u, in: words - 0.15, out, color: c.dim, weight: 400, stag: 0.018 })
      drawText(ctx, type, head, 0, y + (small.lines.length ? 10 : 0), { t: u, in: words, out, color: c.type, stag: 0.045 })
    }
    return { scene, paint }
  },
}

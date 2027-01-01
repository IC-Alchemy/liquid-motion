// A number counts up while a ring of drops fills round it.
import { clamp, mix, E, spring, ring, hash, hex, TAU } from '../../math.mjs'
import { fitText, drawText, spray, textHeight } from '../stagecraft.mjs'
import { figure } from './freeze.mjs'

const COUNT = 12, doneAt = c => Math.max(1, Math.round((c.beats - (c.last ? 1 : 1.5)) * 0.55))
export default {
  name: 'Count up', about: 'A number climbs while a ring of drops fills', group: 'Show', uses: [],
  beats: { default: 8, min: 4, max: 24 },
  fields: [
    { key: 'before', kind: 'text', label: 'Before', max: 6, default: '' },
    { key: 'value', kind: 'number', label: 'Number', min: -999999999, max: 999999999, default: 128 },
    { key: 'after', kind: 'text', label: 'After', max: 8, default: '' },
    { key: 'from', kind: 'number', label: 'Starts from', min: -999999999, max: 999999999, default: 0 },
    { key: 'decimals', kind: 'number', label: 'Decimals', min: 0, max: 3, step: 1, default: 0 },
    { key: 'label', kind: 'lines', label: 'What it counts', max: 60, default: 'voices, all at once' },
    { key: 'color', kind: 'color', label: 'Drops', default: '' },
  ],
  lead: (p, accents) => (p.color ? hex(p.color) : accents[0]),
  cues(p, c) {
    const done = doneAt(c)
    return [{ at: 0, do: 'groove', length: c.beats - 0.5, style: 'half' }, { at: 0, do: 'pad', length: c.beats, gain: 0.9, bright: true }, ...Array.from({ length: COUNT }, (_, i) => ({ at: Math.round(((i + 1) / COUNT) * done * 4) / 4, do: 'plip', step: i, gain: 0.2, pan: Math.sin((i / COUNT) * TAU) * 0.7 })), { at: done, do: 'hit', gain: 0.6 }, { at: done, do: 'sparkle' }]
  },
  stage({ L, type }, p, c) {
    const done = doneAt(c) * c.B, end = p.color ? null : c.accents, widest = [p.from, p.value].map(v => figure(v, p.decimals, p.before) + p.after).sort((a, b) => type.width(b) - type.width(a))[0]
    const rx = L.wide ? 5.3 : L.hx * 0.8, ry = L.wide ? 2.95 : Math.min(L.hx * 0.95, L.hy * 0.72), unit = L.VH / (2 * L.hy), room = rx * 2 * unit * (L.wide ? 0.74 : 0.72), size = Math.min(L.wide ? 380 : 330, room / type.width(widest), ry * unit), about = fitText(type, p.label, { w: room * 0.94, h: ry * unit * 0.5, size: L.wide ? 64 : 62, weight: 400, lines: 3, lead: 1.15 }), tall = size * 0.8 + (about.lines.length ? 40 + textHeight(about) : 0), y = -tall / 2 + size * 0.42
    const progress = u => E.io2(clamp(u / done)), place = a => [Math.sin(a) * rx, Math.cos(a) * ry, 0.35 * Math.sin(a * 2 + 1)]
    function scene(u, s) {
      const g = c.leave(u), k = progress(u), turn = u > done ? (u - done) * 0.12 : 0, after = u - done, jump = after > 0 ? ring(after, 2.2, 3.4) : 0
      for (let i = 0; i < COUNT; i++) {
        // every drop runs round from the top and stops at its own place
        const target = (i + 1) / COUNT, head = Math.min(k, target), born = seg01(k, i / COUNT, target), a = head * TAU + turn, r = (0.36 + 0.1 * hash(i, 4)) * (L.wide ? 1 : 0.8) * clamp(spring(born * 0.6, 1.6, 6)) * (1 + 0.22 * jump), colour = end ? c.accents[i % 5] : c.lead
        const grow = E.out3(clamp(u / 0.5)), q = mix([0, 0, 0.3], place(a), i || k > 0.02 ? grow : 0), back = mix([0, 0, 0.3], place(a - (born < 1 ? 0.13 : 0)), grow), pull = E.io3(clamp(g * 1.2 - (i / COUNT) * 0.2)), spin = pull * 1.4, home = v => { const w = mix(v, [0, 0, 0.3], pull), m = Math.cos(spin), n = Math.sin(spin); return [w[0] * m - w[1] * n, w[0] * n + w[1] * m, w[2]] }
        s.drop(home(q), r * (1 - E.in2(pull) * 0.9), mix(colour, c.next, pull), { tail: home(back), tailRadius: r * 0.6 * (1 - E.in2(pull) * 0.9) })
      }
      spray(s, { u: after, at: [0, 0, 0], count: 8, seed: c.index + 30, color: j => c.accents[j % 5], speed: 1.2 })
      s.orbit({ yaw: mix(-0.16, 0.12, clamp(u / c.dur)), pitch: 0.05, distance: mix(1.02, 0.97, clamp(u / c.dur)) - 0.015 * jump, blur: 0.03 })
      s.k = 0.3
      s.ripple(0, 0, c.start + done, 1.3)
      if (after > 0) s.fx.bloom += 0.2 * Math.exp(-after * 4) * (c.bright ? 0.3 : 1)
    }
    function paint(u, s, layers) {
      const ctx = layers.begin('type'), g = clamp(c.leave(u) * 3.5), k = spring(u - 0.05, 2, 7), after = u - done, pop = 1 + (after > 0 ? 0.05 * ring(after, 2.2, 5) : 0), text = figure(mix(p.from, p.value, progress(u)), p.decimals, p.before) + p.after
      ctx.save()
      ctx.globalAlpha = clamp(u / 0.15) * (1 - g)
      ctx.translate(0, y)
      ctx.scale((0.6 + 0.4 * k) * pop, (0.6 + 0.4 * k) * pop)
      type.plain(ctx, text, 0, 0, { size, color: c.type, align: 'center' })
      ctx.restore()
      drawText(ctx, type, about, 0, y + size * 0.42 + 40 + textHeight(about) / 2, { t: u, in: Math.min(c.B, done * 0.5), out: c.out, color: c.type, weight: 400, stag: 0.014 })
    }
    return { scene, paint }
  },
}
const seg01 = (x, a, b) => clamp((x - a) / (b - a))

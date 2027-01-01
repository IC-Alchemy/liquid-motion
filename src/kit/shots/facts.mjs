// Short claims, each with an icon cast in coloured glass.
import { clamp, mix, E, ring, spring, rot, hash, hex, TAU, add } from '../../math.mjs'
import { deeper, css, fitText, drawText, textHeight } from '../stagecraft.mjs'

const pace = (p, c) => (c.beats - (c.last ? 0 : 1)) / p.items.length
const on = (p, c) => { const s = pace(p, c); return p.items.map((_, i) => Math.round(i * s * 2) / 2) }
export default {
  name: 'Big facts', about: 'Short claims, each with a glass icon', group: 'Show', uses: ['symbol'], icons: p => p.items.map(x => x.icon),
  beats: { default: 8, min: 2, max: 32 },
  suggest: p => Math.min(32, p.items.length * 2 + 2),
  fields: [
    { key: 'items', kind: 'list', label: 'Facts', one: 'fact', least: 1, most: 8, of: [{ key: 'icon', kind: 'icon', label: 'Icon', default: 'Check' }, { key: 'big', kind: 'lines', label: 'Claim', max: 50, default: 'It just works.' }, { key: 'small', kind: 'text', label: 'Small line', max: 70, default: '' }, { key: 'color', kind: 'color', label: 'Colour', default: '' }], default: [{ icon: 'Key', big: 'Your own key.', small: 'OpenRouter, OpenAI or both' }, { icon: 'Phone', big: 'Your own phone.', small: 'No server in between' }, { icon: 'Check', big: 'No subscription.', small: 'Free to start' }] },
  ],
  lead: (p, accents) => (p.items[0].color ? hex(p.items[0].color) : accents[0]),
  best: (p, c) => (Math.floor((p.items.length - 1) / 2) + 0.8) * pace(p, c),
  cues: (p, c) => [...on(p, c).flatMap((at, i) => [{ at, do: 'hit', gain: 0.55 }, { at, do: 'chord', length: Math.min(pace(p, c), 4), step: i }]), { at: 0, do: 'hats', length: c.beats - 1 }],
  stage({ L, type }, p, c) {
    const starts = on(p, c).map(b => b * c.B), items = p.items.map((x, i) => { const color = x.color ? hex(x.color) : c.accents[i % 5]; return { ...x, color, glass: [color, deeper(color)] } }), pos = L.wide ? [-4.15, 0, 0] : [0, L.hy * 0.375, 0], scale = 1.62 * (L.wide ? 1 : Math.max(L.k, 0.7))
    const x = L.wide ? 780 : L.VW / 2, y = L.VH * (L.wide ? 0.5 : 0.655), align = L.wide ? 'left' : 'center', w = L.wide ? L.VW - 880 : L.VW * 0.87
    const set = items.map(it => ({ big: fitText(type, it.big, { w, h: L.VH * (L.wide ? 0.4 : 0.2), size: L.wide ? 148 : 124, lines: 3 }), small: fitText(type, it.small, { w, h: 130, size: L.wide ? 50 : 48, weight: 400, lines: 2, lead: 1.2 }) }))
    const now = u => { let i = starts.length - 1; while (i && starts[i] > u + 1e-6) i--; return { i, v: u - starts[i] } }

    function scene(u, s) {
      const { i, v } = now(u), it = items[i], prev = items[i - 1], g = c.leave(u), k = E.out3(clamp(v / 0.24)), kick = ring(v, 2.4, 5), pull = E.io3(g), at = mix(mix([0, 0, 0.3], pos, i ? 1 : E.out3(clamp(u / 0.3))), [0, 0, 0.3], pull), from = prev ? prev.glass : [c.lead, c.lead], tone = j => mix(mix(from[j], it.glass[j], k), c.next, E.io2(g)), leaving = g > 0
      s.icon = { on: true, pos: add(at, [0, 0.12 * kick * (1 - g), 0]), a: leaving ? it.icon : prev ? prev.icon : 'Drop', b: leaving ? 'Drop' : it.icon, m: leaving ? E.io2(clamp(g * 1.3)) : k, s: mix(scale * (1 + 0.1 * kick) * (i ? 1 : mix(0.5, 1, spring(u + 0.06, 2, 7))), 0.5, pull), rot: rot((-0.42 * kick + 0.3 * Math.sin(u * 1.9 + 1)) * (1 - g), (0.16 * Math.sin(u * 2.3) + 0.1 * kick) * (1 - g), 0.1 * kick * (1 - g)), col: [...tone(0), 1], col2: [...tone(1), 1], fat: 0 }
      for (let j = 0; j < 9; j++) {
        const a = hash(j, i + 3) * TAU, d = 1 + (2.6 + 3.2 * hash(j, i + 9)) * (1 - Math.exp(-v * 3)) * 0.45, back = d - 0.35 * Math.exp(-v * 4), r = (0.08 + 0.15 * hash(j, i)) * (1 - E.in2(clamp(v / 0.8))) * (1 - g), z = (hash(j, 8) - 0.5) * 1.4
        s.drop([at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d, z], r, it.glass[0], { tail: [at[0] + Math.cos(a) * back, at[1] + Math.sin(a) * back, z], tailRadius: r * 0.5 })
      }
      Object.assign(s, { k: 0.3, wob: 0.012 })
      if (!c.bright) Object.assign(s, { lit: 2.1, env: 1.1, glow: 1.1 })
      s.cam.ap = 0.02
      s.cam.pos = [0, 0, L.D * (1 - 0.02 * kick - 0.03 * clamp(u / c.dur))]
      s.ripple(pos[0] * 1.45, pos[1] * 1.45, c.start + starts[i], 1)
    }
    function paint(u, s, layers) {
      const ctx = layers.begin('hud')
      items.forEach((it, i) => {
        const end = i + 1 < items.length ? starts[i + 1] - 0.2 : c.out
        if (u < starts[i] - 0.05 || u > end + 1) return
        const { big, small } = set[i], gap = big.lines.length && small.lines.length ? 34 : 0, tall = textHeight(big) + gap + textHeight(small), top = y - tall / 2, o = { t: u, out: end, align }
        drawText(ctx, type, big, x, top + textHeight(big) / 2, { ...o, in: starts[i], color: c.type, stag: 0.012, dur: 0.34, step: 0.08 })
        drawText(ctx, type, small, x, top + tall - textHeight(small) / 2, { ...o, in: starts[i] + 0.12, color: css(c.bright ? mix(it.color, [0, 0, 0], 0.45) : mix(it.color, [1, 1, 1], 0.15)), weight: 400, stag: 0.004, dur: 0.3, step: 0.05 })
      })
    }
    return { scene, paint }
  },
}

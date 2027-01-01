// The gathered drop bursts into many, with the headline behind them and a name under each.
import { clamp, mix, E, hash, drift, hex, TAU } from '../../math.mjs'
import { fitText, drawText, spray, css, SEED } from '../stagecraft.mjs'
import { people, label } from './swarm.mjs'

const opensAt = () => 2
export default {
  name: 'Burst', about: 'Silence, then everything bursts out at once', group: 'Open', uses: [], hit: true, opensAt,
  beats: { default: 8, min: 4, max: 16 },
  fields: [
    { key: 'headline', kind: 'lines', label: 'Headline', max: 50, default: 'A whole swarm.' },
    { key: 'items', kind: 'list', label: 'Drops', one: 'drop', least: 2, most: 6, of: [{ key: 'name', kind: 'text', label: 'Name', max: 24, default: '' }, { key: 'color', kind: 'color', label: 'Colour', default: '' }], default: [{ name: 'Fast' }, { name: 'Small' }, { name: 'Loud' }, { name: 'Open' }, { name: 'Yours' }] },
  ],
  lead: (p, accents) => people(p.items, accents)[0].rgb,
  gathers: (p, accents) => { const all = people(p.items, accents).map(x => x.rgb); return Array.from({ length: 5 }, (_, i) => all[i % all.length]) },
  cues(p, c) {
    const at = c.first ? opensAt() : 0
    return [
      ...(c.first ? [{ at: 0, do: 'rise', length: at * c.beat }] : []),
      { at, do: 'hit', gain: 1 }, { at, do: 'scatter', count: 24 }, { at, do: 'groove', length: c.beats - at, style: 'half' }, { at, do: 'pad', length: c.beats - at, gain: 1, bright: true },
      ...p.items.map((_, i) => ({ at: Math.min(at + 2 + i * 0.5, c.beats - 1.5), do: 'plip', step: i + 2, gain: 0.3, pan: i ? (i % 2 ? -0.6 : 0.6) : 0 })),
    ]
  },
  stage({ L, type }, p, c) {
    const { B } = c, hit = c.first ? opensAt() * B : 0, crew = people(p.items, c.accents), n = crew.length, head = fitText(type, p.headline, { w: L.VW * 0.84, h: L.VH * (L.wide ? 0.34 : 0.27), size: L.wide ? 214 : 250, lead: 1 })
    // rows above and below the words: the first drop in the middle of the lower one
    const below = n % 2 ? [1, 0, 2, 3, 4, 5].slice(0, Math.ceil(n / 2)).map((_, i) => (i === Math.floor(Math.ceil(n / 2) / 2) ? 0 : i)) : null
    const low = Math.ceil(n / 2), spots = crew.map((_, i) => {
      const bottom = below ? i === 0 || i % 2 === 0 : i % 2 === 0, row = bottom ? low : n - low, order = bottom ? (below ? (i === 0 ? Math.floor(row / 2) : [...Array(row).keys()].filter(k => k !== Math.floor(row / 2))[i / 2 - 1]) : i / 2) : (i - 1) / 2
      const x = row === 1 ? 0 : (order / (row - 1)) * 2 - 1
      return L.wide ? [x * 5.15, bottom ? -2.28 : 2.38, [0.8, 0.4, -0.6, 0.7, -0.3, 0.2][i]] : [x * 2.45 * (L.hx / 3.825), (bottom ? -2.9 : 3.75) * L.ky - (row === 3 && order === 1 ? 1.5 * L.ky : 0), [0.8, 0.4, -0.6, 0.6, -0.3, 0.2][i]]
    })
    const radius = i => (i ? 0.66 : 0.92) * (L.wide ? 1 : Math.max(L.k, 0.72) * 0.94)

    function where(i, u) {
      const v = u - hit, g = E.io3(c.leave(u)), k = E.outX(clamp(v / 1.15)) * 0.86 + 0.14 * E.io2(clamp(v / 3)), j = hash(i, 3) * 9
      const wander = [drift(u * 0.9, j) * 0.16, drift(u * 0.8, j + 4) * 0.15, drift(u * 0.7, j + 8) * 0.22], p = spots[i].map((x, a) => (x + wander[a]) * k)
      return { p: mix(p, [0, 0, 0.3], g), r: radius(i) * mix(1, 0.34, g) * (1 - E.in3(clamp((g - 0.8) / 0.2))) }
    }
    function scene(u, s) {
      const v = u - hit
      if (v < 0) { s.cam.pos = [0, 0, L.D * mix(0.95, 0.72, E.io3(u / hit))]; return }
      crew.forEach((who, i) => { const now = where(i, u), then = where(i, Math.max(u - 0.05, hit)); s.drop(now.p, now.r, who.rgb, { tail: mix(now.p, then.p, v < 1 ? 0.9 : 0), tailRadius: now.r * (v < 1 ? 0.72 : 1) }) })
      spray(s, { u: v, at: [0, 0, 0], count: 20, seed: c.index + 1, speed: L.wide ? 1.1 : 0.9, flat: L.wide ? 0.7 : 1.5, color: j => crew[j % n].rgb, size: 1.15 })
      const shake = Math.exp(-v * 6) * 0.22
      s.orbit({ yaw: 0.05 * E.io2(clamp(v / 3.5)), pitch: 0.04 * E.io2(clamp(v / 3.5)), distance: v < 0.9 ? mix(0.78, 1.03, E.outX(v / 0.9)) : mix(1.03, 1, E.io3(clamp((v - 0.9) / 2))), target: [shake * Math.sin(v * 71), shake * Math.cos(v * 83), 0], blur: 0.03 })
      s.k = mix(0.62, 0.32, clamp((v - 0.1) / 0.9))
      s.wob = 0.018 + 0.05 * Math.exp(-v * 3)
      s.flash(c.start + hit, 0.9, [0.75, 0.93, 1])
      s.ripple(0, 0, c.start + hit, 1.6)
      s.fx.ca = 0.01 + 0.05 * Math.exp(-v * 4)
      s.fx.bloom += 0.25 * Math.exp(-v * 3) * (c.bright ? 0.3 : 1)
    }
    function paint(u, s, layers) {
      if (u < hit) return
      drawText(layers.begin('type'), type, head, 0, L.wide ? 0 : -L.VH * 0.02, { t: u, in: hit + 0.12, out: c.out, color: c.type, stag: 0.03 })
      if (!crew.some(x => x.name)) return
      const hud = layers.begin('hud')
      crew.forEach((who, i) => { const now = where(i, u), on = clamp((u - Math.min(hit + (2 + i * 0.5) * B, c.dur - 1.6 * B)) / 0.32); label(hud, type, s, now, who.name, { on, gone: clamp(c.leave(u) * 4), L, color: c.type, bright: c.bright }) })
    }
    return { scene, paint }
  },
}

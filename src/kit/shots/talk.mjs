// Drops pass liquid to each other and say things. For teams, agents, devices, parts of a product.
import { clamp, mix, E, kf } from '../../math.mjs'
import { fitText, drawText, css, typeOn } from '../stagecraft.mjs'
import { people, makeSwarm, ringOf, chatter, label, bubble } from './swarm.mjs'

/** Spoken lines take every fourth landing and decide who is talking. */
function plan(p, c) {
  const n = p.items.length, list = chatter(n, { from: 2, to: c.beats - (c.last ? 1 : 2), beat: c.beat, seed: c.index + 5 }), said = p.says.filter(x => x.text)
  const gap = Math.max(2, Math.floor((list.length - 1) / Math.max(said.length, 1)))
  said.forEach((line, i) => { const m = list[1 + i * gap]; if (!m) return; const from = Math.round(line.who) - 1; if (from >= 0 && from < n) { m.from = from; if (m.to === from) m.to = (from + 1) % n } m.say = line.text })
  return list
}
export default {
  name: 'Conversation', about: 'Drops pass ideas to each other and speak', group: 'Tell', uses: [],
  beats: { default: 12, min: 6, max: 24 },
  fields: [
    { key: 'headline', kind: 'lines', label: 'Headline', max: 60, default: 'They talk\nit through.' },
    { key: 'items', kind: 'list', label: 'Who', one: 'drop', least: 2, most: 6, of: [{ key: 'name', kind: 'text', label: 'Name', max: 24, default: '' }, { key: 'color', kind: 'color', label: 'Colour', default: '' }], default: [{ name: 'Lead' }, { name: 'Researcher' }, { name: 'Designer' }, { name: 'Builder' }, { name: 'Reviewer' }] },
    { key: 'says', kind: 'list', label: 'What they say', one: 'line', least: 0, most: 6, of: [{ key: 'who', kind: 'number', label: 'Said by number', min: 1, max: 6, step: 1, default: 1 }, { key: 'text', kind: 'text', label: 'Words', max: 44, default: '' }], default: [{ who: 2, text: '18 g in, 300 g out' }, { who: 3, text: 'Fill the ring as it pours' }, { who: 4, text: 'Fixed. Look again?' }] },
    { key: 'side', kind: 'choice', label: 'Headline goes', options: [['right', 'Right'], ['left', 'Left']], default: 'right' },
  ],
  lead: (p, accents) => people(p.items, accents)[0].rgb,
  cues: (p, c) => [
    { at: 0, do: 'groove', length: c.beats - 0.5, style: 'half' }, { at: 0, do: 'pad', length: c.beats, gain: 0.8 },
    ...plan(p, c).flatMap(m => [{ at: m.beatAt, do: 'pluck', step: m.to * 2, gain: 0.27, pan: m.to ? (m.to % 2 ? -0.6 : 0.55) : 0 }, { at: m.beatAt, do: 'plip', step: m.to * 2 + 5, gain: 0.17, pan: m.to ? (m.to % 2 ? -0.6 : 0.55) : 0 }]),
  ],
  stage({ L, type }, p, c) {
    const crew = people(p.items, c.accents), messages = plan(p, c), right = p.side === 'right' ? 1 : -1, n = crew.length
    const spots = ringOf(n, L.wide ? { at: [p.headline.trim() ? -3.05 * right : 0, 0], D: L.D, rx: p.headline.trim() ? 2.35 : 4.4, ry: 2 } : { at: [0, -1.55 * L.ky], D: L.D, rx: 2.35 * (L.hx / 3.825), ry: 2.45 * L.ky })
    const swarm = makeSwarm({ crew, messages, L, spots }), side = L.wide ? 0.38 : 0.86
    const head = fitText(type, p.headline, { w: L.VW * side, h: L.VH * (L.wide ? 0.5 : 0.17), size: L.wide ? 138 : 132, lead: 1.09 }), x = L.wide ? (right > 0 ? 1150 / 1920 : 132 / 1920) * L.VW : 86, y = L.wide ? L.VH / 2 : Math.max(L.VH * 0.16, 130)

    function scene(u, s) {
      const g = c.leave(u), lean = [0.42, -0.06].map(v => v * right), end = c.dur
      swarm.draw(s, u, g)
      s.orbit({ yaw: kf(u, [[0, 0], [Math.min(1.3, end * 0.25), lean[0] * 0.7], [end * 0.85, lean[1]]]), pitch: kf(u, [[0, 0], [Math.min(1.3, end * 0.25), -0.1], [end * 0.85, 0.1]]), distance: kf(u, [[0, 1], [end * 0.8, 0.94]]), blur: mix(0.03, L.wide ? 0.11 : 0.13, E.io2(clamp(u / 1.5))) })
      s.k = 0.32
      s.wob = 0.018
      for (const m of messages) if (u > m.land && u < m.land + 1.3) { const { p } = swarm.where(m.to, u); s.ripple(p[0] * 1.4, p[1] * 1.4, c.start + m.land, 0.34) }
    }
    function paint(u, s, layers) {
      const ctx = layers.begin('hud'), gone = clamp(c.leave(u) * 4)
      drawText(ctx, type, head, x, y, { t: u, in: 0.1, out: c.out, color: c.type, align: 'left', stag: 0.02, dur: 0.45 })
      crew.forEach((who, i) => label(ctx, type, s, swarm.where(i, u), who.name, { on: (u - 0.35 - i * 0.12) / 0.32, gone, L, color: c.type, bright: c.bright }))
      const spoken = messages.filter(m => m.say)
      spoken.forEach((m, i) => { const color = crew[m.from].rgb, life = Math.min(1.7, (spoken[i + 1]?.land ?? Infinity) - m.land - 0.1); bubble(ctx, type, s, swarm.where(m.from, u), m.say, { u: u - m.land + 0.55, life, color: css(color), ink: typeOn(color), L, gone }) })
    }
    return { scene, paint }
  },
}

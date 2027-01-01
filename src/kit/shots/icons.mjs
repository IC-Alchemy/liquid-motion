// One icon, one word, one colour on every beat. The glass turns from each into the next.
import { clamp, mix, E, ring, spring, rot, hash, hex, linear, TAU, add } from '../../math.mjs'
import { glassOn, typeOn, css, dress } from '../stagecraft.mjs'

const pace = (p, c) => Math.min(Number(p.pace), (c.beats - 1) / p.items.length)
export default {
  name: 'Icons on the beat', about: 'A new icon, word and colour on every beat', group: 'Show', uses: ['symbol'], icons: p => p.items.map(x => x.icon),
  beats: { default: 6, min: 3, max: 32 },
  suggest: p => Math.min(32, Math.ceil((p.items.length * Number(p.pace) + 1) / 2) * 2),
  fields: [
    { key: 'items', kind: 'list', label: 'Icons', one: 'icon', least: 1, most: 12, of: [{ key: 'icon', kind: 'icon', label: 'Icon', default: 'Star' }, { key: 'word', kind: 'text', label: 'Words', max: 28, default: 'Something good' }, { key: 'color', kind: 'color', label: 'Background', default: '' }], default: [{ icon: 'Chat', word: 'Chat' }, { icon: 'Search', word: 'Web search' }, { icon: 'Terminal', word: 'Linux sandbox' }, { icon: 'File', word: 'Your files' }, { icon: 'Branch', word: 'GitHub' }, { icon: 'Replies', word: 'Compare replies' }, { icon: 'Mic', word: 'Voice' }, { icon: 'Apps', word: 'Mini apps' }] },
    { key: 'pace', kind: 'choice', label: 'New icon every', options: [['0.5', 'Half beat'], ['1', 'Beat'], ['2', 'Two beats']], default: '0.5' },
  ],
  lead: (p, accents) => glassOn(p.items[0].color ? hex(p.items[0].color) : accents[1])[0],
  best: (p, c) => (Math.floor((p.items.length - 1) / 2) + 0.8) * pace(p, c),
  cues(p, c) {
    const step = pace(p, c)
    return [{ at: 0, do: 'hit', gain: 0.8 }, { at: 0, do: 'groove', length: c.beats - 1, style: 'full' }, { at: 0, do: 'pad', length: c.beats, gain: 0.7, bright: true }, ...p.items.map((_, i) => ({ at: i * step, do: 'stab', step: i, pan: i % 2 ? -0.4 : 0.4 }))]
  },
  stage({ L, type }, p, c) {
    const step = pace(p, c) * c.B, items = p.items.map((x, i) => { const color = x.color ? hex(x.color) : c.accents[(i + 1) % 5]; return { ...x, color, glass: glassOn(color), light: linear(color), ink: typeOn(color) } }), pos = L.wide ? [-4.15, 0, 0] : [0, L.hy * 0.375, 0]
    const scale = 1.85 * (L.wide ? 1 : Math.max(L.k, 0.7)), now = u => { const i = clamp(Math.floor(u / step + 1e-6), 0, items.length - 1); return { i, v: u - i * step } }
    const x = L.wide ? 780 : L.VW / 2, y = L.VH * (L.wide ? 0.504 : 0.635), roll = L.wide ? 330 : Math.min(260, L.VH * 0.16), sizes = items.map(it => Math.min(L.wide ? 168 : 128, (L.wide ? L.VW - 890 : L.VW * 0.87) / Math.max(type.width(it.word, 1), 0.1)))

    function scene(u, s) {
      const { i, v } = now(u), it = items[i], prev = items[i - 1], g = c.leave(u), k = E.out3(clamp(v / Math.min(0.24, step * 0.6))), kick = ring(v, 2.4, 5), pull = E.io3(g), at = mix(mix([0, 0, 0.3], pos, i ? 1 : E.out3(clamp(u / 0.3))), [0, 0, 0.3], pull)
      dress(s, mix(it.light, c.ground, E.io2(g)))
      s.stage(prev ? prev.light : c.ground, it.light, { x: pos[0] * (i ? 1.45 : 0), y: pos[1] * (i ? 1.45 : 0), radius: 26 * E.out2(clamp(v / 0.34)), dots: 0 })
      if (g > 0) s.stage(it.light, c.ground, { x: 0, y: 0, radius: 26 * E.in2(clamp(g * 1.1)), dots: c.bright ? 0 : g })
      const from = prev ? prev.glass : [c.lead, c.lead], tone = j => mix(mix(from[j], it.glass[j], k), c.next, E.io2(g))
      const leaving = g > 0
      s.icon = { on: true, pos: add(at, [0, 0.12 * kick * (1 - g), 0]), a: leaving ? it.icon : prev ? prev.icon : 'Drop', b: leaving ? 'Drop' : it.icon, m: leaving ? E.io2(clamp(g * 1.3)) : k, s: mix(scale * (1 + 0.1 * kick) * (i ? 1 : mix(0.5, 1, spring(u + 0.06, 2, 7))), 0.5, pull), rot: rot((-0.42 * kick + 0.3 * Math.sin(u * 1.9 + 1)) * (1 - g), (0.16 * Math.sin(u * 2.3) + 0.1 * kick) * (1 - g), 0.1 * kick * (1 - g)), col: [...tone(0), 1], col2: [...tone(1), 1], fat: 0 }
      for (let j = 0; j < 9; j++) {
        const a = hash(j, i + 3) * TAU, fast = 2.6 + 3.2 * hash(j, i + 9), r = (0.08 + 0.15 * hash(j, i)) * (1 - E.in2(clamp(v / Math.min(step * 0.92, 0.8)))) * (1 - g), d = 1 + fast * (1 - Math.exp(-v * 3)) * 0.45, back = d - 0.35 * Math.exp(-v * 4), z = (hash(j, 8) - 0.5) * 1.4
        s.drop([at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d, z], r, it.glass[0], { tail: [at[0] + Math.cos(a) * back, at[1] + Math.sin(a) * back, z], tailRadius: r * 0.5 })
      }
      s.k = 0.3
      s.wob = 0.012
      s.cam.ap = 0.02
      s.cam.pos = [0, 0, L.D * (1 - 0.02 * kick)]
    }
    function paint(u, s, layers) {
      const g = c.leave(u), fade = 1 - clamp(g * 4)
      if (!fade) return
      const { i, v } = now(u), ctx = layers.begin('hud'), put = q => roll * (1 - E.out5(clamp(q / Math.min(0.3, step * 0.75)))), speed = put(v + 1 / 60) - put(v)
      ctx.save()
      ctx.beginPath(); ctx.rect(0, y - roll * 0.62, L.VW, roll * 1.24); ctx.clip()
      // the word rolls like a counter, drawn a few times over while it is fast
      const word = (n, dy) => { const many = Math.abs(speed) > 6 ? 7 : 1; for (let j = 0; j < many; j++) { ctx.globalAlpha = (fade / many) * (many > 1 ? 1.35 : 1); type.plain(ctx, items[n].word, x, y + dy + speed * 1.1 * (j / Math.max(many - 1, 1) - 0.5), { size: sizes[n], color: items[i].ink, align: L.wide ? 'left' : 'center' }) } }
      word(i, put(v))
      if (i) word(i - 1, put(v) - roll)
      ctx.restore()
      if (items.length < 2) return
      // which of them we are on
      const on = k => (k === i ? E.out3(clamp(v / 0.2)) : k === i - 1 ? 1 - E.out3(clamp(v / 0.2)) : 0)
      let a = L.wide ? x + 6 : x - (items.length * 34 + 24) / 2
      items.forEach((_, k) => { const w = 14 + 44 * on(k); ctx.globalAlpha = (0.35 + 0.65 * on(k)) * fade; ctx.fillStyle = items[i].ink; ctx.beginPath(); ctx.roundRect(a, L.VH * (L.wide ? 0.835 : 0.755), w, 14, 7); ctx.fill(); a += w + 20 })
    }
    return { scene, paint }
  },
}

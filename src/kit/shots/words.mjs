// Words that fill the frame, one thought at a time, with a clear drop that knocks each into the next.
import { clamp, mix, seg, E, ring, hex } from '../../math.mjs'
import { fitText, drawText, SEED } from '../stagecraft.mjs'

const linesOf = p => { const all = p.lines.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 12); return all.length ? all : [' '] }
const pace = (p, c) => Math.min(Number(p.pace), (c.beats - (c.last ? 0 : 1)) / linesOf(p).length)
export default {
  name: 'Big words', about: 'Words fill the frame, one thought at a time', group: 'Tell', uses: [], ownSeed: true,
  beats: { default: 8, min: 2, max: 32 },
  suggest: p => Math.min(32, Math.ceil((linesOf(p).length * Number(p.pace) + 1) / 2) * 2),
  fields: [
    { key: 'lines', kind: 'lines', label: 'Words, one thought per line', max: 300, default: 'Small drops\nmake waves.\nMake yours.' },
    { key: 'pace', kind: 'choice', label: 'New line every', options: [['1', 'Beat'], ['2', 'Two beats'], ['4', 'Four beats']], default: '2' },
    { key: 'color', kind: 'color', label: 'Drop', default: '' },
  ],
  lead: (p, accents) => (p.color ? hex(p.color) : accents[0]),
  best: (p, c) => (Math.floor((linesOf(p).length - 1) / 2) + 0.8) * pace(p, c),
  cues(p, c) {
    const step = pace(p, c)
    return [{ at: 0, do: 'groove', length: c.beats - 1, style: 'half' }, { at: 0, do: 'pad', length: c.beats, gain: 0.8 }, ...linesOf(p).flatMap((_, i) => [{ at: i * step, do: 'land', gain: 0.6, step: i }, { at: i * step, do: 'pluck', step: i * 2, gain: 0.3 }])]
  },
  stage({ L, type }, p, c) {
    const step = pace(p, c) * c.B, lines = linesOf(p), set = lines.map(text => fitText(type, text, { w: L.VW * 0.88, h: L.VH * (L.wide ? 0.72 : 0.5), size: L.wide ? 380 : 340, lead: 0.96, lines: L.wide ? 2 : 4 })), reach = L.hx * 0.72, r = L.wide ? 0.98 : 0.84 * Math.max(L.k, 0.8)
    // it lands on a new side with every thought, and rolls slowly across in between
    const spot = (i, v) => { const from = i % 2 ? 1 : -1, k = clamp(v / step); return [mix(from * reach, from * reach * 0.1, E.ioS(k)), (i % 3 - 1) * 0.5 * (L.wide ? 1 : L.ky * 1.6) - 0.15, 0.9] }
    function scene(u, s) {
      const i = clamp(Math.floor(u / step + 1e-6), 0, lines.length - 1), v = u - i * step, g = c.leave(u), into = E.out5(clamp(v / 0.34)), from = i ? spot(i - 1, step) : c.first ? [0, L.hy + 1.5, 0.9] : [0, 0, 0.3]
      const at = w => mix(from, spot(i, v), E.out5(clamp((v - w) / 0.34))), q = ring(v - 0.1, 2.5, 3.4) * (v > 0.1 ? 0.5 : 0), here = mix(at(0), [0, 0, 0.3], E.io3(g)), back = mix(at(0.05), [0, 0, 0.3], E.io3(g)), size = mix(mix(i ? r : SEED, r, into), SEED, E.io2(g)), flat = Math.abs(q) * 0.9
      const tail = [back[0] + (q > 0 ? flat : 0), back[1] + (q > 0 ? 0 : flat), back[2]]
      s.drop(here, size * (1 - Math.abs(q) * 0.18), mix(c.lead, c.next, E.io2(g)), { tail, tailRadius: size * (1 - Math.abs(q) * 0.18), density: mix(c.first || i ? 0.55 : mix(1, 0.55, into), 1, g) })
      s.clear = 0.55 * (1 - g)
      s.wob = 0.012
      s.cam.pos = [0, 0, L.D * (1 - 0.03 * clamp(u / c.dur) - 0.015 * ring(v, 2.4, 5))]
      s.cam.focus = s.cam.pos[2] - 0.3
      s.cam.ap = 0.03
      for (let k = 0; k <= i; k++) { const [x, y] = spot(k, 0); s.ripple(x * 1.3, y * 1.3, c.start + k * step + 0.08, 0.8) }
    }
    function paint(u, s, layers) {
      const ctx = layers.begin('type')
      set.forEach((block, i) => { const from = i * step, out = i + 1 < set.length ? from + step - 0.16 : c.out; if (u >= from - 0.05 && u < out + 1) drawText(ctx, type, block, 0, 0, { t: u, in: from, out, color: c.type, stag: Math.min(0.03, (step * 0.3) / Math.max(lines[i].length, 1)), dur: 0.42, step: 0.05 }) })
    }
    return { scene, paint }
  },
}

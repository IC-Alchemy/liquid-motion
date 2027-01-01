// A photo or screenshot on the back wall, with a clear drop swimming over it like a lens.
import { clamp, mix, seg, E, spring, kf, hex } from '../../math.mjs'
import { fitText, drawText, textHeight, css, SEED } from '../stagecraft.mjs'

export default {
  name: 'Picture', about: 'A photo or screenshot with a drop gliding over it', group: 'Show', uses: [], ownSeed: true,
  beats: { default: 8, min: 4, max: 24 },
  fields: [
    { key: 'image', kind: 'image', label: 'Picture' },
    { key: 'headline', kind: 'lines', label: 'Headline', max: 60, default: 'See it up close.' },
    { key: 'small', kind: 'lines', label: 'Small line', max: 90, default: '' },
    { key: 'fill', kind: 'choice', label: 'Picture size', options: [['card', 'Beside the words'], ['full', 'Fills the frame']], default: 'card' },
  ],
  lead: (p, accents) => accents[0],
  cues: (p, c) => [{ at: 0, do: 'groove', length: c.beats - 1, style: 'half' }, { at: 0, do: 'pad', length: c.beats, gain: 0.9 }, { at: 0, do: 'puff' }, { at: 1, do: 'sparkle' }, { at: 1.5, do: 'swish', length: c.beats - 3 }],
  stage({ L, type }, p, c) {
    const full = p.fill === 'full', image = () => c.picture(p.image), words = p.headline.trim() || p.small.trim()
    const box = full ? { w: L.VW * 1.1, h: L.VH * 1.1, x: 0, y: 0 } : L.wide ? (words ? { w: L.VW * 0.5, h: L.VH * 0.76, x: L.VW * 0.2, y: 0 } : { w: L.VW * 0.8, h: L.VH * 0.8, x: 0, y: 0 }) : { w: L.VW * 0.86, h: L.VH * (words ? 0.54 : 0.74), x: 0, y: words ? L.VH * 0.1 : 0 }
    const side = L.wide && !full ? 0.31 : 0.84, head = fitText(type, p.headline, { w: L.VW * side, h: L.VH * (L.wide ? (full ? 0.24 : 0.5) : 0.15), size: L.wide ? 124 : 116, lines: L.wide && !full ? 4 : 2 }), small = fitText(type, p.small, { w: L.VW * side, h: L.VH * 0.14, size: L.wide ? 42 : 46, weight: 400, lines: 4, lead: 1.25 })
    const gap = head.lines.length && small.lines.length ? 32 : 0, tall = textHeight(head) + gap + textHeight(small), x = full || !L.wide ? L.VW / 2 : L.VW * 0.07, top = full ? L.VH * 0.92 - tall : L.wide ? (L.VH - tall) / 2 : Math.max(L.VH * 0.17 - tall / 2, 84), align = full || !L.wide ? 'center' : 'left', unit = L.VH / (2 * L.hy)
    // where the picture really is once it has kept its shape
    const frame = () => { const pic = image(), shape = pic ? pic.width / pic.height : box.w / box.h, k = full ? Math.max(box.w / shape, box.h) : Math.min(box.w / shape, box.h); return { w: k * shape, h: k, x: box.x, y: box.y } }
    const leaves = c.last ? c.dur - 1.2 : c.gatherAt
    function scene(u, s) {
      const f = frame(), g = c.leave(u), cx = f.x / unit, cy = -f.y / unit, rx = Math.min(f.w, full ? L.VW * 0.9 : f.w) / unit / 2, ry = Math.min(f.h, L.VH * 0.9) / unit / 2, go = clamp((u - 0.5) / Math.max(leaves - 0.5, 1)), a = -2.5 + go * 4.6, path = [cx + Math.cos(a) * rx * 0.72, cy + Math.sin(a) * ry * 0.5, 0.9]
      const start = c.first ? [0, L.hy + 1.5, 0.9] : [0, 0, 0.3], at = mix(mix(start, path, E.io3(seg(u, 0.05, 0.9))), [0, 0, 0.3], E.io3(g)), size = mix(mix(SEED, L.wide ? 1.08 : 0.9 * Math.max(L.k, 0.8), E.io3(seg(u, 0.1, 0.9))), SEED, E.io2(g))
      s.drop(at, size, mix(c.lead, c.next, E.io2(g)), { tail: [at[0] + 0.12 * Math.sin(u * 2), at[1] + 0.1 * Math.cos(u * 2.3), at[2]], density: mix(mix(1, 0.12, seg(u, 0.2, 0.9)), 1, g) })
      for (let i = 0; i < 3; i++) { const w = a - 0.5 - i * 0.28, q = [cx + Math.cos(w) * rx * 0.72, cy + Math.sin(w) * ry * 0.5 - 0.1 * i, 0.9 - i * 0.2]; s.drop(mix(q, at, g), (0.2 - i * 0.045) * seg(u, 0.9, 1.5) * (1 - g), c.accents[(i + 1) % 5]) }
      const glass = seg(u, 0.2, 0.9) * (1 - g)
      s.clear = glass
      s.lit = mix(s.lit, 0.25, glass)
      s.wob = 0.014
      s.type.goo = 0
      s.type.gain = 1
      s.orbit({ yaw: mix(-0.09, 0.09, clamp(u / c.dur)) * (full ? 0.5 : 1), pitch: 0.03 * Math.sin(u * 0.6), distance: mix(1.02, 0.95, E.ioS(clamp(u / c.dur))), blur: 0.02 })
      s.ripple(cx, cy, c.start + c.B, 0.8)
    }
    function paint(u, s, layers) {
      const ctx = layers.begin('type'), f = frame(), k = spring(u - 0.05, 1.1, 5), pic = image(), gone = E.in2(seg(c.leave(u), 0, 0.45))
      ctx.globalAlpha = clamp(u / 0.25) * (1 - gone)
      ctx.translate(f.x, f.y + 90 * (1 - k) + 60 * gone)
      const zoom = (full ? 1.08 - 0.08 * clamp(k) : 0.86 + 0.14 * k) * (1 - 0.1 * gone)
      ctx.scale(zoom, zoom)
      if (!full) { ctx.beginPath(); ctx.roundRect(-f.w / 2, -f.h / 2, f.w, f.h, 44); ctx.clip() }
      if (pic) ctx.drawImage(pic, -f.w / 2, -f.h / 2, f.w, f.h)
      else {
        // no picture yet: three bands of the film's own colours
        const g = ctx.createLinearGradient(-f.w / 2, -f.h / 2, f.w / 2, f.h / 2)
        ;[1, 2, 3].forEach((n, i) => g.addColorStop(i / 2, css(mix(c.accents[n], [0, 0, 0], 0.25))))
        ctx.fillStyle = g
        ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h)
        type.plain(ctx, 'Add a picture', 0, 0, { size: 64, color: '#FFFFFF', align: 'center' })
      }
      if (!words) return
      const hud = layers.begin('hud'), o = { t: u, out: c.out, align, color: full ? '#F2F4F8' : c.type }
      if (full) { hud.globalAlpha = clamp(u / 0.5) * (1 - gone); const g = hud.createLinearGradient(0, top - 190, 0, L.VH); g.addColorStop(0, 'rgba(6,7,10,0)'); g.addColorStop(0.6, 'rgba(6,7,10,.72)'); g.addColorStop(1, 'rgba(6,7,10,.86)'); hud.fillStyle = g; hud.fillRect(0, top - 190, L.VW, L.VH - top + 190); hud.globalAlpha = 1 }
      drawText(hud, type, head, x, top + textHeight(head) / 2, { ...o, in: 0.35, stag: 0.02, dur: 0.45 })
      drawText(hud, type, small, x, top + tall - textHeight(small) / 2, { ...o, in: 0.7, weight: 400, stag: 0.006, dur: 0.4, color: full ? '#D5DAE6' : c.dim })
    }
    return { scene, paint }
  },
}

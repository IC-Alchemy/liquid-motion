// A glass pill that somebody types into, one key at a time, and sends.
import { clamp, mix, seg, E, spring, kf, rot, hex } from '../../math.mjs'
import { SEED, css, typeOn, brightness, fitText, drawText } from '../stagecraft.mjs'

const TYPE_FROM = 1
/** Keys fall on a grid of the beat, as slowly as the shot has room for. */
function keysOf(p, beats) {
  const chars = [...p.text], room = Math.max(beats - TYPE_FROM - 2.6, 1), step = [0.25, 0.125, 0.0625].find(s => chars.length * s <= room) ?? room / chars.length
  return { chars, step, done: TYPE_FROM + chars.length * step }
}
const sendAt = (p, beats) => Math.min(Math.ceil(keysOf(p, beats).done * 2 + 0.5) / 2, beats - 1.5)

export default {
  name: 'Typed prompt', about: 'Words typed into a glass pill, then sent', group: 'Tell', uses: ['pill'], icons: p => [p.icon],
  beats: { default: 12, min: 6, max: 24 },
  suggest: p => Math.min(24, Math.max(6, Math.ceil((TYPE_FROM + [...p.text].length * 0.25 + 3) / 2) * 2)),
  fields: [
    { key: 'text', kind: 'text', label: 'Typed words', max: 60, default: 'Build a pour-over timer' },
    { key: 'hint', kind: 'text', label: 'Hint before typing', max: 40, default: 'Ask for anything' },
    { key: 'headline', kind: 'text', label: 'Headline above', max: 60, default: '' },
    { key: 'icon', kind: 'icon', label: 'Button', default: 'Send' },
    { key: 'close', kind: 'toggle', label: 'Move in close while typing', default: true },
  ],
  cues(p, c) {
    const { chars, step } = keysOf(p, c.beats), send = sendAt(p, c.beats)
    return [
      { at: 0, do: 'plip', step: -4, gain: 0.35, soft: true }, { at: 0, do: 'puff' },
      ...chars.map((ch, i) => ({ at: TYPE_FROM + i * step, do: 'key', space: ch === ' ', k: i / Math.max(chars.length - 1, 1), i })),
      { at: 0, do: 'groove', length: c.beats - 1, style: 'pulse' },
      { at: send, do: 'plip', step: 7, gain: 0.5 }, { at: send + 0.12, do: 'plip', step: 4, gain: 0.35 },
    ]
  },
  stage({ L, type, icon }, p, c) {
    const { B } = c, { chars, step, done } = keysOf(p, c.beats), send = sendAt(p, c.beats) * B, full = L.wide ? 4.75 : Math.min(3.45, L.hx - 0.35), high = L.wide ? 0.6 : 0.52
    const width = full * 2 + 2 * high - 0.3, size = Math.min(L.wide ? 100 : 122, 1500 / Math.max(type.width(p.text || p.hint, 1, 400), 1)), starts = TYPE_FROM * B, ends = done * B
    const glass = mix(c.accents[0], [0.16, 0.26, 0.46], c.bright ? 0.6 : 0.72).map(v => v * (c.bright ? 0.55 : 1)), key = css(c.accents[0]), bar = css(brightness(c.accents[0]) < 0.3 ? mix(c.accents[0], [1, 1, 1], 0.6) : c.accents[0]), at = n => 120 + (n ? type.width(chars.slice(0, n).join(''), size, 400) : 0)
    const sceneX = px => (px / 1920 - 0.5) * width, close = p.close && ends - starts > 1.4
    const head = fitText(type, p.headline, { w: L.VW * 0.86, h: L.VH * 0.2, size: L.wide ? 120 : 108 })

    function scene(u, s) {
      const shut = c.leave(u), k = spring(u, 1.5, 6.2) * (1 - E.io3(shut)), open = clamp(k), tap = seg(u, send, send + 0.1) * (1 - seg(u, send + 0.1, send + 0.3))
      const macro = close ? E.io3(seg(u, starts * 0.3, starts * 0.3 + 0.7)) * (1 - E.io3(seg(u, ends - 0.25, ends + 0.55))) : 0
      const cx = kf(u, [[starts, sceneX(at(0)) * 0.72], [Math.max(ends - 0.2, starts + 0.1), Math.min(sceneX(at(chars.length)), full * 0.5), E.ioS]]) * macro
      s.cam.tgt = [cx, 0.02, 0.3]
      s.cam.pos = [cx * 0.82 - (L.wide ? 1 : 0.5) * macro, -(L.wide ? 0.75 : 0.5) * macro, L.D - 0.5 * seg(u, 0, c.dur) - L.D * (L.wide ? 0.52 : 0.43) * macro]
      s.cam.focus = Math.hypot(...s.cam.pos.map((v, i) => v - s.cam.tgt[i])) - 0.2
      s.cam.ap = mix(0.03, 0.085, macro)
      Object.assign(s, { wob: 0.012, lit: 1.5, k: 0.42 })
      s.box = { on: shut < 0.96, pos: [0, 0, 0.3], size: [Math.max(full * k - 0.02, 0.001), Math.max(0.12 * k, 0.001), 0.02 * open], r: mix(SEED * (1 - 0.5 * shut), high - 0.12, open) - 0.05 * tap, rot: rot(0, 0.03 * Math.sin(u)), col: [...mix(mix(c.lead, c.next, shut), glass, clamp(k * 1.2)), clamp((k - 0.7) / 0.25)], tex: [width, (width * 280) / 1920] }
      s.ripple(0, 0, c.start + send, 0.55)
    }
    function paint(u, s, layers) {
      if (head.lines.length) drawText(layers.begin('hud'), type, head, L.VW / 2, L.VH * (L.wide ? 0.2 : 0.24), { t: u, in: 0.3, out: c.out, color: c.type, stag: 0.016 })
      if (!s.box.on) return
      const ctx = layers.begin('pill'), n = chars.filter((_, i) => (TYPE_FROM + i * step) * B <= u).length
      ctx.globalAlpha = 1 - seg(c.leave(u), 0, 0.3)
      if (!n) type.plain(ctx, p.hint, 120, 146, { size: Math.min(L.wide ? 100 : 122, 1500 / type.width(p.hint || ' ', 1, 400)), weight: 400, color: '#AEB9CC' })
      type.plain(ctx, chars.slice(0, n).join(''), 120, 146, { size, weight: 400, color: '#F2F4F8' })
      if ((n && u < ends) || Math.floor((u / B) * 2) % 2 === 0) { ctx.fillStyle = bar; ctx.fillRect(at(n) + 8, 84, 7, 118) }
      const press = seg(u, send, send + 0.07) * (1 - seg(u, send + 0.1, send + 0.25)), grow = (0.75 + 0.25 * spring(u - ends, 2.4, 8)) * (1 - 0.14 * press)
      ctx.fillStyle = n ? key : css(mix(c.accents[0], [0, 0, 0], 0.68))
      ctx.beginPath()
      ctx.arc(1770, 140, 96 * grow, 0, 7)
      ctx.fill()
      icon(ctx, p.icon, 1774, 140, 108 * grow, n ? typeOn(c.accents[0]) : key)
    }
    return { scene, paint }
  },
}

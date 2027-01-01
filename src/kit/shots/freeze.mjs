// A control in glass. Somebody presses it and the whole scene stops in mid-air, until it is pressed again.
import { clamp, mix, seg, E, spring, ring, kf, add, sub, mul, norm, cross, apply } from '../../math.mjs'
import { css, typeOn, fitText, drawText } from '../stagecraft.mjs'
import { people, makeSwarm, ringOf, chatter, label } from './swarm.mjs'

const times = (p, c) => { const pause = Math.max(2, Math.round(c.beats * 0.38)); return { pause, resume: Math.min(pause + Math.max(2, Math.round(c.beats * 0.3)), c.beats - (c.last ? 1.5 : 2)) } }
/** Shown as 1,234.50, whatever the computer's own language. */
export const figure = (v, decimals, before = '') => { const [a, b] = Math.abs(v).toFixed(decimals).split('.'); return (v < 0 && Number(v.toFixed(decimals)) ? '-' : '') + before + a.replace(/\B(?=(\d{3})+$)/g, ',') + (b ? '.' + b : '') }

export default {
  name: 'Press pause', about: 'A tap on glass freezes everything in mid-air', group: 'Tell', uses: ['pill'],
  beats: { default: 10, min: 8, max: 20 },
  noisy: (u, s) => { const { pause } = times(s.props, s); return u > pause * s.beat },
  fields: [
    { key: 'headline', kind: 'text', label: 'First headline', max: 44, default: 'You set the budget.' },
    { key: 'headline2', kind: 'text', label: 'Headline at the tap', max: 44, default: 'You press pause.' },
    { key: 'before', kind: 'text', label: 'Before the number', max: 12, default: '$' },
    { key: 'from', kind: 'number', label: 'Counts from', min: -999999, max: 999999, default: 0.62 },
    { key: 'to', kind: 'number', label: 'Counts to', min: -999999, max: 999999, default: 1.06 },
    { key: 'decimals', kind: 'number', label: 'Decimals', min: 0, max: 3, step: 1, default: 2 },
    { key: 'after', kind: 'text', label: 'After the number', max: 16, default: ' / $2.00' },
    { key: 'items', kind: 'list', label: 'Drops', one: 'drop', least: 2, most: 6, of: [{ key: 'name', kind: 'text', label: 'Name', max: 24, default: '' }, { key: 'color', kind: 'color', label: 'Colour', default: '' }], default: [{}, {}, {}, {}, {}] },
  ],
  lead: (p, accents) => people(p.items, accents)[0].rgb,
  cues(p, c) {
    const { pause, resume } = times(p, c), list = chatter(p.items.length, { from: 1.5, to: c.beats, beat: c.beat, seed: c.index + 2 }).map(m => (m.beatAt <= pause ? m : { ...m, beatAt: m.beatAt + resume - pause })).filter(m => m.beatAt < c.beats - 1)
    return [
      { at: 0, do: 'groove', length: pause, style: 'lite' }, { at: 0, do: 'pad', length: pause, gain: 0.7 }, { at: 0.5, do: 'plip', step: 0, gain: 0.35 },
      ...Array.from({ length: pause * 2 - 1 }, (_, i) => ({ at: 0.5 + i * 0.5, do: 'tick' })),
      ...list.map(m => ({ at: m.beatAt, do: 'pluck', step: m.to * 2, gain: 0.25, pan: m.to % 2 ? -0.6 : 0.5 })),
      { at: pause, do: 'freeze', length: (resume - pause) * c.beat }, { at: resume, do: 'groove', length: c.beats - resume - 0.5, style: 'half' }, { at: resume, do: 'pad', length: c.beats - resume, gain: 0.8 },
    ]
  },
  stage({ L, type }, p, c) {
    const { B } = c, t = times(p, c), pause = t.pause * B, resume = t.resume * B, crew = people(p.items, c.accents), n = crew.length
    const world = u => (u < pause ? u : u < resume ? pause + 0.05 * (1 - Math.exp(-(u - pause) * 14)) : pause + u - resume + 0.05 * Math.exp(-(u - resume) * 3))
    const spots = ringOf(n, L.wide ? { at: [0, 0.2], D: L.D, depth: 1.4, rx: 4.5, ry: 1.7 } : { at: [0, 0.4 * L.ky], D: L.D, depth: 1.4, rx: 2.3 * (L.hx / 3.825), ry: 2.2 * L.ky })
    const swarm = makeSwarm({ crew, messages: chatter(n, { from: 1.5, to: c.beats + 2, beat: B, seed: c.index + 2 }), L, spots }), lineAt = fitText.bind(null, type)
    const box = { w: L.VW * 0.86, h: L.VH * 0.14, size: L.wide ? 116 : 104, lines: 2 }, one = lineAt(p.headline, box), two = lineAt(p.headline2, box), top = L.wide ? L.VH * 0.14 : Math.max(L.VH * 0.17, 150)
    const full = L.wide ? 2.75 : 2.35, high = L.wide ? 0.56 : 0.5, glass = mix(c.accents[0], [0.16, 0.26, 0.46], 0.72).map(v => v * (c.bright ? 0.6 : 1)), run = css(c.accents[0]), hold = css(c.accents[2])
    const frozen = u => seg(u, pause, pause + 0.1) * (1 - seg(u, resume, resume + 0.25))

    function scene(u, s) {
      const w = world(u), g = c.leave(u), circle = Math.sin(Math.PI * E.io2(seg(u, pause, resume))), still = frozen(u), yaw = kf(u, [[0, 0], [c.dur * 0.3, 0.16], [c.dur, -0.06]]) + circle * (L.wide ? 0.66 : 0.55), pitch = circle * 0.18
      s.w = c.start + w
      swarm.draw(s, w, g)
      s.orbit({ yaw, pitch, distance: kf(u, [[0, 1], [pause, 0.98], [c.dur, 1]]) - circle * 0.15, roll: -0.1 * circle, blur: mix(0.03, L.wide ? 0.13 : 0.16, E.io2(clamp(u / 1.2))) })
      s.k = 0.32
      s.env *= 1 - 0.28 * still
      s.expo = 1 - 0.12 * still
      s.fx.vig += 0.35 * still
      s.fx.ca += 0.012 * circle
      if (u > pause) s.flash(c.start + pause, 0.05, [0.75, 0.93, 1])
      const show = spring(u - 0.5 * B + 0.1, 1.7, 6.5) * (1 - E.in3(clamp(g * 2.4)))
      if (show > 0.01 && g < 0.45) {
        // stays square to the lens while the camera circles
        const press = (u > pause ? ring(u - pause, 2, 14) : 0) + (u > resume ? ring(u - resume, 2, 14) : 0), f = norm(sub(s.cam.tgt, s.cam.pos)), right = norm(cross(f, [Math.sin(s.cam.roll), Math.cos(s.cam.roll), 0])), up = cross(right, f)
        const at = add(add(s.cam.pos, mul(f, L.D * 0.8)), mul(up, (L.wide ? -2.18 : -3.5 * L.ky) - 1.6 * (1 - Math.min(show, 1.2)))), wide = full * 2 + 2 * high - 0.24
        s.box = { on: true, pos: at, size: [full * clamp(show, 0.02, 1.1), 0.1, 0.02], r: high - 0.1 - 0.03 * press, rot: [...right, ...up, ...mul(f, -1)], col: [...glass, clamp((show - 0.6) / 0.3)], tex: [wide, (wide * 280) / 1100] }
      }
      s.ripple(0, 0, c.start + pause, 0.5).ripple(0, 0, c.start + resume, 0.8)
    }
    function paint(u, s, layers) {
      const ctx = layers.begin('hud'), gone = clamp(c.leave(u) * 4)
      drawText(ctx, type, one, L.VW / 2, top, { t: u, in: 0.1, out: pause - 0.3, color: c.type, stag: 0.016, dur: 0.42 })
      drawText(ctx, type, two, L.VW / 2, top, { t: u, in: pause, out: Math.min(c.out, resume + 1.5), color: c.type, stag: 0.016, dur: 0.42 })
      crew.forEach((who, i) => label(ctx, type, s, swarm.where(i, world(u)), who.name, { on: (u - 0.3 - i * 0.08) / 0.32, gone: Math.max(gone, frozen(u)), L, color: c.type, bright: c.bright }))
      if (!s.box.on) return
      const x = layers.begin('pill'), stopped = u >= pause && u < resume, shown = figure(mix(p.from, p.to, clamp(world(u) / Math.max(world(c.dur), 1))), p.decimals, p.before), widest = [figure(p.from, p.decimals, p.before), figure(p.to, p.decimals, p.before)].sort((a, b) => b.length - a.length)[0]
      const size = Math.min(92, 690 / type.width(widest + p.after, 1, 700)), tap = Math.max(...[pause, resume].map(a => seg(u, a - 0.04, a) * (1 - seg(u, a + 0.05, a + 0.22)))), r = 82 * (1 - 0.13 * tap), color = stopped ? run : hold
      x.scale(1920 / 1100, 1)
      x.fillStyle = stopped ? hold : run
      x.beginPath(); x.arc(100, 140, 22, 0, 7); x.fill()
      type.plain(x, shown, 156, 146, { size, color: '#F2F4F8' })
      type.plain(x, p.after, 156 + type.width(widest, size) + size * 0.06, 146, { size, color: '#AEB7C7', weight: 400 })
      x.fillStyle = color
      x.beginPath(); x.arc(966, 140, r, 0, 7); x.fill()
      x.fillStyle = x.strokeStyle = typeOn(stopped ? c.accents[0] : c.accents[2])
      x.beginPath()
      if (stopped) { x.moveTo(946, 109); x.lineTo(998, 140); x.lineTo(946, 171); x.closePath(); x.lineJoin = 'round'; x.lineWidth = 14; x.stroke() } else { x.roundRect(937, 105, 20, 70, 10); x.roundRect(975, 105, 20, 70, 10) }
      x.fill()
      const button = s.project(add(s.box.pos, apply(s.box.rot, [s.box.tex[0] * (966 / 1100 - 0.5), 0, 0.5])))
      for (const at of [pause, resume]) tapMark(ctx, button, u - at)
    }
    return { scene, paint }
  },
}

/** A finger's touch: it lands, presses, and lets go in a ring. */
export function tapMark(ctx, [x, y], u) {
  if (u < -0.28 || u > 0.5) return
  const a = u < 0 ? E.out3(1 + u / 0.28) : 1 - E.out2(clamp(u / 0.45))
  ctx.save()
  ctx.globalAlpha = a * 0.5
  ctx.fillStyle = ctx.strokeStyle = '#fff'
  ctx.beginPath(); ctx.arc(x, y, u < 0 ? mix(58, 30, a) : 30 + 14 * u, 0, 7); ctx.fill()
  if (u > 0) { ctx.globalAlpha = a * 0.8; ctx.lineWidth = Math.max(5 * a, 0.1); ctx.beginPath(); ctx.arc(x, y, 34 + 130 * E.out3(u / 0.5), 0, 7); ctx.stroke() }
  ctx.restore()
}

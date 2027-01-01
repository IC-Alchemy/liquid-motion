// Drops dive into a phone and open as what it shows: a screenshot, or a simple screen made from a few words.
import { clamp, mix, seg, E, spring, ring, rot, add, hash, hex, TAU } from '../../math.mjs'
import { css, typeOn, shade, fitText, drawText, textHeight } from '../stagecraft.mjs'

const W = 804, H = 1824, LAND = [[0, 0.9], [-0.55, 0.2], [0.6, -0.9], [-0.3, -1.5], [0.45, 1.4]]
const times = (p, c) => { const from = 2, gap = c.beats >= 8 ? 0.5 : 0.25; return { dives: [1, 2, 3, 4, 0].map((who, i) => ({ who, at: from + i * gap })), open: from + 4 * gap } }

export default {
  name: 'Into the phone', about: 'Drops dive into a phone and open your screenshot', group: 'Show', uses: ['phone'],
  beats: { default: 8, min: 6, max: 20 },
  fields: [
    { key: 'headline', kind: 'lines', label: 'Headline', max: 44, default: 'One result.' },
    { key: 'headline2', kind: 'lines', label: 'When it opens', max: 44, default: 'Yours to open.' },
    { key: 'image', kind: 'image', label: 'Screenshot', hint: 'Tall screenshots scroll' },
    { key: 'title', kind: 'text', label: 'Screen title, without a screenshot', max: 24, default: 'Pour-over' },
    { key: 'rows', kind: 'lines', label: 'Screen lines, without a screenshot', max: 200, default: 'Grind 18 g\nBloom for 45 s\nPour to 300 g\nEnjoy' },
  ],
  cues(p, c) {
    const { dives, open } = times(p, c)
    return [
      { at: 0, do: 'groove', length: c.beats - 0.5, style: 'half' }, { at: 0, do: 'pad', length: c.beats, gain: 0.9 }, { at: 0, do: 'puff' },
      ...dives.map((d, i) => ({ at: d.at, do: 'splat', step: i * 2, pan: [-0.3, 0.1, -0.2, 0.2, 0][i] })), { at: open, do: 'hit', gain: 0.55 }, { at: open, do: 'sparkle' },
    ]
  },
  stage({ L, type }, p, c) {
    const { B } = c, t = times(p, c), open = t.open * B, size = L.wide ? 1.14 : Math.min(1.3, (L.hy * 1.28) / 6.4), at = L.wide ? [2.7, 0, 0] : [0, -L.hy * 0.19, 0], dives = t.dives.map(d => ({ ...d, at: d.at * B }))
    const colors = c.accents, spot = i => [at[0] + LAND[i][0] * size, at[1] + LAND[i][1] * size, 0.05], front = [at[0], at[1] + 1, 2.6]
    const side = L.wide ? 0.42 : 0.86, one = fitText(type, p.headline, { w: L.VW * side, h: L.VH * (L.wide ? 0.34 : 0.1), size: L.wide ? 138 : 104, lines: L.wide ? 3 : 2 }), two = fitText(type, p.headline2, { w: L.VW * side, h: L.VH * (L.wide ? 0.34 : 0.1), size: L.wide ? 108 : 104, lines: L.wide ? 3 : 2 })
    const gap = one.lines.length && two.lines.length ? 46 : 0, tall = textHeight(one) + gap + textHeight(two), x = L.wide ? 132 : L.VW / 2, y = L.wide ? L.VH / 2 - tall / 2 : Math.max(L.VH * 0.15 - tall / 2, 84), align = L.wide ? 'left' : 'center'

    function drop(i, u) {
      const a = (i / 5) * TAU + 0.5, dive = dives.find(d => d.who === i).at, q = L.wide ? [at[0] + Math.cos(a) * 3.1, Math.sin(a) * 2.5, 1.5 + Math.sin(a * 2) * 0.4] : [[-2, 2, -2.15, 2.15, 0][i], at[1] + [3.3, 3.5, 0.5, 0.2, 3.9][i] * (size / 1.3), 1.2]
      const k = spring(u - i * 0.04, 0.9, 4.2), go = seg(u, dive - 0.55, dive), bob = [0.1 * Math.sin(u * 1.7 + i * 2), 0.1 * Math.cos(u * 1.4 + i), 0]
      let pos = mix([0, 0, 0.3], add(q, bob), k), r = (i ? 0.66 : 0.9) * (L.wide ? 0.95 : 0.8 * Math.max(L.k, 0.75)) * mix(0.4, 1, clamp(k))
      if (go > 0) { pos = mix(mix(pos, front, E.io2(go)), spot(i), E.in3(go)); r *= mix(1, 0.55, E.in2(go)) }
      if (u > dive) r *= 1 - E.out3(seg(u, dive, dive + 0.16))
      return { pos, r }
    }
    function scene(u, s) {
      const g = c.leave(u), away = E.in3(clamp(g * 1.15))
      for (let i = 0; i < 5; i++) { const now = drop(i, u), then = drop(i, Math.max(u - 0.05, 0)); s.drop(now.pos, now.r, colors[i], { tail: mix(now.pos, then.pos, 0.8), tailRadius: now.r * 0.9 }) }
      const k = spring(u + 0.1, 1.05, 4.4), up = spring(u - open, 1.1, 5), bump = dives.reduce((n, d) => n + (u > d.at ? 0.05 * ring(u - d.at, 4, 9) : 0), 0)
      s.phone = { on: away < 0.98, s: size * (1 + (u > open ? 0.03 * ring(u - open, 2, 5) : 0)), rot: rot(mix(-1.5, mix(L.wide ? -0.36 : -0.22, L.wide ? 0.12 : 0.08, up), k) + 0.03 * Math.sin(u * 1.3) + away, 0.06 * (1 - up) + 0.02 * Math.sin(u * 1.1), mix(0.5, mix(0.05, -0.015, up), k) + away * 0.3), pos: add(at, [0, -9 * (1 - k) - bump - 10 * away, 0]) }
      // as it leaves, the liquid comes back out of the screen
      for (let i = 0; i < 5; i++) { const v = clamp(g * 1.25 - i * 0.05), q = mix(add(spot(i), [0, 0, 0.5]), [0, 0, 0.3], E.io3(v)); s.drop(q, g > 0 ? 0.34 * Math.sin(Math.PI * clamp(v * 0.9 + 0.1)) : 0, mix(colors[i], c.next, v)) }
      s.orbit({ yaw: mix(L.wide ? -0.05 : 0, 0.03, seg(u, 0, c.dur)), distance: mix(1, 0.96, E.io2(seg(u, 0, c.dur))), target: [0, 0, 0], blur: 0.035 })
      s.cam.focus -= 0.3
      s.k = 0.2
      for (const d of dives) s.ripple(at[0], at[1], c.start + d.at, d.who ? 0.3 : 1.2)
      if (u > open) s.fx.bloom += 0.5 * Math.exp(-(u - open) * 5) * (c.bright ? 0.2 : 1)
    }

    function screen(x, u) {
      x.fillStyle = '#0B0D12'
      x.fillRect(0, 0, W, H)
      x.fillStyle = '#1C212C'
      for (let a = 54; a < W; a += 58) for (let b = 60; b < H; b += 58) { x.beginPath(); x.arc(a, b, 2.6, 0, 7); x.fill() }
      const place = i => [(LAND[i][0] / 2.68 + 0.5) * W, (0.5 - LAND[i][1] / 6.08) * H]
      for (const { who, at: when } of dives) {
        const v = u - when
        if (v < 0) continue
        const [a, b] = place(who), R = who ? 190 * spring(v, 1.4, 5) + 520 * E.in2(seg(u, open - 0.3, open + 0.05)) : 2100 * E.out2(clamp(v / 0.42))
        x.fillStyle = css(colors[who])
        x.beginPath()
        for (let j = 0; j <= 60; j++) { const q = (j / 60) * TAU, r = Math.max(R * (1 + 0.1 * ring(v, 2.4, 3) * Math.cos(q * 3 + who) + 0.05 * Math.sin(q * 5 + who * 2)), 0); x.lineTo(a + Math.cos(q) * r, b + Math.sin(q) * r) }
        x.fill()
      }
      const o = u - open - 0.12
      if (o < 0) return
      const [a, b] = place(0)
      x.save()
      x.beginPath(); x.arc(a, b, 1700 * E.out3(clamp(o / 0.55)), 0, 7); x.clip()
      const image = c.picture(p.image)
      if (image) shown(x, image, o); else made(x, o)
      x.restore()
    }
    function shown(x, image, o) {
      const k = W / image.width, h = image.height * k
      if (image.width > image.height) {
        // a wide picture sits whole over a soft copy of itself
        const big = H / image.height
        x.filter = 'blur(40px) brightness(.55)'
        x.drawImage(image, (W - image.width * big) / 2, 0, image.width * big, H)
        x.filter = 'none'
        x.drawImage(image, 0, (H - h) / 2, W, h)
      } else if (h >= H) x.drawImage(image, 0, -(h - H) * E.io2(seg(o, 0.6, Math.max(c.dur - open - 1, 1.2))), W, h)
      else { const cover = H / image.height; x.drawImage(image, (W - image.width * cover) / 2, 0, image.width * cover, H) }
    }
    function made(x, o) {
      const ground = shade(c.accents[0]), key = css(c.accents[2]), up = (d, f = 1.8) => spring(o - d, f, 7), rows = p.rows.split('\n').map(r => r.trim()).filter(Boolean).slice(0, 5), g = x.createRadialGradient(W / 2, 500, 60, W / 2, 500, 1300)
      g.addColorStop(0, css(mix(ground, c.accents[0], 0.24))); g.addColorStop(1, css(ground))
      x.fillStyle = g
      x.fillRect(0, 0, W, H)
      const name = fitText(type, p.title, { w: W - 128, h: 260, size: 118, lines: 2 }), head = textHeight(name)
      x.globalAlpha = clamp(up(0.08))
      name.lines.forEach((line, i) => type.plain(x, line, 64, 270 + i * name.size * name.lead + 50 * (1 - up(0.08)), { size: name.size, color: '#F2F4F8' }))
      const top = 270 + head - name.size / 2 + 90, high = Math.min((H - top - 130) / Math.max(rows.length, 1) - 26, 230)
      rows.forEach((row, i) => {
        const k = up(0.2 + i * 0.09), y = top + i * (high + 26) + 80 * (1 - k), on = Math.floor(o / (c.B * 1)) % rows.length === i, hit = on ? 1 : 0, color = c.accents[i % 5]
        x.globalAlpha = clamp(k)
        x.fillStyle = hit ? key : css(mix(ground, [1, 1, 1], 0.1))
        x.beginPath(); x.roundRect(56, y, W - 112, high, Math.min(52, high / 2)); x.fill()
        x.fillStyle = hit ? typeOn(c.accents[2]) : css(color)
        x.beginPath(); x.arc(56 + high / 2, y + high / 2, high * 0.2, 0, 7); x.fill()
        const fit = fitText(type, row, { w: W - 112 - high - 40, h: high * 0.7, size: 68, lines: 2 })
        fit.lines.forEach((line, j) => type.plain(x, line, 56 + high * 0.92, y + high / 2 + (j - (fit.lines.length - 1) / 2) * fit.size * fit.lead + 2, { size: fit.size, color: hit ? typeOn(c.accents[2]) : '#F2F4F8' }))
      })
      x.globalAlpha = 1
    }
    function paint(u, s, layers) {
      const ctx = layers.begin('hud'), o = { t: u, out: c.out, align, stag: 0.018, dur: 0.45 }
      drawText(ctx, type, one, x, y + textHeight(one) / 2, { ...o, in: 0.2, color: c.type })
      drawText(ctx, type, two, x, y + textHeight(one) + gap + textHeight(two) / 2, { ...o, in: open + 0.05, color: css(c.bright ? mix(c.accents[2], [0, 0, 0], 0.35) : c.accents[2]) })
      if (s.phone.on) screen(layers.begin('screen'), u)
    }
    return { scene, paint }
  },
}

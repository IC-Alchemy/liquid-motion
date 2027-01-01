// What happens on screen. scene() and paint() must depend on t alone: no Date, no Math.random (use hash), no state
// kept from frame to frame. That is what lets any frame be drawn by itself, and a render stop and resume.
import { defineFilm, clamp, mix, E, spring, ring, kf, hex, linear, hash, drift, rot, NIGHT, TAU } from 'liquid-motion'
import { FPS, DURATION, T, SHOW } from './score.mjs'

const CYAN = hex('#65DBFF'), PARTS = ['#B48CFF', '#4FB3FF', '#FFC94D', '#FF7B6B', '#4FE0EC'].map(hex)

// setup runs once per format. portrait is true for tall ones; VW and VH are the frame in design pixels (short side 1080).
function setup({ portrait, VW, VH, type }) {
  const iconAt = portrait ? [0, 1.8, 0] : [-3.4, 0, 0]

  /** Fill in the 3D scene. The stage is about 8 units across its short side, with 0, 0, 0 in the middle. */
  function scene(t, s) {
    if (t < T.burst) {
      // one drop falls, lands and wobbles, then swims past the title, which shows through it
      const u = t - T.land, wobble = ring(u, 2.5, 2.6) * 0.5
      const y = t < T.land ? mix(5.5, 0, E.in2(clamp((t - 1.2) / 0.8))) : 0
      const x = kf(t, [[2.9, 0], [3.5, portrait ? -2.4 : -4.6], [5.1, portrait ? 2.4 : 4.6, E.ioS], [5.8, 0]])
      const wide = [x + Math.max(wobble, 0) / 2, y + Math.max(-wobble, 0) / 2, 0.9], tail = [2 * x - wide[0], 2 * y - wide[1] + (u < 0 ? 0.8 : 0), 0.9]
      s.drop(wide, mix(0.5, 0.95, spring(u, 1.6, 4)), CYAN, { tail, tailRadius: u < 0 ? 0.1 : mix(0.5, 0.95, spring(u, 1.6, 4)), density: 0.55 })
      s.clear = 0.55
      s.ripple(0, 0, T.land, 1.25)
      s.orbit({ distance: kf(t, [[2, 0.6], [3.2, 1, E.out5]]), blur: 0.03 })
    } else if (t < T.show) {
      // the drop bursts into five
      const u = t - T.burst
      PARTS.forEach((color, i) => {
        const a = (i / 5) * TAU + 0.3, far = 3 * E.outX(clamp(u / 0.9)), at = d => [Math.cos(a + u * 0.4) * d * (portrait ? 0.8 : 1.5), Math.sin(a + u * 0.4) * d, 0]
        s.drop(at(far), 0.7, color, { tail: at(far * 0.9), tailRadius: 0.5 })
      })
      s.k = mix(0.62, 0.32, clamp(u * 2))
      s.flash(T.burst, 0.7, [0.75, 0.93, 1])
      s.ripple(0, 0, T.burst, 1.6)
      s.orbit({ yaw: 0.25 * u, distance: kf(u, [[0, 0.8], [0.8, 1, E.outX]]) })
    } else if (t < T.name) {
      // one icon a beat, each melting into the next on its own coloured stage
      const i = SHOW.findLastIndex(x => x.t <= t), item = SHOW[i], last = SHOW[i - 1], u = t - item.t, kick = ring(u, 2.4, 5), k = last ? E.out3(clamp(u / 0.24)) : 1
      const tone = key => mix(hex((last || item)[key]), hex(item[key]), k)
      s.symbol(item.icon, { from: last?.icon, morph: k, pos: iconAt, scale: 1.9 * (1 + 0.1 * kick) * spring(u + (last ? 1 : 0.06), 2, 7), color: tone('color'), color2: tone('color2'), rot: rot(0.3 * Math.sin(t * 1.9) - 0.4 * kick, 0.15 * Math.sin(t * 2.3)) })
      for (let j = 0; j < 9; j++) {
        const a = hash(j, i) * TAU, d = 1 + (2.6 + 3.2 * hash(j, i + 9)) * (1 - Math.exp(-u * 3)) * 0.45
        s.drop([iconAt[0] + Math.cos(a) * d, iconAt[1] + Math.sin(a) * d, hash(j, 8) - 0.5], (0.08 + 0.14 * hash(j, i + 4)) * (1 - E.in2(clamp(u / 0.6))), hex(item.color))
      }
      s.stage(last ? linear(hex(last.stage)) : NIGHT, linear(hex(item.stage)), { x: iconAt[0] * 1.45, y: iconAt[1] * 1.45, radius: 24 * E.out2(clamp(u / 0.34)), dots: 0 })
      Object.assign(s, { glow: 0, lit: 1.75 })
      Object.assign(s.fx, { bloom: 0.07, vig: 0.25 })
    } else {
      // everything gathers into the name
      const u = t - T.name
      s.symbol('Drop', { pos: [0, portrait ? 1.6 : 1.1, 0], scale: mix(0.5, 1.5, spring(u, 1.25, 4.6)), color: hex('#A8ECCF'), color2: hex('#4FE0EC'), rot: rot(0.2 * Math.sin(u)) })
      s.flash(T.name, 0.6, [0.66, 0.93, 0.81])
      s.ripple(0, 1, T.name, 1.7)
      s.lit = 2.2
      s.orbit({ distance: kf(u, [[0, 0.8], [0.9, 1, E.outX]]), blur: 0.02 })
      s.fx.fade = 1 - E.io2(clamp((t - T.end) / 0.35))
    }
    s.cam.pos[0] += drift(t * 0.5, 1) * 0.1 // a hand-held breath of movement
  }

  /** Draw on the flat layers: 'type' stands behind the liquid, 'hud' is in front of everything. */
  function paint(t, s, layers) {
    if (t < T.burst) {
      const ctx = layers.begin('type') // 0, 0 is the centre
      type.line(ctx, portrait ? 'One' : 'One drop.', 0, portrait ? -130 : 0, { t, in: T.title, out: T.titleOut, size: 300, color: '#F2F4F8' })
      if (portrait) type.line(ctx, 'drop.', 0, 150, { t, in: T.title + 0.12, out: T.titleOut, size: 300, color: '#F2F4F8' })
    }
    if (t >= T.show && t < T.name) {
      const ctx = layers.begin('hud'), item = SHOW.findLast(x => x.t <= t) // 0, 0 is the top left
      type.line(ctx, item.word, portrait ? VW / 2 : 900, portrait ? 1240 : VH / 2, { t, in: item.t, size: 170, color: '#0B0D12', align: portrait ? 'center' : 'left', stag: 0.012, dur: 0.3 })
    }
    if (t >= T.name) type.line(layers.begin('hud'), 'Your name', VW / 2, VH * (portrait ? 0.62 : 0.78), { t, in: T.name + 0.25, size: 180, color: '#F2F4F8' })
  }

  return { scene, paint }
}

export default defineFilm({
  fps: FPS,
  duration: DURATION,
  symbols: ['Drop', ...SHOW.map(x => x.icon)],
  uses: { pill: false, phone: false }, // leave out what the film never shows, and it compiles and renders faster
  setup,
})

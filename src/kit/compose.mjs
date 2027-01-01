// Turns a film document into something the engine can draw. Shots are staged one at a time; this file joins them.
import { defineFilm } from '../runtime.mjs'
import { clamp, mix, E, hex, linear, seg, add } from '../math.mjs'
import { disc } from '../symbols.mjs'
import { timeline } from './doc.mjs'
import { ICONS } from './icons.mjs'
import { FONTS, loadFont } from './fonts.mjs'
import { layout, typeOn, dress, drawSeed, breathe, brightness, SEED } from './stagecraft.mjs'

const MAX_DROPS = 26, FADE = 0.9
const FALLBACK_LOGO = { fill: disc(12, 12, 9.6) + 'M12 5.4 C14.6 9 16.4 11 16.4 13.6 A4.4 4.4 0 0 1 7.6 13.6 C7.6 11 9.4 9 12 5.4 Z', box: [0, 0, 24] }

/**
 * filmFrom(film, { asset }) -> a film for createRuntime(). asset(id) gives the address of a stored picture.
 * bitmaps keeps the pictures that are already loaded, for an editor that makes the film again and again.
 * `script` on the result is the timeline that the sound reads too.
 */
export function filmFrom(doc, { asset = id => id, fonts, bitmaps = new Map() } = {}) {
  const script = timeline(doc), { shots, duration } = script
  const accents = doc.colors.accents.map(hex), ground = linear(hex(doc.colors.background)), type = typeOn(hex(doc.colors.background))
  const symbols = { Drop: ICONS.Drop, Logo: doc.logo || FALLBACK_LOGO }, uses = { pill: false, symbol: false, phone: false }, pictures = new Map()
  for (const shot of shots) {
    for (const name of shot.kind.icons?.(shot.props) || []) symbols[name] ??= ICONS[name] || doc.icons[name]
    for (const part of shot.kind.uses) uses[part] = true
    for (const field of shot.kind.fields) if (field.kind === 'image' && shot.props[field.key]) pictures.set(shot.props[field.key], bitmaps.get(shot.props[field.key]))
  }

  /** What a shot knows about the film and about its neighbours. */
  function contextOf(shot) {
    const after = shots[shot.index + 1]
    const leadOf = s => (s ? s.kind.lead?.(s.props, accents) || accents[0] : accents[0])
    return {
      ...shot, accents, ground, type, accentAt: i => accents[i % 5], dim: type === '#0B0D12' ? '#3E4456' : '#9AA3B5', bright: brightness(hex(doc.colors.background)) > 0.1,
      lead: leadOf(shot), next: leadOf(after), beats: shot.beats, B: shot.beat,
      /** When words should have left, so that nothing is in the way of the gathering drop. */
      out: shot.last ? Infinity : shot.gatherAt - 0.12,
      /** 0 to 1 as the shot gathers into the middle. */
      leave: u => (shot.last ? 0 : clamp((u - shot.gatherAt) / shot.gather)),
      picture: id => pictures.get(id),
      font: doc.font,
    }
  }

  function setup(stage) {
    const L = layout(stage), look = { ...stage, L, type: stage.makeType(doc.font) }
    const staged = shots.map(shot => { const c = contextOf(shot); return { shot, c, ...shot.kind.stage(look, shot.props, c) } })
    const at = t => { let i = staged.length - 1; while (i && staged[i].shot.start > t + 1e-6) i--; return staged[i] }

    /** The drop in the middle that hands one shot over to the next. */
    function seed(s, u, { shot, c, kind = shot.kind }) {
      const g = c.leave(u), hold = shot.hush ? seg(u, shot.dur - shot.hush, shot.dur) : 0, after = shots[shot.index + 1]
      if (g > 0) {
        const swarm = after.kind.gathers?.(after.props, accents), since = u - shot.gatherAt
        drawSeed(s, { size: SEED * (swarm ? mix(1, 1.35, E.out2(g)) : 1) * E.io2(clamp(g * 1.15 - 0.1)), colors: swarm || [mix(c.lead, c.next, E.io2(g))], spin: since * since * 3.1, tremble: E.in2(g) * (1 - hold), squeeze: E.io2(hold) })
      } else if (shot.first && kind.hit) {
        // a film that opens on a hit has to gather for it first
        const open = kind.opensAt(shot.props) * shot.beat, k = clamp(u / open)
        drawSeed(s, { size: u < open ? SEED * 1.3 * E.io2(clamp(k * 1.2)) : 0, colors: kind.gathers?.(shot.props, accents) || [c.lead], spin: u * u * 3.1, tremble: k })
      } else drawSeed(s, { size: shot.first || kind.hit || kind.ownSeed ? 0 : SEED * (1 - E.out3(clamp(u / 0.28))), colors: [c.lead] })
      return g
    }

    function scene(t, s) {
      const now = at(t), u = Math.max(0, t - now.shot.start), { c, shot } = now
      s.stage(ground)
      dress(s, ground)
      const g = seed(s, u, now)
      now.scene(u, s)
      // home for the cut, or close in on the drop when a hit is coming
      if (g > 0) {
        const k = E.io3(g), near = L.D * (shot.hitNext ? mix(1, 0.72, k) : 1), { cam } = s
        cam.pos = mix(cam.pos, [0, 0, near], k)
        cam.tgt = mix(cam.tgt, [0, 0, 0], k)
        cam.roll *= 1 - k
        cam.focus = mix(cam.focus ?? L.D, near, k)
        cam.ap = mix(cam.ap, 0.03, k)
        if (shot.hitNext) { s.glow *= mix(1, 1.6, g); s.fx.vig = mix(s.fx.vig, c.bright ? 0.45 : 0.95, g) }
      }
      const sway = breathe(t, 1 - g)
      s.cam.pos = add(s.cam.pos, sway)
      // wherever a shot ends up asking for too much, the smallest drops go first
      const real = s.prims.filter(p => p.a[3] >= 0.004)
      if (real.length > MAX_DROPS) for (const p of real.sort((a, b) => a.a[3] - b.a[3]).slice(0, real.length - MAX_DROPS)) p.a[3] = p.b[3] = 0
      s.fx.fade *= Math.min(shots[0].kind.hit || shots[0].kind.ownSeed ? 1 : E.out2(clamp(t / 0.35)), 1 - E.io2(clamp((t - (duration - FADE)) / (FADE - 0.12))))
    }
    const paint = (t, s, layers) => { const now = at(t); now.paint?.(Math.max(0, t - now.shot.start), s, layers) }
    return { scene, paint }
  }

  async function prepare() {
    await loadFont(doc.font, fonts)
    await Promise.all([...pictures].map(async ([id, have]) => {
      if (have) return
      try { const answer = await fetch(asset(id)); if (answer.ok) { const bitmap = await createImageBitmap(await answer.blob()); pictures.set(id, bitmap); bitmaps.set(id, bitmap) } } catch { /* the shot draws a stand-in */ }
    }))
  }
  return { ...defineFilm({ fps: script.fps, duration, symbols, uses, maxDrops: MAX_DROPS, setup, samples: (t, n) => { const s = shots.findLast(s => s.start <= t + 1e-6) ?? shots[0]; return n * (s.kind.noisy?.(t - s.start, s) ? 2 : 1) } }), prepare, script }
}
export { FONTS }

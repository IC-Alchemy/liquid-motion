// Puts a film, its layers and the renderer together. frame(n) draws any frame on its own, in any order.
import { createRenderer } from './renderer.mjs'
import { createLayers } from './layers.mjs'
import { createView, Scene, pairShutter } from './scene.mjs'
import { makeType } from './type.mjs'
import { SYMBOLS, drawSymbol, symbolFields } from './symbols.mjs'

/** The shutter stays open for this share of a frame. */
const SHUTTER = 0.55

/**
 * Describe a film:
 *   fps, duration  from your score
 *   setup(stage)   returns { scene(t, s), paint(t, s, layers) }. Both must be pure functions of t.
 *   fonts          [{ family, weight, src }], src relative to the project. Rubik 400 and 700 are always loaded.
 *   symbols        names of the built-in icons you use, or your own definitions by name
 *   uses           { pill, symbol, phone }: set one to false when the film never shows it, for faster shaders
 *   maxDrops       most drops in any frame (default 26)
 *   prepare()      optional and async: load fonts or pictures before the first frame
 *   samples(t, n)  samples for a frame, when some shots need more than the usual n
 */
export const defineFilm = film => {
  for (const k of ['fps', 'duration', 'setup']) if (!film[k]) throw new Error(`The film has no ${k}.`)
  return { fonts: [], symbols: ['Drop'], uses: {}, maxDrops: 26, samples: (t, n) => n, ...film }
}

const resolveSymbols = list => {
  if (!Array.isArray(list)) return list
  return Object.fromEntries(list.map(name => { if (!SYMBOLS[name]) throw new Error(`There is no built-in symbol called "${name}".`); return [name, SYMBOLS[name]] }))
}

export function createRuntime(film, canvas, W, H) {
  let view, layers, symbols, names, scene, paint
  const usesOf = film => ({ pill: true, symbol: names.length > 0, phone: true, ...film.uses })
  const useSymbols = film => { symbols = resolveSymbols(film.symbols); names = Object.keys(symbols) }
  useSymbols(film)
  let drawn = JSON.stringify(symbols)
  const { maxDrops } = film, fieldsOf = film => (usesOf(film).symbol ? symbolFields(symbols) : null)
  const renderer = createRenderer(canvas, W, H, { fields: fieldsOf(film), uses: usesOf(film), maxDrops })
  function setUp() {
    view = createView(W, H)
    layers = createLayers(view, renderer.upload)
    const stage = {
      ...view,
      type: makeType({ scale: view.scale }),
      makeType: family => makeType({ scale: view.scale, family }),
      icon: (ctx, name, x, y, size, color) => { if (!symbols[name]) throw new Error(`The film does not list the symbol "${name}".`); drawSymbol(ctx, symbols[name], x, y, size, color) },
    }
    ;({ scene, paint } = film.setup(stage))
  }
  setUp()
  /** Swap in a changed film. Only what differs is made again, so an editor can do this on every keystroke. */
  function setFilm(next) {
    film = next
    useSymbols(film)
    renderer.setUses(usesOf(film))
    if (drawn !== JSON.stringify(symbols)) { drawn = JSON.stringify(symbols); renderer.setFields(fieldsOf(film)) }
    setUp()
  }
  function resize(w, h) { W = w; H = h; renderer.resize(W, H); setUp() }

  const layer = v => { if (typeof v === 'number') return v; const i = names.indexOf(v); if (i < 0) throw new Error(`The film does not list the symbol "${v}".`); return i }
  function at(t) {
    const s = new Scene(t, view)
    scene(t, s)
    if (s.prims.length > 400) throw new Error('More than 400 drops in one frame.')
    if (s.icon.on) { s.icon.a = layer(s.icon.a); s.icon.b = layer(s.icon.b) }
    return s.finish()
  }
  function frame(n, samples) {
    const t = n / film.fps, shot = pairShutter(at(t), at(t + SHUTTER / film.fps))
    if (shot.prims.length > maxDrops) throw new Error(`${shot.prims.length} drops at ${t.toFixed(2)} s, but maxDrops is ${maxDrops}.`)
    paint?.(t, shot.A, layers)
    const used = layers.commit()
    renderer.draw(shot, { samples: Math.max(1, Math.round(film.samples(t, samples))), frame: n, type: used.type, hud: used.hud })
  }
  return { frame, renderer, setFilm, resize, dispose: renderer.dispose, get view() { return view } }
}

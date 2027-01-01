// The four canvases a film can draw on. They are uploaded only when they change.
import { TYPE_MARGIN } from './scene.mjs'

export const PILL = [1920, 280], SCREEN = [804, 1824]

/**
 * begin(name) clears a layer and returns its 2D context, ready in design pixels:
 *   type    behind the liquid, which refracts it. 0, 0 is the centre of the frame.
 *   pill    the face of the glass pill, 1920×280.
 *   screen  the phone's screen, 804×1824.
 *   hud     in front of everything. 0, 0 is the top left.
 * Give begin() a second argument that describes what you will draw, and it returns null when nothing has changed.
 * A layer that is not begun in a frame is empty in that frame.
 */
export function createLayers(view, upload) {
  const make = (w, h, mips, setup) => { const canvas = new OffscreenCanvas(w, h); return { canvas, ctx: canvas.getContext('2d'), mips, setup, key: undefined, drawn: false, begun: false } }
  const { W, H, scale } = view
  const tw = Math.round(W * TYPE_MARGIN), th = Math.round(H * TYPE_MARGIN)
  const all = {
    type: make(tw, th, true, [scale, 0, 0, scale, tw / 2, th / 2]),
    pill: make(...PILL, false, [1, 0, 0, 1, 0, 0]),
    screen: make(...SCREEN, false, [1, 0, 0, 1, 0, 0]),
    hud: make(W, H, false, [scale, 0, 0, scale, 0, 0]),
  }
  let changed = new Set()
  return {
    begin(name, key) {
      const layer = all[name]
      if (!layer) throw new Error(`There is no layer called "${name}". Use type, pill, screen or hud.`)
      layer.begun = true
      if (key !== undefined && layer.drawn && layer.key === key) return null
      layer.key = key
      layer.drawn = true
      changed.add(name)
      layer.ctx.reset()
      layer.ctx.setTransform(...layer.setup)
      return layer.ctx
    },
    /** Send what changed to the GPU. Returns which layers have something on them. */
    commit() {
      const used = {}
      for (const [name, layer] of Object.entries(all)) {
        if (layer.begun && changed.has(name)) upload(name, layer.canvas, layer.mips)
        if (!layer.begun) { layer.drawn = false; layer.key = undefined }
        used[name] = layer.begun
        layer.begun = false
      }
      changed = new Set()
      return used
    },
  }
}

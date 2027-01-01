// What one frame contains. A film fills in a Scene for a given time; the renderer draws it.
import { add, sub, norm, cross, dot, len, rot } from './math.mjs'

/** Near black with a little blue, in light rather than display values. */
export const NIGHT = [0.0016, 0.0022, 0.0042]
/** How far behind the liquid the type stands, and how much wider than the frame its canvas is (so a moving camera never finds its edge). */
const TYPE_Z = -2.4
export const TYPE_MARGIN = 1.12

/** The frame's measurements. Design pixels put the short side at 1080, whatever the render size. */
export function createView(W, H) {
  const aspect = W / H, scale = Math.min(W, H) / 1080
  return {
    W, H, aspect, scale,
    VW: W / scale, VH: H / scale,
    portrait: H > W,
    lens: 3,
    /** The camera distance that frames the stage: 8 units tall in landscape, about 7.65 wide in portrait. */
    home: aspect >= 1 ? 12 : 11.475 / aspect,
  }
}

export class Scene {
  constructor(t, view) {
    Object.assign(this, {
      t,
      view,
      w: t, // drives the slow wobble; give it a paused or slowed clock to freeze the liquid
      prims: [],
      k: 0.34, // how readily drops flow together
      wob: 0.02, // surface wobble
      expo: 1,
      env: 1, // studio lights
      glow: 1, // light the drops throw on the backdrop
      clear: 0, // 0 is lit gel, 1 is clear glass
      lit: 1, // light scattered inside the gel
      cam: { pos: [0, 0, view.home], tgt: [0, 0, 0], roll: 0, F: view.lens, focus: null, ap: 0.05 },
      box: { on: false, pos: [0, 0, 0], size: [0, 0, 0], r: 0.1, rot: rot(), col: [0.2, 0.3, 0.5, 1], tex: [1, 1] },
      icon: { on: false, pos: [0, 0, 0], a: 0, b: 0, m: 0, s: 1, col: [1, 1, 1, 1], col2: [1, 1, 1, 1], rot: rot(), fat: 0 },
      phone: { on: false, pos: [0, 0, 0], rot: rot(), s: 1 },
      type: { pos: [0, 0, TYPE_Z], size: [1, 1], goo: 1, gain: 1.12 },
      bg: { a: NIGHT, b: NIGHT, wipe: [0, 0, 0], dots: 1 },
      rip: [],
      fx: { ca: 0.01, bloom: 0.16, vig: 0.55, flash: 0, flashCol: [1, 1, 1], fade: 1 },
    })
  }

  /**
   * A drop of liquid. With `tail` it stretches to a second point, which makes teardrops, threads and trails.
   * Call this the same number of times in the same order on neighbouring frames, with radius 0 for a drop that is
   * not there: motion blur pairs drops by their order.
   */
  drop(pos, radius, color, { tail = null, tailRadius = radius, density = 1 } = {}) {
    this.prims.push({ a: [...pos, Math.max(radius, 0)], b: [...(tail ? sub(tail, pos) : [0, 0, 0]), Math.max(tailRadius, 0)], c: [...color, density] })
    return this
  }

  /** A glass pill whose face shows the `pill` layer. width and height are in scene units. */
  pill({ pos = [0, 0, 0], width = 8, height = 1.2, color = [0.24, 0.38, 0.58], rot: R = rot(), face = 1, depth = 0.02 }) {
    const r = height / 2
    this.box = { on: true, pos, size: [Math.max(width / 2 - r, 0.001), 0.1, depth], r: Math.max(r - 0.1, 0.01), rot: R, col: [...color, face], tex: [width - 0.3, ((width - 0.3) * 280) / 1920] }
    return this
  }

  /** An icon cast in glass. Give `from` and `morph` (0 to 1) to turn one into another. Names are keys of the film's symbols. */
  symbol(name, { from = name, morph = 1, pos = [0, 0, 0], scale = 1.6, color = [1, 1, 1], color2 = color, rot: R = rot(), fat = 0 } = {}) {
    this.icon = { on: true, pos, a: from, b: name, m: morph, s: scale, col: [...color, 1], col2: [...color2, 1], rot: R, fat }
    return this
  }

  /** A phone whose screen shows the `screen` layer. */
  device({ pos = [0, 0, 0], rot: R = rot(), scale = 1.14 } = {}) {
    this.phone = { on: true, pos, rot: R, s: scale }
    return this
  }

  /** A ring of light through the dot grid. at is when it starts. The newest six are kept. */
  ripple(x, y, at, strength = 1) {
    const age = this.t - at
    if (age > 0 && age < 3.2 && strength > 0) this.rip.push([x, y, age, strength])
    return this
  }

  /** Backdrop colours in light (see linear()). `to` spreads from x, y out to `radius`; about 24 covers the frame. */
  stage(from, to = from, { x = 0, y = 0, radius = 40, dots = 1 } = {}) {
    this.bg = { a: from, b: to, wipe: [x, y, radius], dots }
    return this
  }

  /** Circle the stage: yaw and pitch in radians, distance as a share of the home distance. */
  orbit({ yaw = 0, pitch = 0, distance = 1, target = [0, 0, 0], roll = 0, blur = 0.05 }) {
    const d = this.view.home * distance
    Object.assign(this.cam, { tgt: target, pos: add(target, [Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d]), roll, focus: d, ap: blur })
    return this
  }

  /** A white (or tinted) flash that starts at `at` and is gone in about a fifth of a second. */
  flash(at, strength = 0.7, color = [1, 1, 1]) {
    if (this.t >= at) { this.fx.flash = strength * Math.exp(-(this.t - at) * 18); this.fx.flashCol = color }
    return this
  }

  /** Where a point in the scene lands on the HUD, in design pixels: [x, y, pixels per scene unit, distance]. */
  project(p) {
    const { pos, tgt, roll, F } = this.cam, { VW, VH } = this.view
    const f = norm(sub(tgt, pos)), right = norm(cross(f, [Math.sin(roll), Math.cos(roll), 0])), up = cross(right, f)
    const d = sub(p, pos), z = dot(d, f), k = (F * VH) / 2
    return [VW / 2 + (dot(d, right) / z) * k, VH / 2 - (dot(d, up) / z) * k, k / z, z]
  }

  /** Called by the runtime once the film has filled the scene in. */
  finish() {
    const { cam, type, view } = this
    cam.focus ??= len(sub(cam.pos, cam.tgt)) - 0.3
    this.rip = this.rip.sort((a, b) => a[2] - b[2]).slice(0, 6)
    // the type stands behind the liquid and follows the camera, with a little parallax
    const dz = cam.pos[2] - TYPE_Z, height = ((2 * dz) / cam.F) * TYPE_MARGIN, f = norm(sub(cam.tgt, cam.pos)), reach = dz / Math.max(-f[2], 0.2)
    type.size = [height * view.aspect, height]
    type.pos = [(cam.pos[0] + f[0] * reach) * 0.96, (cam.pos[1] + f[1] * reach) * 0.96, TYPE_Z]
    return this
  }
}

/**
 * The scene as the shutter opens and as it closes. Whatever appears, vanishes or jumps in between holds still
 * instead of streaking across the frame, and drops that are empty in both are dropped from the list.
 */
export function pairShutter(A, B, jump = 1.6) {
  const gone = p => !p || p.a[3] < 0.004, far = (p, q) => Math.hypot(p.a[0] - q.a[0], p.a[1] - q.a[1], p.a[2] - q.a[2]) > jump
  const a = [], b = []
  A.prims.forEach((p, i) => {
    if (gone(p)) return
    const q = B.prims[i]
    a.push(p)
    b.push(gone(q) || far(p, q) ? p : q)
  })
  const cut = A.icon.on !== B.icon.on || A.box.on !== B.box.on || A.phone.on !== B.phone.on || Math.hypot(...sub(A.cam.pos, B.cam.pos)) > jump
  return { A, B: cut ? A : B, prims: a, primsB: cut ? a : b }
}

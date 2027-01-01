// The Swarmory launch film. A large, dense example: for the basics, read templates/starter/film.mjs first.
import { defineFilm, clamp, mix, seg, E, spring, ring, kf, add, sub, mul, len, norm, cross, hex, linear, hash, drift, rot, apply, TAU, NIGHT } from 'liquid-motion'
import { SYMBOLS } from './symbols.mjs'
import { paintPhone } from './screens.mjs'
import { FPS, DURATION, T, KEYS, GOAL, AGENTS, TASKS, TALK, ABSORB, ICONS, OWN, world, real } from './score.mjs'

const CYAN = '#65DBFF', MINT = '#A8ECCF', INK = '#0B0D12'
const C = AGENTS.map(a => hex(a.color))

function setup(stage) {
  const { portrait: P, VW, VH, scale: S, home: D, type: ty, icon: drawIcon } = stage

  // ---- where the agents stand, per act ----
  const pose = P ? {
    burst: [[0, -4.3, .8], [-2.5, 3.9, .4], [2.45, 3.6, -.6], [2.5, -2.5, .6], [-2.45, -2.8, -.3]],
    split: [[0, -1.3, .3], [-2.35, 1.35, .5], [2.35, 1.15, -.5], [2.4, -3.7, .5], [-2.35, -3.9, -.2]],
    talk: [[0, -1.2, 0], [-2.4, .9, -.8], [2.3, 1.5, .8], [2.35, -3.6, -.6], [-2.3, -4.0, .8]],
    hold: [[0, .9, 0], [-2.3, 2.9, 1.0], [2.3, 2.7, -1.3], [2.3, -1.1, -.9], [-2.35, -1.2, -1.0]],
  } : {
    burst: [[0, -2.2, .8], [-5.3, 2.35, .4], [5.2, 2.45, -.6], [5.0, -2.2, .7], [-5.0, -2.35, -.3]],
    split: [[2.85, .1, .2], [.45, 2.05, 1.1], [5.35, 2.05, -1.3], [5.3, -1.75, 1.1], [.4, -1.95, -1.0]],
    talk: [[-3.1, 0, 0], [-6.1, 2.05, -1.2], [-1.0, 1.95, 1.2], [-.75, -1.9, -1.0], [-4.75, -1.9, 1.0]],
    hold: [[0, .45, 0], [-4.6, 1.75, 1.5], [4.9, 2.0, -1.6], [4.7, -.75, -1.3], [-5.0, -.75, -1.0]],
  }
  const R0 = P ? [.86, .62, .62, .62, .62] : [.92, .66, .66, .66, .66]
  const PHONE = P ? [0, -1.35, 0] : [2.7, 0, 0], PS = P ? 1.3 : 1.14
  const WT = Object.fromEntries(['split', 'talk', 'budget'].map(k => [k, T[k]])), wPhone = world(T.phone), wAbs = ABSORB.map(a => ({ who: a.who, w: world(a.t) }))
  const landings = [...TASKS, ...TALK]

  function agentBase(i, w) {
    const j = hash(i, 3) * 9
    let p = pose.burst[i]
    const go = (to, w0) => { const k = spring(w - w0 - i * .05, 1.05, 4.6); p = mix(p, to, k) }
    go(pose.split[i], WT.split - .25); go(pose.talk[i], WT.talk - .35); go(pose.hold[i], WT.budget - .35)
    p = add(p, [drift(w * .9, j) * .16, drift(w * .8, j + 4) * .15, drift(w * .7, j + 8) * .22])
    const b = w - T.burst; if (b < 3) { const k = E.outX(clamp(b / 1.15)) * .86 + .14 * E.io2(clamp(b / 3)); p = mul(p, k) }
    return p
  }
  const front = [PHONE[0], PHONE[1] + 1.0, 2.6]
  function agentAt(i, w) {
    let p = agentBase(i, w), r = R0[i]
    if (w >= wPhone - .2) { // line up around the phone, then dive in
      const a = i / 5 * TAU + .5, q = P ? [[-2.0, 2.0, -2.15, 2.15, 0][i], PHONE[1] + [3.3, 3.5, .5, .2, 4.3][i], 1.2] : [PHONE[0] + Math.cos(a) * 3.1, Math.sin(a) * 2.5, 1.5 + Math.sin(a * 2) * .4]
      p = mix(p, q, spring(w - wPhone + .1 - i * .03, .9, 4.2))
      const ab = wAbs.find(x => x.who === i), k = seg(w, ab.w - .55, ab.w)
      if (k > 0) { const e = E.in3(k), up = mix(p, front, E.io2(k)); p = mix(up, landingPoint(i), e); r *= mix(1, .55, E.in2(k)) }
      if (w > ab.w) r = r * .55 * (1 - E.out3(seg(w, ab.w, ab.w + .16)))
    }
    for (const m of landings) if (m.to === i && w > m.land) r *= 1 + .10 * ring(w - m.land, 3.4, 5.5) * (w - m.land < 1.4 ? 1 : 0)
    for (const m of landings) if (m.from === i) { const u = w - (m.land - m.dur); if (u > 0 && u < 1) r *= 1 - .07 * Math.sin(Math.PI * clamp(u / .4)) }
    return { p, r }
  }
  function landingPoint(i) { return [PHONE[0] + [0, -.55, .6, -.3, .45][i] * PS, PHONE[1] + [0, .9, .2, -.9, -1.5][i] * PS, PHONE[2] + .05] }
  function messageAt(m, w) {
    const x = (w - (m.land - m.dur)) / m.dur; if (x <= 0 || x >= 1.18) return null
    const a = agentAt(m.from, w), b = agentAt(m.to, w), d = sub(b.p, a.p), n = norm(d), L = len(d), R = .235 * (P ? .95 : 1)
    const s0 = a.r * .55 / L, s1 = 1 - b.r * .5 / L, g = x < .18 ? 0 : E.io2(clamp((x - .18) / .82)), s = mix(s0, s1, g)
    const at = u => add(a.p, mul(d, mix(s0, s1, clamp(u))))
    const r = R * (x < .18 ? .5 + .5 * E.out2(x / .18) : x > 1 ? 1 - E.in2(clamp((x - 1) / .18)) : 1), v = Math.sin(Math.PI * g)
    // the thread shoots out ahead of the bead and is drawn in after it
    const reach = E.out3(clamp(x / .34)), pull = E.io3(clamp((x - .5) / .55)), th = [at(pull * .98), at(reach), .046 * clamp((1.16 - x) * 6)]
    return { p: at(g), tail: at(g - .06 * v), r, g, x, th }
  }

  // ---- one frame of the world ----
  function scene(t, s) {
    const w = world(t), push = (a, r, b, rb, c, dens = 1) => s.drop(a, r, c, { tail: b, tailRadius: rb ?? r, density: dens })
    s.w = w; s.cam.focus = D; s.phone.pos = PHONE; s.phone.s = PS
    const cam = s.cam, ripple = (x, y, at, amp) => { const a = t - at; if (a > 0 && a < 3.2) s.rip.unshift([x, y, a, amp]) }
    const wobble = [drift(t * .5, 1) * .10, drift(t * .45, 2) * .08, 0]

    if (t < T.pill) { // ---- one drop
      const cy = hex(CYAN), near = P ? 9.5 : 5.0
      cam.pos = [0, 0, kf(t, [[0, near], [1.9, near * 1.04, E.lin], [2.0, near * 1.05, E.lin], [3.3, D, E.out5]])]
      if (t < T.pinch) { const g = E.in2(t / T.pinch), y = mix(P ? 1.75 : 1.5, 1.2, g) + .02 * Math.sin(t * 9), r = mix(.34, .56, E.io2(clamp(t / 1.3))); push([0, y, 0], r, [0, 4.2, 0], mix(.62, .035, E.out3(clamp(t / T.pinch))), cy); push([0, 4.4, 0], .8, null, null, cy); }
      else if (t < T.land) { const u = t - T.pinch, y = 1.2 - .5 * 9.6 * u * u; push([0, y, 0], .58, [0, y + mix(1.9, .75, E.out3(clamp(u / .22))), 0], mix(.05, .10, clamp(u * 4)), cy); push([0, 4.4 + u * 1.4, 0], .8, [0, 4.4 - .8 + u * 3, 0], .1, cy) }
      else { const u = t - T.land, q = ring(u, 2.5, 2.6) * .55, r = mix(.58, P ? .80 : .98, spring(u, 1.6, 4)), lx = P ? 2.6 : 5.0
        const x = kf(t, [[2.9, 0], [3.5, -lx, E.io3], [5.1, lx, E.ioS], [5.75, 0, E.io3]]), y = kf(t, [[2.9, 0], [3.5, P ? -1.2 : -.36, E.io3], [5.1, P ? -1.2 : -.36], [5.75, 0]]) + .08 * Math.sin(t * 2.2)
        const vx = (kf(t + .02, [[2.9, 0], [3.5, -lx, E.io3], [5.1, lx, E.ioS], [5.75, 0, E.io3]]) - x) / .02
        const sx = Math.abs(q) * .9, dir = q > 0 ? [sx, 0, 0] : [0, sx, 0], st = [clamp(vx * .035, -.5, .5), 0, 0]; const z = .9
        push([x + dir[0] / 2 + st[0] / 2, y + dir[1] / 2, z], r * (1 - Math.abs(q) * .22), [x - dir[0] / 2 - st[0] / 2, y - dir[1] / 2, z], r * (1 - Math.abs(q) * .22) * (1 - Math.abs(st[0]) * .25), cy, .55); s.clear = .55 }
      { const cyy = (P ? .5 : .62) * (1 - E.io3(seg(t, 1.35, 2.05))); cam.pos[1] = cyy; cam.tgt = [0, cyy, 0] } s.wob = .012; s.lit = mix(2.4, 1.6, seg(t, 2, 3)); ripple(0, 0, T.land, 1.25); s.bg.dots = seg(t, 2, 2.2); s.glow = mix(.35, 1, seg(t, 2, 2.6)); cam.ap = .03
    } else if (t < T.burst) { // ---- the goal, then the breath before the burst
      const hx = P ? 3.45 : 4.75, o = spring(t - T.pill, 1.5, 6.2), shut = E.io3(seg(t, T.gather, T.gather + .5)), k = o * (1 - shut)
      const tap = seg(t, T.send, T.send + .1) * (1 - seg(t, T.send + .1, T.send + .3)), hy = P ? .52 : .60
      const tremble = seg(t, 10.8, T.hush), sq = E.io2(seg(t, T.hush, T.hush + .3)), last = E.in3(seg(t, T.burst - .1, T.burst)), rb = mix(P ? .92 : 1.05, .62, sq) + .1 * last
      const mac = E.io3(seg(t, 6.05, 6.75)) * (1 - E.io3(seg(t, 9.15, 9.95))), cx = kf(t, [[6.2, P ? -2.0 : -3.0], [9.2, P ? 1.0 : 1.35, E.ioS]]) * mac; cam.tgt = [cx, .02, .3]; cam.pos = [cx * .82 - (P ? .5 : 1.0) * mac, -(P ? .5 : .75) * mac, D - .5 * seg(t, 6, 10) - (P ? 8.8 : 6.3) * mac - (P ? 6.4 : 4.6) * E.io3(seg(t, 10.3, T.hush)) + .4 * sq]; s.wob = .012 + .055 * tremble * (1 - sq); s.lit = 1.5
      s.box = { on: shut < .985, pos: [0, 0, .3], size: [Math.max(hx * k - .02, .001), Math.max(.12 * k, .001), .02 * k], r: mix(P ? .80 : .98, hy - .12, clamp(k)) - .05 * tap, rot: rot(0, .03 * Math.sin(t)), col: [...mix(hex(CYAN), [.24, .38, .58], clamp(k * 1.2)), clamp((k - .7) / .25)], tex: [hx * 2 + 2 * hy - .3, (hx * 2 + 2 * hy - .3) * 280 / 1920] }
      if (t > T.gather) { const spin = (t - T.gather) ** 2 * 3.1, g = E.out3(seg(t, T.gather + .2, T.gather + .8)); push([0, 0, .3], rb * .72 * shut, null, null, mix(hex(CYAN), [.9, .95, 1], .3))
        for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + spin, e = .5 * rb * (1 + .1 * Math.sin(t * 40 + i * 2) * tremble * (1 - sq)); push([Math.cos(a) * e, Math.sin(a) * e, .3 + .35 * Math.sin(a * 2 + 1) * rb], rb * .56 * g, null, null, C[i]) } }
      s.k = .42; cam.focus = Math.hypot(...sub(cam.pos, cam.tgt)) - .2; ripple(0, 0, T.send, .55); s.glow = 1 + tremble * .7 - sq * .9; s.env = 1 - .45 * sq; cam.ap = mix(.03, .085, mac); cam.roll = -.05 * E.io2(seg(t, 10.3, 12))
      s.fx.vig = mix(.55, .95, tremble)
    } else if (t < T.icons) { // ---- the swarm
      const b = t - T.burst, end = seg(t, T.icons - .42, T.icons)
      for (let i = 0; i < 5; i++) { const { p, r } = agentAt(i, w), sp = agentAt(i, w - .05).p, v = b < 1 ? sub(p, sp) : [0, 0, 0]; push(p, Math.max(r, 0), sub(p, mul(v, .9)), Math.max(r, 0) * (b < 1 ? .72 : 1), C[i]) }
      if (w < 15) for (let i = 0; i < 21; i++) { const a = hash(i, 1) * TAU, e = hash(i, 2) * 2 - 1, sp = 3.2 + hash(i, 3) * 7, u = b, tr = sp * (1 - Math.exp(-u * 1.9)) / 1.9 * 1.5, q = [Math.cos(a) * tr * (P ? .62 : 1.15), Math.sin(a) * tr * (P ? 1.2 : .7) - .35 * u * u, e * tr * .8], q0 = mul(q, 1 - .16 * Math.exp(-u * 1.5)), r = (.09 + .17 * hash(i, 4)) * (1 - E.in2(seg(u, .7 + hash(i, 5), 1.9 + hash(i, 5)))); push(q, r, q0, r * .4, C[i % 5]) }
      // eight fixed slots, so a drop keeps its place in the list across the shutter
      else for (let k = 0; k < 8; k++) { const id = landings.findIndex((m, n) => n % 8 === k && w > m.land - m.dur && w < m.land + m.dur * .18), m = landings[id], q = m && messageAt(m, w)
        if (q) { push(q.th[0], q.th[2], q.th[1], q.th[2] * .8, mix(C[m.from], C[m.to], .5), 1.3); push(q.p, q.r, q.tail, q.r * .5, mix(C[m.from], C[m.to], E.io2(clamp(q.g * 1.3 - .3))), 1.1) } else { push([0, -90, 0], 0, null, null, C[0]); push([0, -90, 0], 0, null, null, C[0]) } }
      ripple(0, 0, T.burst, 1.6); for (const m of landings) { const at = real(m.land); if (t > at && t - at < 1.3 && (t < T.pause || t > T.resume)) { const p = agentAt(m.to, w).p; ripple(p[0] * 1.4, p[1] * 1.4, at, .34) } }
      if (t > T.pause) ripple(0, 0, T.pause, .5); if (t > T.resume) ripple(0, 0, T.resume, .8)
      s.k = mix(.62, .32, seg(b, .1, 1.0)); s.wob = .018 + .05 * Math.exp(-b * 3)
      // camera: kick back on the burst, lean into each act, circle the frozen swarm
      const fz = seg(t, T.pause, T.resume), orbit = Math.sin(Math.PI * E.io2(fz)), yaw = kf(t, [[12, 0], [15.6, .05], [16.8, -.34], [19.6, .02], [20.8, .42], [23.6, -.06], [24.8, 0]]) + orbit * (P ? .55 : .66), pitch = kf(t, [[12, 0], [16, .04], [17, .14], [19.6, .04], [20.8, -.10], [23.6, .10], [24.8, 0]]) + orbit * .16
      const dist = D * (kf(t, [[12, .78], [12.9, 1.03, E.outX], [16, 1.0], [19.8, .96], [21, .97], [23.9, .93], [24.8, 1.0], [26, .985], [28.6, 1.0]]) - orbit * .16)
      const shake = Math.exp(-b * 6) * .22; cam.tgt = add(wobble, [shake * Math.sin(b * 71), shake * Math.cos(b * 83), 0]); if (t > 28) { const k = E.io2(seg(t, 30.2, 32)), z = E.in4(end); cam.tgt = mix(cam.tgt, add(PHONE, [0, .1, 0]), k * (P ? .12 : .16) + z * .5) }
      cam.pos = add(cam.tgt, [Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist * (1 - .5 * E.in4(end))]); cam.focus = dist; cam.ap = mix(.03, P ? .16 : .13, seg(t, 14, 17)) * (t > 28 ? mix(1, .3, seg(t, 28, 29)) : 1); cam.roll = orbit * -.10 + .02 * drift(t * .4, 5)
      if (t > T.pause - .02 && t < T.resume + .5) { const c = orbit * .0 + seg(t, T.pause, T.pause + .1) * (1 - seg(t, T.resume, T.resume + .25)); s.env = 1 - .28 * c; s.fx.vig = .55 + .35 * c; s.expo = 1 - .12 * c }
      s.lit = 1.65; s.fx.flash = .9 * Math.exp(-b * 22) + .04 * (t > T.pause ? Math.exp(-(t - T.pause) * 16) : 0); s.fx.flashCol = [.75, .93, 1]; s.fx.ca = .010 + .05 * Math.exp(-b * 4) + .012 * orbit; s.fx.bloom = .16 + .25 * Math.exp(-b * 3)
      // budget chip: the goal's glass pill, back as the owner's control
      const cIn = spring(t - T.budget, 1.7, 6.5) * (1 - E.in3(seg(t, T.phone - .15, T.phone + .2)))
      if (cIn > .01 && t < T.phone + .25 && t > T.budget) { const press = Math.max(ring(t - T.pause, 2, 14) * (t > T.pause ? 1 : 0), ring(t - T.resume, 2, 14) * (t > T.resume ? 1 : 0)), hx = P ? 2.35 : 2.75; const hy = P ? .5 : .56
        // stays square to the lens while the camera circles
        const f = norm(sub(cam.tgt, cam.pos)), rt = norm(cross(f, [Math.sin(cam.roll), Math.cos(cam.roll), 0])), up = cross(rt, f), dd = D * .80, y0 = P ? -2.95 : -2.18, at = add(add(cam.pos, mul(f, dd)), mul(up, y0 - 1.6 * (1 - Math.min(cIn, 1.2))))
        s.box = { on: true, pos: at, size: [hx * clamp(cIn, .02, 1.1), .1, .02], r: hy - .1 - .03 * press, rot: [...rt, ...up, ...mul(f, -1)], col: [.24, .38, .58, clamp((cIn - .6) / .3)], tex: [hx * 2 + 2 * hy - .24, (hx * 2 + 2 * hy - .24) * 280 / 1100] } }
      if (t > T.phone - .3) { const i = spring(t - T.phone + .15, 1.05, 4.4), op = spring(t - T.open, 1.1, 5), out = E.in3(end); s.phone = { on: true, s: PS * (1 + .03 * ring(t - T.open, 2, 5) * (t > T.open ? 1 : 0)), rot: rot(mix(-1.5, mix(P ? -.22 : -.36, P ? .08 : .12, op), i) + .03 * Math.sin(t * 1.3), .06 * (1 - op) + .02 * Math.sin(t * 1.1), mix(.5, mix(.05, -.015, op), i)), pos: add(PHONE, [0, -9 * (1 - i) - ABSORB.reduce((q, a) => q + .05 * ring(t - a.t, 4, 9) * (t > a.t ? 1 : 0), 0), 0]) } 
        ABSORB.forEach(a => ripple(PHONE[0], PHONE[1], a.t, a.who ? .3 : 1.2)) ; if (t > T.open) s.fx.bloom += .5 * Math.exp(-(t - T.open) * 5); s.k = .2 }
      if (t > T.icons - .5) { s.bg.b = linear(hex(ICONS[0].color)); const x = P ? 0 : -3.75; s.bg.wipe = [mix(PHONE[0], x, .0) * 1.5, PHONE[1] * 1.5, 22 * E.in4(end)] }
    } else if (t < T.logo) { // ---- what it can do, one beat each, then what is yours
      const own = t >= T.own, list = own ? OWN : ICONS, i = clamp(Math.floor((t - list[0].t) / (own ? 1 : .5)), 0, list.length - 1), it = list[i], u = t - it.t, prev = i ? list[i - 1] : own ? ICONS[7] : null
      const pos = P ? [0, 2.55, 0] : [-4.15, 0, 0], k = prev ? E.out3(clamp(u / .24)) : 1, col = hex(own ? it.color : '#FFFFFF'), kick = ring(u, 2.4, 5)
      const inh = E.in3(seg(t, T.inhale, T.inhale + .5)), hold = seg(t, T.inhale + .5, T.logo)
      const tint = (x, q) => q === own && x ? [hex(x.glass || x.color), hex(x.glass2 || x.color2)] : [hex(ICONS[7].glass), hex(ICONS[7].glass2)], from = tint(prev, own ? !!i : own), to = tint(it, own), c1 = mix(from[0], to[0], k), c2 = mix(from[1], to[1], k)
      s.icon = { on: true, pos: mix(add(pos, [0, .12 * kick, 0]), [0, P ? 2.0 : 1.05, 0], inh), a: (prev || it).icon, b: it.icon, m: k, s: (own ? 1.62 : 1.85) * (1 + .10 * kick) * (own || i ? 1 : spring(u + .06, 2, 7)), rot: rot(-.42 * kick + .30 * Math.sin(t * 1.9 + 1), .16 * Math.sin(t * 2.3) + .1 * kick, .10 * kick), col: [...c1, 1], col2: [...c2, 1] }
      if (inh > 0) { push(s.icon.pos, .60 * E.io2(seg(inh, .35, 1)) * (1 - .16 * E.io2(hold)), null, null, hex(MINT)); s.icon.a = 'Check'; s.icon.b = 'Drop'; s.icon.m = inh; s.icon.s = mix(1.62, .62, inh) * (1 - .16 * E.io2(hold)); s.icon.rot = rot(0); s.icon.fat = 0 }
      // droplets thrown off by each change
      for (let j = 0; j < 9; j++) { const a = hash(j, i + 3) * TAU, sp = 2.6 + 3.2 * hash(j, i + 9), r = (.08 + .15 * hash(j, i)) * (1 - E.in2(clamp(u / (own ? .8 : .46)))), d = 1.0 + sp * (1 - Math.exp(-u * 3)) * .45, q = add(pos, [Math.cos(a) * d, Math.sin(a) * d, (hash(j, 8) - .5) * 1.4]); push(q, inh ? 0 : r, add(pos, [Math.cos(a) * (d - .35 * Math.exp(-u * 4)), Math.sin(a) * (d - .35 * Math.exp(-u * 4)), (hash(j, 8) - .5) * 1.4]), r * .5, to[0], 1) }
      const lc = linear(hex(own ? '#050608' : it.color)); s.bg.b = own ? NIGHT : lc; s.bg.a = own ? (i ? NIGHT : linear(hex(ICONS[7].color))) : prev ? linear(hex(prev.color)) : lc; s.bg.wipe = [pos[0] * 1.45, pos[1] * 1.45, own && i ? 40 : prev ? 24 * E.out2(clamp(u / .34)) : 40]; s.bg.dots = own ? 1 : 0; s.glow = own ? 1.1 : 0
      ripple(pos[0] * 1.45, pos[1] * 1.45, it.t, own ? 1 : 0); s.k = .3; s.wob = .012; s.lit = own ? 2.1 : 1.75; s.env = own ? 1.1 : 1.05; s.fx.bloom = own ? .16 : .07; s.fx.vig = own ? .55 : .25; s.fx.flash = 0; cam.ap = .02
      cam.pos = [wobble[0], wobble[1], D * (1 - .02 * kick - .05 * seg(t, 32, 36) + .05 * seg(t, 36, 36.3)) - (P ? 3 : 1.8) * E.io2(seg(t, T.inhale, T.logo))]; cam.tgt = [0, 0, 0]
    } else { // ---- the name
      const u = t - T.logo, pos = [0, P ? 2.0 : 1.05, 0], on = spring(u, 1.25, 4.6), green = linear(hex('#17221E')), y = kf(t, [[40, 0], [40.35, 0], [41.2, 1, E.io3]]), at = add(pos, [0, y * (P ? .5 : .35), 0])
      const br = 1 + .012 * Math.sin(u * 1.6) + (t > T.last ? .05 * ring(t - T.last, 2.6, 5) - .05 * Math.exp(-(t - T.last) * 30) : 0)
      s.icon = { on: true, pos: at, a: 'Drop', b: 'Logo', m: E.out3(clamp(u / .3)), s: mix(.52, P ? 1.55 : 1.42, on) * br, rot: rot(.75 * Math.exp(-u * 1.6) * Math.cos(u * 4) + .20 * Math.sin(u * .9), .05 * Math.sin(u * 1.2) + .25 * Math.exp(-u * 2) * Math.sin(u * 5)), col: [...hex(MINT), 1], col2: [...hex('#4FE0EC'), 1] }
      for (let i = 0; i < 5; i++) { const a0 = i / 5 * TAU + .4, h = E.io3(seg(t, 41.1 + i * .16, 41.95 + i * .13)), e = mix(E.outX(clamp(u / .9)) * (P ? 3.0 : 4.3), .3, h), a = a0 + u * .9 + h * 1.6, q = [at[0] + Math.cos(a) * e * (P ? 1 : 1.25), at[1] + Math.sin(a) * e * (P ? 1.1 : .62), Math.sin(a + 1) * e * .35], a2 = a - .16, q2 = [at[0] + Math.cos(a2) * e * (P ? 1 : 1.25), at[1] + Math.sin(a2) * e * (P ? 1.1 : .62), Math.sin(a2 + 1) * e * .35], r = (.30 + .05 * hash(i, 1)) * (1 - E.in2(seg(h, .85, 1))); push(q, r, q2, r * .45, C[i]) }
      if (u < 2.2) for (let j = 0; j < 14; j++) { const a = hash(j, 21) * TAU, sp = 3 + 7 * hash(j, 22), d = sp * (1 - Math.exp(-u * 2.2)) * .62, r = (.07 + .13 * hash(j, 23)) * (1 - E.in2(clamp(u / (1 + hash(j, 24))))); push(add(at, [Math.cos(a) * d * (P ? .7 : 1.3), Math.sin(a) * d * .8, (hash(j, 25) - .5) * 3]), r, add(at, [Math.cos(a) * d * .86 * (P ? .7 : 1.3), Math.sin(a) * d * .8 * .86, (hash(j, 25) - .5) * 2.6]), r * .4, hex(MINT)) }
      s.bg.a = NIGHT; s.bg.b = mul(green, .85); s.bg.wipe = [at[0], at[1], 26 * E.out3(clamp(u / .9))]; ripple(at[0], at[1], T.logo, 1.7); ripple(at[0], at[1], 42.0, .7); ripple(at[0], at[1], T.last, .9); for (let i = 0; i < 5; i++) ripple(at[0], at[1], 41.95 + i * .13, .22)
      s.k = .3; s.wob = .012; s.lit = 2.3; s.env = 1.15; cam.ap = .02; cam.pos = add(wobble, [.35 * Math.sin(u * .35), .1, D * (kf(t, [[40, .80], [40.9, 1.0, E.outX], [47, .955, E.lin]]))]); s.glow = .9; s.fx.flash = .7 * Math.exp(-u * 18); s.fx.flashCol = [.66, .93, .81]; s.fx.ca = .010 + .04 * Math.exp(-u * 4); s.fx.fade = 1 - E.io2(seg(t, T.out, DURATION - .15))
    }
    if (cam.focus === D && t < T.pill) cam.focus = cam.pos[2] - .3
  }
  const project = (s, p) => s.project(p)
  const typeOn = t => [[T.words1 - .1, 6.4], [T.burst, 16.6], [T.logo, DURATION]].some(([a, b]) => t >= a && t < b)

  // ---- everything drawn with type and vectors ----
  function paint(t, s, layers) {
    const w = s.w
    if (typeOn(t)) { const x = layers.begin('type')
      if (t < 7) { const o = { t, out: 5.55, color: '#F2F4F8' }; if (P) { ty.line(x, 'It starts with', 0, -330, { ...o, in: 2.35, size: 74, weight: 400, stag: .018, color: '#949EB0' }); ty.line(x, 'one', 0, -120, { ...o, in: 2.5, size: 330, stag: .05 }); ty.line(x, 'goal.', 0, 190, { ...o, in: 2.6, size: 330, stag: .05 }) } else { ty.line(x, 'It starts with', 0, -190, { ...o, in: 2.35, size: 70, weight: 400, stag: .018, color: '#949EB0' }); ty.line(x, 'one goal.', 0, 45, { ...o, in: 2.5, size: 330, stag: .045 }) } }
      else if (t < 17) { const o = { t, out: 15.45, color: '#F2F4F8', stag: .03, dur: .5 }; if (P) { ty.line(x, 'A whole', 0, -150, { ...o, in: 12.12, size: 250 }); ty.line(x, 'swarm.', 0, 120, { ...o, in: 12.25, size: 256 }) } else ty.line(x, 'A whole swarm.', 0, 0, { ...o, in: 12.12, size: 214 }) }
      else { const k = { t, color: '#F2F4F8' }; ty.line(x, 'Swarmory', 0, P ? 150 : 188, { ...k, in: 40.5, size: P ? 184 : 200, stag: .045, dur: .6 }) } }
    // the glass pill's face
    if (s.box.on) { const x = layers.begin('pill'); if (t < T.burst) { const n = KEYS.filter(k => k.t <= t).length, str = GOAL.slice(0, n), fs = P ? 122 : 100; x.font = `400 ${fs}px Roboto`; x.textBaseline = 'middle'
        const go = 1 - seg(t, T.gather, T.gather + .15); x.globalAlpha = go; if (!n) { x.fillStyle = '#949EB0'; x.fillText('Message the agent', 120, 146) } x.fillStyle = '#F2F4F8'; x.fillText(str, 120, 146); const cx = 120 + (n ? x.measureText(str).width : 0) + 8; if (n && t < 9.6 || Math.floor(t * 2) % 2 === 0) { x.fillStyle = CYAN; x.fillRect(cx, 84, 7, 118) }
        const pr = seg(t, T.send, T.send + .07) * (1 - seg(t, T.send + .1, T.send + .25)), sc = (.75 + .25 * spring(t - 9.25, 2.4, 8) * (n > 0)) * (1 - .14 * pr), r = 96 * sc; x.fillStyle = n ? CYAN : '#143F53'; x.beginPath(); x.arc(1770, 140, r, 0, TAU); x.fill(); drawIcon(x, 'Send', 1774, 140, 108 * sc, n ? '#14151A' : '#65DBFF'); x.globalAlpha = 1 }
      else { const spend = kf(w, [[12, .02], [24, .62], [26.05, .84], [26.6, .92], [28, 1.06]]), paused = t >= T.pause && t < T.resume; x.save(); x.scale(1920 / 1100, 1); x.textBaseline = 'middle'
        x.fillStyle = paused ? '#FFB74D' : CYAN; x.beginPath(); x.arc(100, 140, 22, 0, TAU); x.fill(); x.font = '500 92px Roboto'; x.fillStyle = '#F2F4F8'; x.fillText(`$${spend.toFixed(2)}`, 156, 146); const nw = x.measureText('$0.00').width; x.fillStyle = '#AEB7C7'; x.fillText(' / $2.00', 156 + nw, 146)
        const pr = Math.max(...[T.pause, T.resume].map(a => seg(t, a - .04, a) * (1 - seg(t, a + .05, a + .22)))), r = 98 * (1 - .13 * pr); x.fillStyle = paused ? CYAN : '#1B5570'; x.beginPath(); x.arc(966, 140, r, 0, TAU); x.fill(); const ic = paused ? '#14151A' : '#FFFFFF'; x.fillStyle = ic
        if (paused) { x.beginPath(); x.moveTo(940, 98); x.lineTo(1010, 140); x.lineTo(940, 182); x.closePath(); x.lineJoin = 'round'; x.lineWidth = 14; x.strokeStyle = ic; x.stroke(); x.fill() } else { x.beginPath(); x.roundRect(932, 98, 24, 84, 12); x.roundRect(976, 98, 24, 84, 12); x.fill() } x.restore() } }
    if (s.phone.on) { paintPhone(layers.begin('screen'), 804, 1824, t, { drawIcon, AGENTS, ABSORB, T, land: i => { const p = landingPoint(i); return [(p[0] - PHONE[0]) / PS / 2.68 + .5, .5 - (p[1] - PHONE[1]) / PS / 6.08] } }) }
    // HUD, in front of everything
    hud(layers.begin('hud'), t, s, w)
  }
  function hud(x, t, s, w) {
    const cx = VW / 2, cy = VH / 2, white = '#F2F4F8', dim = '#949EB0', L = P ? 86 : 132
    const two = (a, b, ti, to, side = 'l', y = 0) => { const X = P ? 86 : side === 'l' ? L : 1150, o = { t, out: to, color: white, align: 'left', stag: .02, dur: .45, size: P ? 132 : side === 'l' ? 138 : 130 }; const Y = P ? 330 : cy - 70 + y; ty.line(x, a, X, Y, { ...o, in: ti }); ty.line(x, b, X, Y + (P ? 144 : 150), { ...o, in: ti + .14 }) }
    if (t > 13.7 && t < 29.2) labels(x, t, s, w)
    if (t > 15.8 && t < 20) two('They split', 'the work.', 16.05, 19.5)
    if (t > 19.9 && t < 24) two('They talk', 'it through.', 20.05, 23.5, 'r')
    const top = (a, ti, to) => ty.line(x, a, cx, P ? 330 : 150, { t, in: ti, out: to, size: P ? 104 : 116, color: white, stag: .016, dur: .42 })
    if (t > 23.9 && t < 26) top('You set the budget.', 24.05, 25.72)
    if (t > 25.9 && t < 28.2) top('You press pause.', 26.0, 27.55)
    if (t > 28 && t < 32.1) { if (P) { const o = { t, color: white, align: 'center', stag: .016, dur: .42, size: 104, out: 31.5 }; ty.line(x, 'One result.', cx, 316, { ...o, in: 28.2 }); ty.line(x, 'Yours to open.', cx, 430, { ...o, in: 30.05, color: '#FFC94D' }) } else { const o = { t, color: white, align: 'left', stag: .02, dur: .45, size: 138, out: 31.5 }; ty.line(x, 'One result.', L, cy - 60, { ...o, in: 28.2 }); ty.line(x, 'Yours to open.', L, cy + 92, { ...o, in: 30.05, size: 108, color: '#FFC94D' }) } }
    if (t > 16 && t < 32) { x.font = `400 ${P ? 26 : 22}px Roboto`; x.textAlign = P && t > 24 ? 'center' : 'left'; x.textBaseline = 'alphabetic'; x.fillStyle = dim; x.globalAlpha = .8 * seg(t, 16.2, 16.8) * (1 - seg(t, 31.3, 31.6)); x.fillText('Simulated run. Time shortened.', P ? (t > 24 ? cx : 86) : L, P ? 226 : 1052); x.globalAlpha = 1 }
    // tap marks on the two buttons a person presses
    for (const [at, px, py] of [[T.send, 0, 0], [T.pause, 1, 0], [T.resume, 1, 0]]) { const u = t - at; if (u < -.28 || u > .5) continue; let p; if (!px) { const q = s.box; p = project(s, add(q.pos, [q.tex[0] * (1770 / 1920 - .5), 0, .6])) } else if (s.box.on) { const q = s.box; p = project(s, add(q.pos, add(apply(q.rot, [q.tex[0] * (966 / 1100 - .5), 0, .5]), [0, 0, 0]))) } else continue
      const a = u < 0 ? E.out3(1 + u / .28) : 1 - E.out2(u / .45); x.save(); x.globalAlpha = a * .5; x.fillStyle = '#fff'; x.beginPath(); x.arc(p[0], p[1], u < 0 ? mix(58, 30, E.out3(1 + u / .28)) : 30 + 14 * u, 0, TAU); x.fill(); if (u > 0) { x.globalAlpha = a * .8; x.lineWidth = 5 * a; x.strokeStyle = '#fff'; x.beginPath(); x.arc(p[0], p[1], 34 + 130 * E.out3(u / .5), 0, TAU); x.stroke() } x.restore() }
    if (t >= T.icons && t < T.own + .2) { // one word a beat, rolling like a counter
      const i = clamp(Math.floor((t - T.icons) / .5), 0, 7), u = t - ICONS[i].t,  X = P ? cx : 780, Y = P ? 1220 : cy + 4, roll = P ? 260 : 330; x.save(); x.beginPath(); x.rect(0, Y - roll * .62, VW, roll * 1.24); x.clip()
      const word = (k, y, v, a) => { const n = Math.abs(v) > 6 ? 7 : 1; for (let j = 0; j < n; j++) { x.globalAlpha = a / n * (n > 1 ? 1.35 : 1); ty.plain(x, ICONS[k].word, X, Y + y + v * (j / Math.max(n - 1, 1) - .5), { size: Math.min(P ? 128 : 168, (P ? 940 : VW - 780 - 110) / ty.width(ICONS[k].word)), color: INK, align: P ? 'center' : 'left' }) } x.globalAlpha = 1 }
      const pos = q => roll * (1 - E.out5(clamp(q / .30))), v = (pos(u + 1 / 60) - pos(u)); if (t < T.own) { word(i, pos(u), v * 1.1, 1); if (i) word(i - 1, pos(u) - roll, v * 1.1, 1) } x.restore()
      // beat ticks: which of the eight we are on
      if (t < T.own) for (let k = 0; k < 8; k++) { const on = k === i ? E.out3(clamp(u / .2)) : k === i - 1 ? 1 - E.out3(clamp(u / .2)) : 0, y0 = P ? 1450 : 900, gap = 34, wd = 14 + 44 * on; let X0 = P ? cx - 151 : X + 6; for (let q = 0; q < k; q++) { const o2 = q === i ? E.out3(clamp(u / .2)) : q === i - 1 ? 1 - E.out3(clamp(u / .2)) : 0; X0 += 14 + 44 * o2 + 20 } x.globalAlpha = .35 + .65 * on; x.fillStyle = INK; x.beginPath(); x.roundRect(X0, y0, wd, 14, 7); x.fill() } x.globalAlpha = 1 }
    if (t >= T.own && t < T.inhale + .5) for (const o of OWN) { if (t < o.t || t > o.t + 1.25) continue; const X = P ? cx : 780, al = P ? 'center' : 'left', out = o.t + .84; ty.line(x, o.a, X, P ? 1190 : cy - 26, { t, in: o.t - .02, out, size: P ? 118 : 128, color: white, align: al, stag: .012, dur: .34 }); ty.line(x, o.b, X, P ? 1310 : cy + 98, { t, in: o.t + .10, out, size: P ? 46 : 50, weight: 400, color: o.color, align: al, stag: .004, dur: .3 }) }
    if (t > T.tag - .1) { const y = P ? 1262 : 870; ty.line(x, 'One goal. A whole swarm.', cx, y, { t, in: T.tag, size: P ? 62 : 58, weight: 400, color: MINT, stag: .016, dur: .5 })
      ty.line(x, 'Coming soon to Android', cx, y + (P ? 96 : 78), { t, in: T.soon, size: P ? 46 : 40, weight: 700, color: white, stag: .010, dur: .5 })
      x.globalAlpha = E.out2(seg(t, 43.6, 44.4)); x.font = `400 ${P ? 25 : 21}px Roboto`; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = '#8FA39A'; const note = P ? ['Agent swarms and some other features need', 'Swarmory Pro, a one-time purchase.', 'Your provider bills model usage.'] : ['Agent swarms and some other features need Swarmory Pro, a one-time purchase. Your provider bills model usage.']; note.forEach((n, i) => x.fillText(n, cx, (P ? 1462 : 1038) + i * 34)); x.globalAlpha = 1 }
  }
  function labels(x, t, s, w) {
    const frozen = seg(t, T.pause, T.pause + .12) * (1 - seg(t, T.resume, T.resume + .3)), gone = 1 - seg(t, T.phone - .1, T.phone + .25)
    AGENTS.forEach((a, i) => { const q = agentAt(i, w), p = project(s, add(q.p, [0, 0, 0])), on = E.back(seg(t, T.names + i * .25, T.names + i * .25 + .32)), al = clamp(on) * gone * (1 - frozen); if (al <= .01) return
      const task = TASKS.find(m => m.to === i), done = task && w > task.land && w < 23.9, y = p[1] + q.r * p[2] + 34; x.save(); x.globalAlpha = al; x.translate(p[0], y + 16 * (1 - on)); x.textAlign = 'center'; x.textBaseline = 'middle'
      x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = 14 * S; x.font = `500 ${P ? 36 : 33}px Roboto`; x.fillStyle = '#F2F4F8'; x.fillText(a.name, 0, 0); x.shadowBlur = 0
      if (done) { const u = w - task.land, str = a.task.slice(0, Math.ceil(clamp(u / .4) * a.task.length)), ex = 1 - seg(w, 19.5, 19.8); x.globalAlpha = al * clamp(u / .1) * ex; x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = 12 * S; x.font = `400 ${P ? 31 : 28}px Roboto`; x.fillStyle = a.color; x.fillText(str, 0, 40) } x.restore() })
    // what they say to each other, at the drop's landing
    for (const m of TALK) if (m.say) { const u = w - m.land + .15, next = TALK.find(n => n.say && n.to === m.to && n.land > m.land), life = Math.min(1.35, next ? next.land - m.land : 9); if (u < 0 || u > life) continue; const q = agentAt(m.to, w), p = project(s, q.p), k = spring(u, 2.2, 9), o = 1 - seg(u, life - .25, life); x.save(); x.globalAlpha = clamp(u / .1) * o * (1 - frozen); const fs = P ? 35 : 32; x.font = `500 ${fs}px Roboto`; const tw = x.measureText(m.say).width, bw = tw + 52, bh = fs + 34; let bx = clamp(p[0], bw / 2 + 40, (P ? VW - 40 : 1090) - bw / 2), by = p[1] - q.r * p[2] - bh / 2 - 22; x.translate(bx, by + bh / 2); x.scale(k, k); x.translate(0, -bh / 2)
      x.fillStyle = AGENTS[m.from].color; x.beginPath(); x.roundRect(-bw / 2, -bh / 2, bw, bh, [26, 26, 26, 8]); x.fill(); x.fillStyle = '#14151A'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(m.say, 0, 2); x.restore() }
  }
  return { scene, paint }
}

const roboto = [[400, 'Regular'], [500, 'Medium'], [700, 'Bold']].map(([weight, name]) => ({ family: 'Roboto', weight, src: `fonts/Roboto-${name}.ttf` }))

export default defineFilm({
  fps: FPS,
  duration: DURATION,
  fonts: roboto,
  symbols: SYMBOLS,
  // the pause circles a frozen swarm with a shallow lens, which shows noise first
  samples: (t, n) => (t > T.pause && t < T.phone ? n * 2 : n),
  setup,
})

// WebGL2: add up jittered samples, bloom, grade, and read frames back without making the GPU wait.
import { VERT, sceneShader, DOWN, UP, POST } from './shaders.mjs'

const LEVELS = 7 // of bloom

export function createRenderer(canvas, W, H, { fields, uses, maxDrops }) {
  canvas.width = W
  canvas.height = H
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
  if (!gl) throw new Error('This browser has no WebGL2.')
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('This GPU cannot draw to floating-point targets.')
  gl.getExtension('EXT_float_blend')
  gl.getExtension('OES_texture_float_linear')
  const info = gl.getExtension('WEBGL_debug_renderer_info'), gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown GPU'

  const shader = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); return s }
  function program(source) {
    const p = gl.createProgram(), v = shader(gl.VERTEX_SHADER, VERT), f = shader(gl.FRAGMENT_SHADER, source)
    gl.attachShader(p, v)
    gl.attachShader(p, f)
    gl.bindAttribLocation(p, 0, 'p')
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(f) + gl.getProgramInfoLog(p))
    const at = {}
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const { name } = gl.getActiveUniform(p, i); at[name.replace('[0]', '')] = gl.getUniformLocation(p, name) }
    return { p, at }
  }
  const scenes = new Map(), down = program(DOWN), up = program(UP), post = program(POST)
  let scene
  /** Choose what the scene shader can draw. Each combination is compiled once. */
  function setUses(next) {
    uses = { pill: !!next.pill, symbol: !!next.symbol, phone: !!next.phone }
    const key = JSON.stringify(uses)
    if (!scenes.has(key)) scenes.set(key, program(sceneShader(uses, maxDrops)))
    scene = scenes.get(key)
  }
  setUses(uses)

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const cover = () => gl.drawArrays(gl.TRIANGLES, 0, 3)

  const clampEdges = kind => { gl.texParameteri(kind, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(kind, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE) }
  const linearFilter = kind => { gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.LINEAR) }
  function target(w, h) {
    const t = gl.createTexture(), f = gl.createFramebuffer()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
    linearFilter(gl.TEXTURE_2D)
    clampEdges(gl.TEXTURE_2D)
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
    return { t, f, w, h }
  }
  let sum, smaller = [], larger = []
  function resize(w, h) {
    for (const old of [sum, ...smaller, ...larger]) if (old) { gl.deleteTexture(old.t); gl.deleteFramebuffer(old.f) }
    canvas.width = W = w
    canvas.height = H = h
    sum = target(W, H)
    smaller = []
    larger = []
    for (let i = 0; i < LEVELS; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); smaller.push(target(w, h)); larger.push(target(w, h)) }
  }
  resize(W, H)

  const textures = {}
  for (const name of ['type', 'pill', 'screen', 'hud']) {
    gl.bindTexture(gl.TEXTURE_2D, (textures[name] = gl.createTexture()))
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    linearFilter(gl.TEXTURE_2D)
    clampEdges(gl.TEXTURE_2D)
  }
  function upload(name, source, mips) {
    gl.activeTexture(gl.TEXTURE7)
    gl.bindTexture(gl.TEXTURE_2D, textures[name])
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    if (mips) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR) }
  }
  let icons = null
  /** The icons' distance fields, from symbolFields(). */
  function setFields(fields) {
    if (icons) gl.deleteTexture(icons)
    icons = null
    if (!fields) return
    gl.activeTexture(gl.TEXTURE7)
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, (icons = gl.createTexture()))
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.R16F, fields.n, fields.n, fields.layers, 0, gl.RED, gl.FLOAT, fields.data)
    linearFilter(gl.TEXTURE_2D_ARRAY)
    clampEdges(gl.TEXTURE_2D_ARRAY)
  }
  setFields(fields)
  const bind = (prog, name, unit, texture, kind = gl.TEXTURE_2D) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, texture); gl.uniform1i(prog.at[name], unit) }

  const packed = new Float32Array(maxDrops * 4)
  const pack = (drops, key) => { drops.forEach((d, i) => packed.set(d[key], i * 4)); return packed }

  function drawScene({ A, B, prims, primsB }, samples, frame, showType) {
    const u = scene.at, f1 = (n, v) => gl.uniform1f(u[n], v), v3 = (n, v) => gl.uniform3fv(u[n], v), v4 = (n, v) => gl.uniform4fv(u[n], v), m3 = (n, v) => gl.uniformMatrix3fv(u[n], false, v)
    gl.useProgram(scene.p)
    gl.bindFramebuffer(gl.FRAMEBUFFER, sum.f)
    gl.viewport(0, 0, W, H)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform2f(u.uRes, W, H)
    f1('uSpp', samples); f1('uFrame', frame); f1('uT', A.t); f1('uW', A.w)
    v3('uCamA', A.cam.pos); v3('uCamB', B.cam.pos); v3('uTgtA', A.cam.tgt); v3('uTgtB', B.cam.tgt); v4('uLens', [A.cam.roll, A.cam.F, A.cam.focus, A.cam.ap])
    gl.uniform1i(u.uCount, prims.length)
    v4('uPA', pack(prims, 'a')); v4('uQA', pack(prims, 'b')); v4('uCol', pack(prims, 'c')); v4('uPB', pack(primsB, 'a')); v4('uQB', pack(primsB, 'b'))
    f1('uK', A.k); f1('uWob', A.wob); f1('uExpo', A.expo); f1('uEnv', A.env); f1('uGlow', A.glow); f1('uClear', A.clear); f1('uLit', A.lit)
    if (uses.pill) { v4('uBoxA', [...A.box.pos, +A.box.on]); v4('uBoxB', [...B.box.pos, 1]); v4('uBoxSA', [...A.box.size, A.box.r]); v4('uBoxSB', [...B.box.size, B.box.r]); v4('uBoxCol', A.box.col); m3('uBoxR', A.box.rot); gl.uniform2fv(u.uPillSz, A.box.tex); bind(scene, 'uPill', 1, textures.pill) }
    if (uses.symbol) { v4('uIcA', [...A.icon.pos, +A.icon.on]); v4('uIcB', [...B.icon.pos, 1]); v4('uIcP', [A.icon.a, A.icon.b, A.icon.m, A.icon.s]); v4('uIcCol', A.icon.col); v4('uIcCol2', A.icon.col2); m3('uIcR', A.icon.rot); f1('uIcFat', A.icon.fat || 0); bind(scene, 'uIcon', 3, icons, gl.TEXTURE_2D_ARRAY) }
    if (uses.phone) { v4('uPhA', [...A.phone.pos, +A.phone.on]); v4('uPhB', [...B.phone.pos, 1]); m3('uPhR', A.phone.rot); f1('uPhS', A.phone.s); bind(scene, 'uScreen', 2, textures.screen) }
    v4('uTyA', [...A.type.pos, +showType]); v4('uTyS', [...A.type.size, A.type.goo, A.type.gain]); bind(scene, 'uType', 0, textures.type)
    v3('uBgA', A.bg.a); v3('uBgB', A.bg.b); v4('uWipe', [...A.bg.wipe, A.bg.dots])
    const ripples = new Float32Array(24)
    A.rip.forEach((r, i) => ripples.set(r, i * 4))
    v4('uRip', ripples)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    for (let s = 0; s < samples; s++) { f1('uIdx', s); cover(); gl.flush() }
    gl.disable(gl.BLEND)
  }

  function drawBloom() {
    let from = sum
    gl.useProgram(down.p)
    smaller.forEach((to, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h); bind(down, 'a', 0, from.t); gl.uniform2f(down.at.px, 1 / from.w, 1 / from.h); gl.uniform1f(down.at.first, i ? 0 : 1); cover(); from = to })
    gl.useProgram(up.p)
    gl.uniform1f(up.at.k, 0.82)
    for (let i = LEVELS - 2; i >= 0; i--) { const to = larger[i]; gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h); bind(up, 'a', 0, from.t); bind(up, 'b', 1, smaller[i].t); gl.uniform2f(up.at.px, 1 / from.w, 1 / from.h); cover(); from = to }
    return from
  }

  /** shot comes from pairShutter(). */
  function draw(shot, { samples, frame, type, hud }) {
    drawScene(shot, samples, frame, type)
    const bloom = drawBloom(), { fx } = shot.A
    gl.useProgram(post.p)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, W, H)
    bind(post, 'a', 0, sum.t); bind(post, 'b', 1, bloom.t); bind(post, 'hud', 2, textures.hud)
    gl.uniform2f(post.at.res, W, H)
    for (const k of ['ca', 'bloom', 'vig', 'flash', 'fade']) gl.uniform1f(post.at[k], fx[k])
    gl.uniform1f(post.at.hudOn, +hud)
    gl.uniform3fv(post.at.flashCol, fx.flashCol)
    cover()
  }

  // Reading pixels straight after drawing makes the page wait for the GPU. These buffers let the next frame start meanwhile.
  const free = []
  function readLater() {
    const size = W * H * 4
    const buffer = free.pop() || gl.createBuffer()
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer)
    gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_READ)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
    return async () => {
      for (;;) {
        const state = gl.clientWaitSync(fence, 0, 0)
        if (state === gl.WAIT_FAILED) throw new Error('The GPU stopped answering.')
        if (state !== gl.TIMEOUT_EXPIRED) break
        await new Promise(next => setTimeout(next, 1))
      }
      gl.deleteSync(fence)
      const pixels = new Uint8Array(size)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer)
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixels)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      free.push(buffer)
      return pixels
    }
  }

  return { gpu, draw, upload, readLater, resize, setFields, setUses, finish: () => gl.finish(), dispose: () => gl.getExtension('WEBGL_lose_context')?.loseContext() }
}

// The live picture, and the small stills. Both use the film's real renderer, so what you see is what the video will be.
import { createRuntime } from '../src/runtime.mjs'
import { filmFrom, FORMATS } from '../src/kit/index.mjs'
import { assetUrl } from './api.mjs'

const even = n => Math.max(2, Math.round(n / 2) * 2), bitmaps = new Map()
export const makeFilm = doc => filmFrom(doc, { asset: assetUrl, bitmaps })
/** The size of a format with so many pixels on its short side. */
export const sizeAt = (format, short) => { const [w, h] = FORMATS[format], k = short / Math.min(w, h); return [even(w * k), even(h * k)] }
export const hasWebGL = () => { try { const gl = document.createElement('canvas').getContext('webgl2'), ok = !!gl?.getExtension('EXT_color_buffer_float') || !!gl?.getExtension('EXT_color_buffer_half_float'); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return ok } catch { return false } }

const STEPS = [1, 0.75, 0.55, 0.4, 0.28, 0.2] // of the full size, while playing

/**
 * The picture in the middle of the editor. clock() says how many seconds into the film we are while it plays.
 * While playing it gives up sharpness before it gives up frames; when it rests it draws the same frame again, finely.
 */
export function createStage(canvas, { onframe, onerror }) {
  let runtime = null, film = null, format = 'wide', short = 540, step = 1, playing = false, frameNow = 0, want = true, quality = 0, restAt = 0, slow = 0, quick = 0, last = 0, stopped = false, version = 0, clock = () => 0, drawnSize = ''

  const size = () => sizeAt(format, playing ? Math.max(120, short * STEPS[step]) : short)
  function fit() { const [w, h] = size(); if (drawnSize === `${w}x${h}`) return; drawnSize = `${w}x${h}`; runtime ? runtime.resize(w, h) : (runtime = createRuntime(film, canvas, w, h)) }
  const draw = samples => {
    try { fit(); runtime.frame(Math.min(frameNow, Math.round(film.duration * film.fps) - 1), samples); return true } catch (e) { stopped = true; onerror?.(e); return false }
  }
  function loop(now) {
    if (stopped) return
    requestAnimationFrame(loop)
    if (!film || document.hidden) return
    if (playing) {
      const t = clock(), gap = now - last
      last = now
      // three slow frames in a row: draw smaller. Two easy seconds: try larger again.
      if (gap > 24 && gap < 1000) { quick = 0; if (++slow >= 3 && step < STEPS.length - 1) { step++; slow = 0 } } else { slow = 0; if (++quick > 240 && step > 0 && gap < 17.5) { step--; quick = 0 } }
      frameNow = Math.floor(t * film.fps + 1e-6)
      if (draw(1)) onframe?.(t)
    } else if (want) { want = false; quality = 0; restAt = now; draw(1) } else if (quality < 2 && now - restAt > (quality ? 260 : 90)) { quality++; restAt = now; draw(quality === 1 ? 3 : 10) }
  }
  requestAnimationFrame(loop)

  return {
    get step() { return STEPS[step] },
    /** Show a changed film. Resolves once it is on screen. */
    async setFilm(doc) {
      const mine = ++version, next = makeFilm(doc)
      await next.prepare()
      if (mine !== version || stopped) return
      film = next
      try { runtime ? runtime.setFilm(film) : fit() } catch (e) { stopped = true; onerror?.(e) }
      want = true
    },
    /** pixels: how many the short side takes up on this screen. */
    show(next, pixels) { format = next; short = Math.min(1080, Math.max(180, Math.round(pixels))); want = true },
    seek(t) { frameNow = Math.max(0, Math.floor(t * 60 + 1e-6)); want = true },
    play(now) { clock = now; playing = true; slow = quick = 0; last = performance.now() },
    pause() { playing = false; want = true },
    dispose() { stopped = true; runtime?.dispose() },
  }
}

/** Draws stills one at a time, between frames, so the page never stutters. */
export function createStills() {
  let runtime = null, film = null, now = '', queue = [], busy = false, paused = false
  const canvas = document.createElement('canvas'), cache = new Map()
  async function next() {
    if (busy || paused || !queue.length) return
    busy = true
    const job = queue.shift()
    try {
      if (job.wanted()) {
        if (!cache.has(job.key)) {
          const [w, h] = sizeAt(job.format, job.short)
          if (film?.key !== job.filmKey) { const made = makeFilm(job.doc()); await made.prepare(); film = made; film.key = job.filmKey; runtime?.setFilm(film) }
          runtime ||= createRuntime(film, canvas, w, h)
          if (now !== `${w}x${h}`) { runtime.resize(w, h); now = `${w}x${h}` }
          runtime.frame(Math.min(Math.round(job.at * film.fps), Math.round(film.duration * film.fps) - 1), job.samples)
          cache.set(job.key, await createImageBitmap(canvas))
          if (cache.size > 400) { const [oldest, bitmap] = cache.entries().next().value; cache.delete(oldest); bitmap.close() }
        }
        job.done(cache.get(job.key))
      }
    } catch (e) { console.error(e) }
    busy = false
    if (queue.length) requestAnimationFrame(next)
  }
  return {
    /** key names what the still depends on, so that it is not drawn again when something else in the film changes.
     *  done(bitmap) is called when it is drawn, or never if wanted() has turned false by then. */
    still({ doc, filmKey, key = '', at, format = 'wide', short = 180, samples = 4, done, wanted = () => true }) {
      const job = { doc: typeof doc === 'function' ? doc : () => doc, filmKey, key: `${key || `${filmKey}|${at.toFixed(3)}`}|${format}|${short}|${samples}`, at, format, short, samples, done, wanted }
      if (cache.has(job.key)) return done(cache.get(job.key))
      queue.push(job)
      requestAnimationFrame(next)
    },
    clear() { queue = [] },
    pause(on) { paused = on; if (!on) requestAnimationFrame(next) },
    dispose() { queue = []; paused = true; runtime?.dispose(); for (const b of cache.values()) b.close(); cache.clear() },
  }
}
/** Paint a still into a canvas on the page. */
export const paste = canvas => bitmap => { canvas.width = bitmap.width; canvas.height = bitmap.height; canvas.getContext('2d').drawImage(bitmap, 0, 0); canvas.classList.add('drawn') }

// Runs in the browser. In render mode it asks the command line for work; otherwise it is the live preview.
import { createRuntime } from '../src/runtime.mjs'

const params = new URLSearchParams(location.search), render = params.has('render'), $ = id => document.getElementById(id)
const post = (path, body) => fetch(path, { method: 'POST', body }).then(r => { if (!r.ok) throw new Error(`${path} answered ${r.status}`) })
const describe = e => String(e?.stack || e?.message || e)
function fail(e) { if (render) post('/failed', describe(e)).catch(() => {}); else $('message').textContent = describe(e).split('\n')[0] }
addEventListener('error', e => fail(e.error || e.message))
addEventListener('unhandledrejection', e => fail(e.reason))

const FONTS = [400, 700].map(weight => ({ family: 'Rubik', weight, src: `/framework/fonts/Rubik-${weight === 400 ? 'Regular' : 'Bold'}.ttf` }))
async function loadFonts(list) {
  await Promise.all([...FONTS, ...list].map(async ({ family, weight = 400, src }) => {
    const url = new URL(src, location.origin + '/project/')
    try { document.fonts.add(await new FontFace(family, `url("${url}")`, { weight: String(weight) }).load()) } catch { throw new Error(`The font ${family} ${weight} could not be loaded from ${src}.`) }
  }))
}

try {
  const { default: film } = await import('/project/film.mjs')
  if (!film?.setup) throw new Error('film.mjs has no default export. End it with: export default defineFilm({ … })')
  await loadFonts(film.fonts)
  await film.prepare?.()
  await (render ? work : live)(film)
} catch (e) { fail(e) }

/** Take jobs until there are none: a part of the video, or one still. */
async function work(film) {
  const W = +params.get('w'), H = +params.get('h'), started = performance.now(), canvas = $('film')
  const { frame, renderer } = createRuntime(film, canvas, W, H)
  await post('/ready', `${renderer.gpu}, ready in ${((performance.now() - started) / 1000).toFixed(1)} s`)
  for (;;) {
    const job = await (await fetch('/job', { method: 'POST' })).json()
    if (!job) return
    if (job.still !== undefined) {
      frame(job.frame, job.samples)
      await post(`/still?id=${job.id}`, await new Promise(done => canvas.toBlob(done, 'image/png')))
      continue
    }
    const waiting = []
    let sent = Promise.resolve()
    const ship = async () => { const pixels = await waiting.shift()(); await sent; sent = post(`/frame?id=${job.id}`, pixels); sent.catch(() => {}) }
    for (let f = job.from; f < job.to; f++) {
      frame(f, job.samples)
      waiting.push(renderer.readLater())
      if (waiting.length > 2) await ship()
    }
    while (waiting.length) await ship()
    await sent
    await post(`/done?id=${job.id}`)
  }
}

async function live(film) {
  document.body.className = 'live'
  const { formats, res, title, reloads } = await (await fetch('/info')).json()
  document.title = title
  const last = Math.round(film.duration * film.fps) - 1, format = $('format'), seek = $('seek'), play = $('play'), quality = $('quality')
  for (const name of Object.keys(formats)) format.add(new Option(name))
  format.value = params.get('format') in formats ? params.get('format') : Object.keys(formats)[0]
  const [fw, fh] = formats[format.value], k = res / Math.min(fw, fh)
  const { frame } = createRuntime(film, $('film'), Math.round((fw * k) / 2) * 2, Math.round((fh * k) / 2) * 2)
  seek.max = last

  // The sound, when there is any, is the clock. Otherwise the page is.
  const sound = new Audio('/project/out/music.wav')
  const hasSound = await new Promise(done => { sound.oncanplay = () => done(true); sound.onerror = () => done(false); sound.load() })
  $('sound').textContent = hasSound ? '' : 'No sound yet'
  let now = Math.min(+params.get('t') || 0, film.duration), playing = false, since = 0, drawn = ''
  const clock = () => (!playing ? now : hasSound && !sound.ended ? sound.currentTime : (performance.now() - since) / 1000)
  function setPlaying(on) {
    now = clock()
    playing = on
    if (on && now >= film.duration - 0.02) now = 0
    since = performance.now() - now * 1000
    if (hasSound) { sound.currentTime = now; if (on) sound.play(); else sound.pause() }
    play.textContent = on ? 'Pause' : 'Play'
  }
  function go(t) { const was = playing; if (was) setPlaying(false); now = Math.min(Math.max(t, 0), last / film.fps); if (was) setPlaying(true) }
  play.onclick = () => setPlaying(!playing)
  seek.oninput = () => go(seek.value / film.fps)
  format.onchange = () => { location.search = new URLSearchParams({ format: format.value, t: clock().toFixed(2) }) }
  addEventListener('keydown', e => {
    if (e.target.matches('select, button') || (e.target === seek && e.key.startsWith('Arrow'))) return
    if (e.key === ' ') { e.preventDefault(); setPlaying(!playing) }
    if (e.key === 'ArrowLeft') go(clock() - (e.shiftKey ? 1 : 1 / film.fps))
    if (e.key === 'ArrowRight') go(clock() + (e.shiftKey ? 1 : 1 / film.fps))
  })
  if (reloads) new EventSource('/changes').onmessage = () => { location.search = new URLSearchParams({ format: format.value, t: clock().toFixed(2) }) }
  ;(function loop() {
    if (playing && clock() >= film.duration) { setPlaying(false); now = last / film.fps }
    const f = Math.min(Math.floor(clock() * film.fps + 1e-4), last), key = `${f} ${quality.value}`
    if (key !== drawn) {
      drawn = key
      try { frame(f, +quality.value) } catch (e) { fail(e); return }
      seek.value = f
      $('time').textContent = `${(f / film.fps).toFixed(2)} / ${film.duration} s`
    }
    requestAnimationFrame(loop)
  })()
}

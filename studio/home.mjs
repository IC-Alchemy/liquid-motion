// The first page: describe a film, copy a finished one, or go on with one of yours.
import { h, icon, iconButton, dialog, toast } from './dom.mjs'
import { api } from './api.mjs'
import { createStage, paste } from './stage.mjs'
import { normalize, timeline, filmSeconds, bestMoment, TEMPLATES, SHOTS } from '../src/kit/index.mjs'

const IDEAS = ['A pour-over coffee timer for people who hate apps. Free on iPhone. Ends with "Good coffee, no fuss."', 'Our bike shop now does same-day repairs. Bring it before ten, ride it home at six.', 'A desk synth with sixteen knobs and no screen. Ships in spring.']
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const ago = ms => { const d = (ms - Date.now()) / 1000, f = new Intl.RelativeTimeFormat('en', { numeric: 'auto' }); for (const [unit, s] of [['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(d) >= s) return f.format(Math.round(d / s), unit); return 'just now' }
/** A moment that shows what a film is: early in its second shot, or wherever its makers chose. */
const faceOf = film => { const { shots } = timeline(film), s = shots.find(s => SHOTS[s.type].hit) || shots[Math.min(1, shots.length - 1)]; return bestMoment(s) }

export function openHome(root, { session, stills, open, signOut }) {
  let gone = false, player = null, playing = null, turn = 0
  const s = document.documentElement.style
  for (const k of ['--glow', '--glow-2', '--ground']) s.removeProperty(k)

  /** One live picture is shared by all tiles: it plays in the one you point at. */
  function watch(tile, canvas, film) {
    const begin = async () => {
      if (calm.matches || gone || playing === canvas) return
      const mine = ++turn
      await new Promise(done => setTimeout(done, 180))
      if (mine !== turn || gone) return
      const live = (player ||= { canvas: h('canvas') })
      live.stage ||= createStage(live.canvas, { onerror: console.error, onframe: () => { if (!playing) return; const g = playing.getContext('2d'); if (playing.width !== 640) { playing.width = 640; playing.height = 360 } g.drawImage(live.canvas, 0, 0, 640, 360) } })
      await live.stage.setFilm(film)
      if (mine !== turn || gone) return
      live.stage.show('wide', 360)
      playing = canvas
      stills.pause(true)
      const { duration } = timeline(film), began = performance.now()
      live.stage.play(() => ((performance.now() - began) / 1000 + 0.4) % duration)
    }
    const end = () => { turn++; if (playing !== canvas) return; playing = null; player.stage.pause(); stills.pause(false); still(canvas, film) }
    tile.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') begin() })
    tile.addEventListener('pointerleave', end)
    tile.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) begin() })
    tile.addEventListener('focusout', end)
  }
  const still = (canvas, film, at = faceOf(film)) => stills.still({ doc: film, filmKey: JSON.stringify(film), at, short: 360, samples: 6, done: paste(canvas), wanted: () => canvas.isConnected && playing !== canvas })

  const starting = new Set()
  async function begin(film, button) {
    if (starting.size) return
    starting.add(button)
    button.dataset.busy = ''
    try { const { id } = await api.create(film); open(id) } catch (e) { toast(e.message, { seconds: 8 }) } finally { delete button.dataset.busy; starting.delete(button) }
  }

  function brief() {
    if (!session.ai) return h('p.noai', 'Set OPENROUTER_API_KEY or ANTHROPIC_API_KEY where the studio runs, and you can describe a film here and get a first version to edit.')
    const area = h('textarea', { id: 'brief', rows: '3', maxlength: '4000', placeholder: IDEAS[new Date().getDate() % IDEAS.length], oninput: () => { go.disabled = !area.value.trim() } }), note = h('p.note', { role: 'status' }), go = h('button.main', { type: 'submit', disabled: true }, 'Write the film'), stop = h('button.quiet', { type: 'button', hidden: true, onclick: () => job?.abort() }, 'Stop')
    let job = null
    return h('form.brief', { onsubmit: async e => {
      e.preventDefault()
      if (job || !area.value.trim()) return
      job = new AbortController()
      go.disabled = area.disabled = true
      stop.hidden = false
      const began = Date.now(), tick = setInterval(() => { const s = Math.round((Date.now() - began) / 1000); note.textContent = `${s < 12 ? 'Reading your description' : s < 40 ? 'Choosing the shots and writing the words' : 'Still writing. Longer films take a minute or two'} (${s} s)` }, 1000)
      note.textContent = 'Reading your description'
      try { const { film } = await api.draft(area.value.trim(), job.signal); if (gone) return; const { id } = await api.create(film); open(id) } catch (e) { note.textContent = e.name === 'AbortError' ? '' : e.message } finally { clearInterval(tick); job = null; stop.hidden = true; area.disabled = false; go.disabled = !area.value.trim() }
    } }, h('label', { for: 'brief' }, 'Say what it is for, and get a first version to edit'), area, h('div.bar', go, stop, note))
  }

  const mine = h('section.mine', { hidden: true }), finished = h('div.tiles')
  for (const t of TEMPLATES) {
    const film = normalize(t.film), canvas = h('canvas', { width: 16, height: 9 }), button = h('button', { type: 'button', onclick: () => begin(film, button) }, canvas, h('b', t.name), h('span', `${t.about}. ${Math.round(filmSeconds(film))} seconds.`))
    const tile = h('article.tile', { class: t === TEMPLATES[0] ? 'tile big' : 'tile' }, button)
    watch(tile, canvas, film)
    finished.append(tile)
    canvas.ready = () => still(canvas, film, t.still)
  }
  const blank = h('button.blank', { type: 'button', onclick: () => begin(normalize({ title: 'Untitled film', shots: [{ type: 'drop' }, { type: 'logo' }] }), blank) }, icon('Drop', 44), h('b', 'Start with one drop'), h('span', 'An opening and your logo. Add the rest yourself.'))
  finished.append(h('article.tile', blank))

  root.replaceChildren(h('main.home', h('header.bar', h('p.brand', icon('Drop', 22), 'Liquid Studio'), session.password && h('button.quiet', { type: 'button', onclick: signOut }, 'Sign out')), h('section.hello', h('h1', 'Make a film out of liquid glass'), brief()), mine, h('section', h('h2', 'Start from a finished film'), finished)))
  for (const c of finished.querySelectorAll('canvas')) c.ready()

  async function list() {
    let films
    try { films = await api.films() } catch (e) { if (e.status !== 401) toast(e.message); return }
    if (gone) return
    mine.hidden = !films.length
    const seen = new IntersectionObserver(entries => { for (const e of entries) if (e.isIntersecting) { seen.unobserve(e.target); e.target.load() } }, { rootMargin: '200px' })
    mine.replaceChildren(h('h2', 'Your films'), h('div.tiles.small', films.map(f => {
      const canvas = h('canvas', { width: 16, height: 9 }), tile = h('article.tile', h('a', { href: `#/film/${f.id}` }, canvas, h('b', f.title), h('span', `Changed ${ago(f.updated)}`)), iconButton('bin', `Delete ${f.title}`, () => {
        const box = dialog('Delete this film?', h('div.ask', h('p', `“${f.title}” will be gone from the studio.`), h('div.bar', h('button.main', { type: 'button', onclick: async () => { box.close(); try { await api.remove(f.id); list() } catch (e) { toast(e.message) } } }, 'Delete the film'), h('button.quiet', { type: 'button', onclick: () => box.close() }, 'Keep it'))))
      }))
      tile.load = async () => { try { const film = normalize((await api.film(f.id)).film); if (gone) return; still(canvas, film); watch(tile, canvas, film) } catch { /* the tile stays plain */ } }
      seen.observe(tile)
      return tile
    })))
  }
  list()
  return { async close() { gone = true; turn++; playing = null; player?.stage?.dispose(); stills.clear(); stills.pause(false); return true } }
}

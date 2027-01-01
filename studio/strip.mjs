// The strip of shots along the bottom: real frames from the film, as wide as they are long, on a ruler of beats.
import { h, icon } from './dom.mjs'
import { paste } from './stage.mjs'
import { SHOTS } from '../src/kit/index.mjs'

const THUMB = 128, SHORT = 72, GAP = 5

/**
 * on: { select(id), scrub(seconds), resize(id, beats, done), move(id, to), insert(at) }
 * draw(film, script, { selected, stills }) shows a film; at(seconds) moves the playhead.
 */
export function createStrip(on) {
  const clips = h('ol.clips'), head = h('div.head', { 'aria-hidden': 'true' }), ruler = h('div.ruler', { role: 'slider', tabindex: '0', 'aria-label': 'Position in the film', 'aria-valuemin': '0' }), inner = h('div.inner', clips, ruler, head), el = h('section.strip', { 'aria-label': 'Shots' }, inner)
  let film, script, scale = 14, held = false, pressed = false, later = null, ids = new Map(), now = 0

  const seconds = x => Math.max(0, Math.min(script.duration - 1 / 60, (x / scale) * script.beat))
  const drag = (e, move, up) => {
    const stop = e => { removeEventListener('pointermove', move); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); up?.(e) }
    addEventListener('pointermove', move); addEventListener('pointerup', stop); addEventListener('pointercancel', stop)
  }
  const scrubTo = e => on.scrub(seconds(e.clientX - inner.getBoundingClientRect().left))
  ruler.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); ruler.focus(); scrubTo(e); drag(e, scrubTo) })
  ruler.addEventListener('keydown', e => {
    const by = { ArrowLeft: -1, ArrowRight: 1, PageUp: -4, PageDown: 4 }[e.key]
    if (e.key === 'Home' || e.key === 'End') on.scrub(e.key === 'Home' ? 0 : script.duration - 1 / 60)
    else if (by) on.scrub(Math.max(0, Math.min(script.duration - 1 / 60, now + by * (e.shiftKey ? 1 / 60 : script.beat))))
    else return
    e.preventDefault()
  })

  /** Hold a shot and pull it to another place. Touch screens scroll the strip instead, and use the buttons in the panel. */
  function grab(e, shot, item) {
    if (e.button || e.pointerType === 'touch' || e.target.closest('.edge')) return
    const from = e.clientX, index = shot.index
    let to = index, moving = false
    pressed = true
    drag(e, e => {
      const dx = e.clientX - from
      if (!moving && Math.abs(dx) < 6) return
      moving = true
      item.classList.add('moving')
      item.style.translate = `${dx}px 0`
      const middle = item.offsetLeft + dx + item.offsetWidth / 2
      to = script.shots.filter(s => s.index !== index && (ids.get(s.id).offsetLeft + ids.get(s.id).offsetWidth / 2) < middle).length
      for (const s of script.shots) if (s.index !== index) { const shift = s.index > index && s.index <= to ? -1 : s.index < index && s.index >= to ? 1 : 0; ids.get(s.id).style.translate = `${shift * shot.beats * scale}px 0` }
    }, () => {
      pressed = false
      setTimeout(() => later?.()) // after the click
      for (const clip of ids.values()) clip.style.translate = ''
      item.classList.remove('moving')
      if (!moving) return
      // letting go is not a click
      const eat = e => { e.stopPropagation(); e.preventDefault() }
      addEventListener('click', eat, true)
      setTimeout(() => removeEventListener('click', eat, true), 60)
      on.move(shot.id, to)
    })
  }
  function stretch(e, shot, item) {
    if (e.button) return
    e.preventDefault()
    e.stopPropagation()
    held = true
    const left = inner.getBoundingClientRect().left + (shot.start / script.beat) * scale, { min, max } = SHOTS[shot.type].beats
    let beats = shot.beats
    drag(e, e => { const b = Math.min(max, Math.max(min, Math.round((e.clientX - left) / scale))); if (b !== beats) { beats = b; on.resize(shot.id, b) } }, () => { held = false; on.resize(shot.id, beats, true) })
  }

  function draw(next, made, options) {
    // a shot that is being pressed has to stay where it is, or the press would be lost
    later = null
    if (pressed) { later = () => draw(next, made, options); return }
    const { selected, stills } = options
    film = next
    script = made
    const focused = document.activeElement?.closest?.('.clip')?.dataset.id, total = film.shots.reduce((n, s) => n + s.beats, 0)
    if (!held) scale = Math.min(34, Math.max(12, (el.clientWidth - 96) / total))
    inner.style.width = `${total * scale + 76}px`
    inner.style.setProperty('--beat', `${scale}px`)
    ruler.style.width = `${total * scale}px`
    ruler.setAttribute('aria-valuemax', script.duration.toFixed(1))
    ids = new Map()
    const look = JSON.stringify([film.colors, film.font, film.bpm, film.icons]), logo = JSON.stringify(film.logo)
    clips.replaceChildren(...script.shots.map(shot => {
      const left = film.shots.slice(0, shot.index).reduce((n, s) => n + s.beats, 0) * scale, width = shot.beats * scale - GAP, kind = SHOTS[shot.type], after = film.shots[shot.index + 1]
      const key = JSON.stringify([look, shot.type, shot.props, shot.beats, after && [after.type, after.props], !shot.index, shot.type === 'logo' ? logo : 0])
      const frames = Array.from({ length: Math.ceil(width / THUMB) }, (_, i) => {
        const canvas = h('canvas', { width: 2, height: 1 }), k = Math.min(after ? 0.96 : 0.85, ((i + 0.5) * THUMB) / Math.max(width, THUMB)), u = Math.min(shot.dur * k, shot.dur - 0.05)
        stills.still({ doc: () => film, filmKey: JSON.stringify(film), key: `${key}|${u.toFixed(2)}`, at: shot.start + u, short: SHORT * 2, samples: 3, done: paste(canvas), wanted: () => canvas.isConnected })
        return canvas
      })
      const item = h('li.clip', { 'data-id': shot.id, style: { left: `${left}px`, width: `${width}px` }, ...(shot.id === selected && { 'data-on': '' }) },
        h('button.face', { type: 'button', 'aria-pressed': String(shot.id === selected), 'aria-label': `${shot.index + 1}. ${kind.name}, ${shot.beats} beats`, onclick: () => on.select(shot.id), onpointerdown: e => grab(e, shot, item), onkeydown: e => {
          const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
          if (!by) return
          e.preventDefault()
          if (e.altKey) on.move(shot.id, shot.index + by)
          else if (e.shiftKey) on.resize(shot.id, Math.min(kind.beats.max, Math.max(kind.beats.min, shot.beats + by)), true)
          else { const near = film.shots[shot.index + by]; if (near) { on.select(near.id); ids.get(near.id).querySelector('.face').focus() } }
        } }, h('span.frames', frames), h('span.name', kind.name)),
        h('span.edge', { title: 'Pull to make the shot longer or shorter', onpointerdown: e => stretch(e, shot, item) }),
        h('button.insert', { type: 'button', title: 'Add a shot here', 'aria-label': `Add a shot before ${shot.index + 1}. ${kind.name}`, onclick: () => on.insert(shot.index) }, icon('Plus', 14)))
      ids.set(shot.id, item)
      return item
    }), h('li.more', { style: { left: `${total * scale + 4}px` } }, h('button', { type: 'button', title: 'Add a shot', 'aria-label': 'Add a shot at the end', onclick: () => on.insert(film.shots.length) }, icon('Plus', 22))))
    if (focused) ids.get(focused)?.querySelector('.face').focus({ preventScroll: true })
    at(now)
  }
  function at(t, follow) {
    now = t
    if (!script) return
    const x = (t / script.beat) * scale
    head.style.transform = `translateX(${x}px)`
    ruler.setAttribute('aria-valuenow', t.toFixed(2))
    ruler.setAttribute('aria-valuetext', `${t.toFixed(1)} seconds`)
    if (follow && (x < el.scrollLeft + 20 || x > el.scrollLeft + el.clientWidth - 60)) el.scrollLeft = x - 60
  }
  return { el, draw, at, reveal(id) { const c = ids.get(id); if (c) { const l = c.offsetLeft, r = l + c.offsetWidth; if (l < el.scrollLeft || r > el.scrollLeft + el.clientWidth) el.scrollTo({ left: l - 40, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) } } }
}

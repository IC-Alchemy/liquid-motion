// The editor: one film, its picture, its shots and their settings.
import { h, icon, iconButton, glyph, dialog, toast, debounce, clock } from './dom.mjs'
import { api, ApiError } from './api.mjs'
import { createStage, paste } from './stage.mjs'
import { createSound } from './sound.mjs'
import { createStrip } from './strip.mjs'
import { formFor, choices, colorPicker, paletteButtons } from './fields.mjs'
import { readSvg } from './svg.mjs'
import { openExport } from './export-dialog.mjs'
import { normalize, timeline, makeShot, suggestBeats, SHOTS, SHOT_ORDER, FONTS, loadFont, FORMATS, MAX_SECONDS, ICONS, bestMoment as bestOf } from '../src/kit/index.mjs'

const MOOD_WORDS = { bright: ['Bright', 'Warm and lifting'], drive: ['Drive', 'Insistent, made for dancing'], deep: ['Deep', 'Dark and sparse, heavy bass'], dream: ['Dream', 'Slow, lush and floating'] }
const FORMAT_WORDS = { wide: ['Wide', '16:9, for YouTube and web pages'], vertical: ['Vertical', '9:16, for stories, reels and shorts'], square: ['Square', '1:1'], feed: ['Feed', '4:5, for feeds'] }

export function openEditor(root, { id, film: first, rev, stills, leave }) {
  let film = normalize(first), script = timeline(film), selected = film.shots[0].id, tab = 'shot', format = localStorage.getItem('liquid-format') in FORMATS ? localStorage.getItem('liquid-format') : 'wide'
  let t = 0, playing = false, repeat = false, past = [], future = [], lastTag = '', lastAt = 0, dirty = false, saving = null, gone = false, conflict = false
  const shotOf = id => script.shots.find(s => s.id === id)

  // --- the page ---
  const canvas = h('canvas.film', { role: 'img', 'aria-label': 'The film' }), frame = h('div.frame', canvas), well = h('div.well', frame), time = h('span.time'), status = h('span.status', { role: 'status' }), music = h('span.music', { role: 'status' })
  const title = h('input.title', { type: 'text', value: film.title, maxlength: '120', 'aria-label': 'Title of the film', oninput: e => edit(f => { f.title = e.target.value }, 'title') })
  const undoButton = iconButton('undo', 'Undo', () => step(past, future)), redoButton = iconButton('redo', 'Redo', () => step(future, past))
  const playButton = iconButton('Play', 'Play', () => (playing ? pause() : play()), { class: 'icon play' }), repeatButton = iconButton('repeat', 'Repeat this shot', () => { repeat = !repeat; repeatButton.setAttribute('aria-pressed', String(repeat)); if (repeat && !playing) play(shotOf(selected).start) }, { 'aria-pressed': 'false' })
  const muteButton = iconButton('sound', 'Turn the sound off', () => { sound.mute(!sound.muted); muteButton.replaceChildren(icon(sound.muted ? 'mute' : 'sound', 20)); const words = sound.muted ? 'Turn the sound on' : 'Turn the sound off'; muteButton.title = words; muteButton.setAttribute('aria-label', words) })
  const panel = h('div.panel', { role: 'tabpanel' }), tabs = { shot: h('button', { type: 'button', role: 'tab', onclick: () => show('shot') }, 'This shot'), film: h('button', { type: 'button', role: 'tab', onclick: () => show('film') }, 'Whole film') }
  const strip = createStrip({
    select: id => { select(id); if (!playing) seek(bestOf(shotOf(id))) },
    scrub: s => { if (playing) pause(); seek(s) },
    resize: (id, beats, done) => { edit(f => { f.shots.find(s => s.id === id).beats = beats }, `beats${id}`, { form: done && tab === 'shot' && id === selected }); if (done) lastTag = '' },
    move,
    insert: addShot,
  })
  const el = h('main.editor',
    h('header.top', h('button.quiet', { type: 'button', onclick: () => leave() }, icon('back', 18), 'Films'), title, status, h('div.right', undoButton, redoButton, h('button.main', { type: 'button', onclick: exportFilm }, 'Get the video'))),
    h('section.view', { 'aria-label': 'Picture' }, well, h('div.transport', iconButton('start', 'Go to the start', () => (playing ? play(0) : seek(0))), playButton, repeatButton, muteButton, time, music, choices('Shape of the picture', Object.entries(FORMAT_WORDS).map(([k, [a, b]]) => [k, a, b]), format, f => { format = f; localStorage.setItem('liquid-format', f); fit() }))),
    h('aside.side', { 'aria-label': 'Settings' }, h('div.tabs', { role: 'tablist', onkeydown: e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { show(tab === 'shot' ? 'film' : 'shot'); tabs[tab].focus() } } }, tabs.shot, tabs.film), panel),
    strip.el)
  root.replaceChildren(el)

  const broken = e => {
    console.error(e)
    frame.replaceWith(h('div.broken', { role: 'alert' }, h('h2', 'The picture stopped'), h('p', 'The graphics card stopped drawing. Your film is safe.'), h('button.main', { type: 'button', onclick: () => location.reload() }, 'Load it again')))
  }
  const sound = createSound({ onchange: s => { music.textContent = s === 'working' ? 'Composing the music' : s === 'failed' ? 'The music could not be made' : '' } })
  const stage = createStage(canvas, { onerror: broken, onframe: s => {
    const loop = repeat && shotOf(selected), end = loop ? loop.start + loop.dur : script.duration
    t = s
    if (s >= end - 1 / 120) return loop ? play(loop.start) : (pause(), seek(bestOf(shotOf(selected))))
    strip.at(s, true)
    time.textContent = `${clock(s)} of ${clock(script.duration)}`
  } })
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (!gone) broken(new Error('context lost')) })
  canvas.addEventListener('click', () => (playing ? pause() : play()))

  function fit() {
    const [w, hgt] = FORMATS[format], room = well.getBoundingClientRect(), k = Math.min((room.width - 2) / w, (room.height - 2) / hgt)
    if (k <= 0) return
    el.style.setProperty('--tall', hgt / w)
    frame.style.width = `${w * k}px`
    frame.style.height = `${hgt * k}px`
    stage.show(format, Math.min(w, hgt) * k * Math.min(2, devicePixelRatio || 1))
  }
  const sizes = new ResizeObserver(() => { fit(); redraw() })

  // --- playing ---
  function play(from = t) {
    if (from >= script.duration - 0.05) from = 0
    t = from
    playing = true
    stills.pause(true)
    sound.play(from)
    const began = performance.now()
    let heard = from
    stage.play(() => { const s = sound.time() ?? from + (performance.now() - began) / 1000; return (heard = Math.max(heard, s)) })
    playButton.replaceChildren(icon('pause', 20)); playButton.title = 'Pause'; playButton.setAttribute('aria-label', 'Pause')
  }
  function pause() {
    playing = false
    sound.stop()
    stage.pause()
    stills.pause(false)
    seek(t)
    playButton.replaceChildren(icon('Play', 20)); playButton.title = 'Play'; playButton.setAttribute('aria-label', 'Play')
  }
  function seek(s) {
    t = Math.max(0, Math.min(script.duration - 1 / 60, s))
    if (playing) return play(t)
    stage.seek(t)
    strip.at(t, true)
    time.textContent = `${clock(t)} of ${clock(script.duration)}`
  }

  // --- changing the film ---
  function edit(change, tag = '', { form = false } = {}) {
    const next = structuredClone(film)
    change(next)
    const now = Date.now()
    if (!tag || tag !== lastTag || now - lastAt > 1500) { past.push(film); if (past.length > 200) past.shift() }
    lastTag = tag
    lastAt = now
    future = []
    use(normalize(next), { form })
  }
  function step(from, to) {
    if (!from.length) return
    to.push(film)
    lastTag = ''
    use(from.pop(), { form: true })
    title.value = film.title
  }
  function use(next, { form }) {
    const was = selected && film.shots.findIndex(s => s.id === selected)
    film = next
    script = timeline(film)
    if (!film.shots.some(s => s.id === selected)) selected = film.shots[Math.min(was, film.shots.length - 1)].id
    dirty = true
    status.textContent = conflict ? status.textContent : 'Saving'
    save()
    draw()
    if (form) show(tab)
  }
  const redraw = () => strip.draw(film, script, { selected, stills })
  const redrawSoon = debounce(redraw, 160)
  let shapeWas = ''
  function draw() {
    undoButton.disabled = !past.length
    redoButton.disabled = !future.length
    tint()
    stage.setFilm(film).catch(broken)
    sound.update(film)
    // the strip is cheap to lay out but not to draw again, so typing waits a moment and moving things does not
    const shape = JSON.stringify(film.shots.map(s => [s.id, s.beats])) + selected
    if (shape !== shapeWas) { shapeWas = shape; redrawSoon.cancel(); redraw() } else redrawSoon()
    if (!playing) seek(t)
  }
  /** The room is lit by the film. */
  function tint() { const s = document.documentElement.style; s.setProperty('--glow', film.colors.accents[0]); s.setProperty('--glow-2', film.colors.accents[1]); s.setProperty('--ground', film.colors.background) }

  function select(id) { selected = id; tab = 'shot'; show('shot'); shapeWas = ''; redraw(); strip.reveal(id) }
  function move(id, to) {
    const from = film.shots.findIndex(s => s.id === id)
    if (to < 0 || to >= film.shots.length || to === from) return redraw()
    edit(f => f.shots.splice(to, 0, f.shots.splice(from, 1)[0]), '', { form: true })
    if (!playing) seek(bestOf(shotOf(id)))
  }
  function removeShot(id) {
    if (film.shots.length === 1) return toast('A film needs at least one shot.')
    edit(f => { f.shots = f.shots.filter(s => s.id !== id) }, '', { form: true })
    seek(bestOf(shotOf(selected)))
    toast('Shot deleted.', { action: 'Undo', run: () => step(past, future) })
  }
  function copyShot(id) {
    if (film.shots.length >= 40) return toast('A film can have 40 shots.')
    const i = film.shots.findIndex(s => s.id === id), copy = { ...structuredClone(film.shots[i]), id: makeShot('words').id }
    edit(f => f.shots.splice(i + 1, 0, copy))
    select(copy.id)
    seek(bestOf(shotOf(copy.id)))
  }
  function addShot(at) {
    if (film.shots.length >= 40) return toast('A film can have 40 shots.')
    const groups = ['Open', 'Tell', 'Show', 'Close'], note = { Open: 'Ways to begin', Tell: 'Say something', Show: 'Show something', Close: 'The end' }
    const box = dialog('Add a shot', h('div.kinds', groups.map(group => h('section', h('h3', note[group]), h('div.grid', SHOT_ORDER.filter(type => SHOTS[type].group === group).map(type => {
      const kind = SHOTS[type], picture = h('canvas', { width: 16, height: 9 }), shot = makeShot(type), doc = normalize({ ...film, shots: [{ ...makeShot('drop'), id: 'a' }, { ...shot, id: 'b' }, { ...makeShot('words'), id: 'c' }] }), s = timeline(doc).shots[1]
      stills.still({ doc, filmKey: JSON.stringify(doc), key: `kind|${type}|${JSON.stringify([film.colors, film.font, film.bpm, type === 'logo' && film.logo])}`, at: bestOf(s), short: 180, samples: 4, done: paste(picture), wanted: () => picture.isConnected })
      return h('button.kind', { type: 'button', onclick: () => { box.close(); edit(f => f.shots.splice(at, 0, shot)); select(shot.id); seek(bestOf(shotOf(shot.id))) } }, picture, h('b', kind.name), h('span', kind.about))
    }))))), { wide: true })
  }

  // --- the panel ---
  const ctx = {
    film: () => film, accents: () => film.colors.accents,
    addIcon(name, symbol) {
      const base = name.replace(/[-_]+/g, ' ').trim().slice(0, 24) || 'My icon'
      let key = base, i = 2
      while (film.icons[key] || ICONS[key] || key === 'Logo') key = `${base} ${i++}`
      if (Object.keys(film.icons).length >= 24) throw new Error('A film can have 24 icons of its own.')
      edit(f => { f.icons[key] = symbol })
      if (!film.icons[key]) throw new Error('That SVG is too detailed for an icon. Use a simpler one.')
      return key
    },
  }
  function show(next) {
    tab = next
    for (const [k, b] of Object.entries(tabs)) { b.setAttribute('aria-selected', String(k === tab)); b.tabIndex = k === tab ? 0 : -1 }
    // the panel is built again, so the focus moves to the new copy of the control that had it
    const held = panel.contains(document.activeElement) ? document.activeElement : null, nameOf = e => e.id.replace(/^f\d+$/, '') || e.getAttribute('aria-label') || e.textContent, name = held && nameOf(held)
    const top = panel.scrollTop, same = panel.dataset.for === tab + (tab === 'shot' ? selected : '')
    panel.replaceChildren(...(tab === 'shot' ? shotPanel() : filmPanel()))
    panel.dataset.for = tab + (tab === 'shot' ? selected : '')
    panel.scrollTop = same ? top : 0
    if (held) { const again = [...panel.querySelectorAll('button,input,textarea')].find(e => e.localName === held.localName && nameOf(e) === name && (e.type !== 'radio' || e.value === held.value)); (again && !again.disabled ? again : tabs[tab]).focus({ preventScroll: true }) }
  }
  function shotPanel() {
    const shot = film.shots.find(s => s.id === selected), index = film.shots.indexOf(shot), kind = SHOTS[shot.type], { min, max } = kind.beats, sid = shot.id
    const long = h('output'), less = h('button.icon', { type: 'button', 'aria-label': 'One beat shorter', onclick: () => set(-1) }, '−'), more = h('button.icon', { type: 'button', 'aria-label': 'One beat longer', onclick: () => set(1) }, '+'), suit = h('button.text', { type: 'button', onclick: () => { const s = film.shots.find(s => s.id === sid); setTo(suggestBeats(s.type, s.props)) } }, 'Fit to the words')
    const setTo = beats => { edit(f => { f.shots.find(s => s.id === sid).beats = beats }, `beats${sid}`); fill() }, set = by => setTo(Math.min(max, Math.max(min, film.shots.find(s => s.id === sid).beats + by)))
    const fill = () => { const s = film.shots.find(s => s.id === sid); if (!s) return; long.textContent = `${s.beats} beats, ${((s.beats * 60) / film.bpm).toFixed(1)} s`; less.disabled = s.beats <= min; more.disabled = s.beats >= max; suit.hidden = !kind.suggest || suggestBeats(s.type, s.props) === s.beats }
    fill()
    return [
      h('div.about', h('h2', kind.name), h('p', kind.about), h('div.bar', iconButton('back', 'Move this shot earlier', () => move(sid, index - 1), { disabled: !index }), iconButton('forward', 'Move this shot later', () => move(sid, index + 1), { disabled: index === film.shots.length - 1 }), iconButton('copy', 'Make a copy of this shot', () => copyShot(sid)), iconButton('bin', 'Delete this shot', () => removeShot(sid)))),
      h('div.length', { role: 'group', 'aria-label': 'Length' }, less, long, more, suit),
      formFor(kind.fields, shot.props, ctx, (key, value) => { edit(f => { f.shots.find(s => s.id === sid).props[key] = value }, `${sid}.${key}`); fill() }),
    ]
  }
  function filmPanel() {
    const tempo = h('output', `${film.bpm} beats a minute`), length = h('p.note'), say = () => { length.textContent = `${clock(script.duration)} long. ${script.duration > MAX_SECONDS ? `Films over ${MAX_SECONDS / 60} minutes take long to make and may run out of memory.` : ''}` }
    say()
    for (const name of Object.keys(FONTS)) loadFont(name).catch(() => {})
    const colors = h('div.pair', h('div.field', h('span.label', 'Background'), colorPicker('Background', film.colors.background, { accents: () => [] }, v => edit(f => { f.colors.background = v }, 'background'), { auto: false })), h('div.field', h('span.label', 'Liquid'), h('div.swatches', film.colors.accents.map((a, i) => h('label.swatch', { style: { '--c': a }, title: `Colour ${i + 1}` }, h('input', { type: 'color', value: a, 'aria-label': `Liquid colour ${i + 1}`, oninput: e => { e.target.parentElement.style.setProperty('--c', e.target.value); edit(f => { f.colors.accents[i] = e.target.value }, `accent${i}`) } }))))))
    const file = h('input', { type: 'file', accept: '.svg,image/svg+xml', hidden: true, onchange: async e => {
      const given = e.target.files[0]
      if (!given) return
      try { const logo = await readSvg(await given.text()); if (!normalize({ logo }).logo) throw new Error('That SVG is too detailed for glass. Use a simpler version of the logo.'); edit(f => { f.logo = logo }, '', { form: true }) } catch (e) { toast(e.message, { seconds: 9 }) }
      file.value = ''
    } })
    const letters = choices('Letters', Object.entries(FONTS).map(([name, { about }]) => [name, name, about]), film.font, v => edit(f => { f.font = v }), 'fonts')
    for (const span of letters.querySelectorAll('span')) span.style.fontFamily = `"${span.textContent}"`
    return [
      h('div.field', h('span.label', 'Colours'), paletteButtons(film, p => edit(f => { f.colors = { background: p.background, accents: [...p.accents] } }, '', { form: true })), colors),
      h('div.field', h('span.label', 'Letters'), letters),
      h('div.field', h('span.label', 'Logo'), h('div.logo', film.logo ? glyph(film.logo, 56) : h('p', 'Your logo is cast in glass in the Logo shot.'), h('div.bar', h('button.quiet', { type: 'button', onclick: () => file.click() }, film.logo ? 'Replace' : 'Add an SVG'), film.logo && h('button.quiet', { type: 'button', onclick: () => edit(f => { f.logo = null }, '', { form: true }) }, 'Remove'), file))),
      h('div.field', h('span.label', 'Music'), choices('Music', Object.entries(MOOD_WORDS).map(([k, [name]]) => [k, name]), film.mood, v => { edit(f => { f.mood = v }); about.textContent = MOOD_WORDS[v][1] }), ...(() => { about = h('small', MOOD_WORDS[film.mood][1]); return [about] })()),
      h('div.field', h('label', { for: 'tempo' }, 'Tempo'), h('input', { id: 'tempo', type: 'range', min: '80', max: '160', value: String(film.bpm), oninput: e => { edit(f => { f.bpm = +e.target.value }, 'bpm'); tempo.textContent = `${film.bpm} beats a minute`; say() } }), tempo),
      length,
    ]
  }
  let about

  // --- saving ---
  const save = debounce(saveNow, 900)
  async function saveNow() {
    if (!dirty || conflict || saving) return saving
    dirty = false
    const sent = film
    saving = api.save(id, sent, rev).then(r => { rev = r.rev; if (!dirty) status.textContent = 'Saved' }, e => {
      dirty = true
      if (e instanceof ApiError && e.status === 409) return clash(e.body)
      status.replaceChildren(`Not saved. ${e.message} `, h('button.text', { type: 'button', onclick: () => saveNow() }, 'Try again'))
      if (e.status === 0) setTimeout(() => { if (!gone) saveNow() }, 8000)
    })
    await saving
    saving = null
    if (dirty && !conflict && status.textContent === 'Saving') save()
  }
  function clash({ rev: theirs, film: other }) {
    conflict = true
    status.textContent = 'Not saved'
    let chosen = false
    const settle = fn => () => { chosen = true; conflict = false; box.close(); fn() }
    const box = dialog('This film was changed somewhere else', h('div.ask', h('p', 'Another tab or person saved it after you opened it here. Which version should stay?'), h('div.bar', h('button.main', { type: 'button', onclick: settle(() => { rev = theirs; past.push(film); use(normalize(other), { form: true }); title.value = film.title; dirty = false; save.cancel(); status.textContent = 'Saved' }) }, 'Use the other version'), h('button.quiet', { type: 'button', onclick: settle(() => { rev = theirs; dirty = true; saveNow() }) }, 'Keep mine'))), { guard: () => chosen, onclose: () => { if (!chosen && !gone) clash({ rev: theirs, film: other }) } }) // some browsers close it on a second Escape
  }
  const beforeLeaving = e => { if (dirty || saving) { saveNow(); e.preventDefault() } }

  async function exportFilm() { if (playing) pause(); openExport({ film, format, sound, stills }) }

  function keys(e) {
    if (document.querySelector('dialog[open]')) return
    const typing = e.target.closest('input:not([type=radio]):not([type=checkbox]):not([type=range]),textarea'), mod = e.ctrlKey || e.metaKey
    if (mod && e.key.toLowerCase() === 'z' && !(typing && typing.type === 'search')) { e.preventDefault(); return e.shiftKey ? step(future, past) : step(past, future) }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); return step(future, past) }
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); return save.now() }
    if (typing || mod) return
    if (e.key === ' ' && !e.target.closest('button,[role=radio],label,input') ) { e.preventDefault(); playing ? pause() : play() } else if (e.key === ' ' && e.target.closest('.clip .face')) { e.preventDefault(); playing ? pause() : play() } else if ((e.key === 'Delete' || e.key === 'Backspace') && e.target.closest('.clip')) { e.preventDefault(); removeShot(e.target.closest('.clip').dataset.id) }
  }
  addEventListener('keydown', keys)
  addEventListener('beforeunload', beforeLeaving)

  status.textContent = 'Saved'
  show('shot')
  draw()
  sizes.observe(well)
  seek(bestOf(script.shots[0]))

  return {
    /** Saves what is left and takes the page apart. Answers false when the person should stay. */
    async close() {
      save.cancel()
      if (saving) await saving
      if (dirty && !conflict) await saveNow()
      if (dirty && !confirm('The last changes are not saved. Leave anyway?')) return false
      if (document.querySelector('dialog [data-making]') && !confirm('Stop making the video?')) return false
      gone = true
      for (const open of document.querySelectorAll('dialog')) open.close()
      removeEventListener('keydown', keys)
      removeEventListener('beforeunload', beforeLeaving)
      sizes.disconnect()
      redrawSoon.cancel()
      sound.dispose()
      stage.dispose()
      stills.clear()
      stills.pause(false)
      return true
    },
  }
}

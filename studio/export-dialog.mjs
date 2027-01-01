// The window that makes the video, the sound or the code.
import { h, dialog, download, fileName } from './dom.mjs'
import { choices } from './fields.mjs'
import { makeFilm, sizeAt, paste } from './stage.mjs'
import { exportVideo } from './export-video.mjs'
import { exportProject } from './export-project.mjs'
import { wav } from '../src/sound/synth.mjs'

const SHAPES = [['wide', 'Wide'], ['vertical', 'Vertical'], ['square', 'Square'], ['feed', 'Feed']]
const SIZES = [['720', '720p', 'Quick to make'], ['1080', '1080p', 'Right for most places'], ['2160', '4K', 'Four times the work of 1080p']]
const FINISH = [['4', 'Draft'], ['8', 'Fine'], ['16', 'Finest']]
const left = s => (s > 90 ? `About ${Math.round(s / 60)} minutes left` : s > 5 ? `About ${Math.ceil(s / 5) * 5} seconds left` : 'Nearly done')

export function openExport({ film, format, sound, stills }) {
  const want = { format, size: '1080', samples: '8' }, name = fileName(film.title)
  let job = null, url = null
  const body = h('div.export')
  const stay = e => { if (job) e.preventDefault() }
  addEventListener('beforeunload', stay)
  const box = dialog('Get the film', body, { guard: () => !job || confirm('Stop making the video?'), onclose: () => { removeEventListener('beforeunload', stay); job?.abort(); stills.pause(false); if (url) URL.revokeObjectURL(url) } })

  function start(problem) {
    const size = h('small'), say = () => { const [w, hgt] = sizeAt(want.format, +want.size); size.textContent = `${w} by ${hgt} pixels, 60 frames a second, as MP4.` }
    const set = key => v => { want[key] = v; say() }, note = h('p.note', { role: 'status' })
    const other = (label, run) => h('button.quiet', { type: 'button', onclick: async e => { const b = e.currentTarget; b.disabled = true; note.textContent = 'One moment.'; try { await run(); note.textContent = 'Downloaded.' } catch (e) { note.textContent = e.message } b.disabled = false } }, label)
    say()
    body.replaceChildren(...[
      problem && h('p.problem', { role: 'alert' }, problem),
      h('div.field', h('span.label', 'Shape'), choices('Shape', SHAPES, want.format, set('format'))),
      h('div.field', h('span.label', 'Size'), choices('Size', SIZES, want.size, set('size')), size),
      h('div.field', h('span.label', 'Finish'), choices('Finish', FINISH, want.samples, set('samples')), h('small', 'How smooth the glass, blur and motion are. Finest takes four times as long as Draft.')),
      h('div.bar', h('button.main', { type: 'button', onclick: make }, 'Make the video')),
      h('p.note', 'The video is made on this computer, in this tab. Keep it open until it is done.'),
      h('div.also', h('h3', 'Other ways to take it with you'), h('div.bar',
        other('Sound only, as WAV', async () => { const track = await sound.track(film); if (!track) throw new Error('The music could not be made.'); download(new Blob([wav([track.left, track.right], track.rate)], { type: 'audio/wav' }), `${name}.wav`) }),
        other('The code, as a zip', async () => download(await exportProject(film, await sound.track(film)), `${name}.zip`))), note, h('small', 'The code is a liquid-motion project with your pictures and sound, for finishing by hand.')),
    ].filter(Boolean))
  }

  async function make() {
    const mine = (job = new AbortController()), bar = h('progress', { max: '1', value: '0', 'aria-label': 'Making the video' }), words = h('p', { role: 'status' }, 'Composing the music'), [width, height] = sizeAt(want.format, +want.size)
    stills.pause(true)
    body.replaceChildren(h('div.making', { 'data-making': '' }, bar, words, h('button.quiet', { type: 'button', onclick: () => mine.abort() }, 'Stop')))
    let screen = null, said = 0
    const ask = async () => { try { if (!mine.signal.aborted && !document.hidden) screen = await navigator.wakeLock?.request('screen') } catch { /* only a nicety */ } }
    ask()
    try {
      const track = await Promise.race([sound.track(film), new Promise((_, stop) => mine.signal.addEventListener('abort', () => stop(mine.signal.reason)))]), began = performance.now()
      mine.signal.throwIfAborted()
      words.textContent = 'Getting ready'
      const { blob, notes } = await exportVideo({ film: makeFilm(film), width, height, samples: +want.samples, sound: track, signal: mine.signal, onProgress: ({ done, total, secondsLeft }) => {
        bar.value = done / total
        if (performance.now() - said > 1000 && performance.now() - began > 2500) { said = performance.now(); words.textContent = `${Math.floor((done / total) * 100)}% done. ${left(secondsLeft)}.` }
      } })
      if (!track) notes.unshift('The music could not be made, so the video is silent.')
      job = null
      url = URL.createObjectURL(blob)
      const file = `${name}-${want.format}-${want.size === '2160' ? '4k' : want.size + 'p'}.mp4`
      body.replaceChildren(h('div.done', h('video', { src: url, controls: true, playsinline: true, loop: false }), h('div.bar', h('a.main', { href: url, download: file }, 'Download the video'), h('button.quiet', { type: 'button', onclick: () => { URL.revokeObjectURL(url); url = null; start() } }, 'Make another')), h('p.note', `${file}, ${(blob.size / 1e6).toFixed(1)} MB.`), notes.map(n => h('p.problem', n))))
      body.querySelector('a.main').focus()
    } catch (e) {
      job = null
      if (!box.open) return
      if (e.name !== 'AbortError') console.error(e)
      start(e.name === 'AbortError' ? null : e.message)
    } finally { stills.pause(false); screen?.release?.().catch(() => {}) }
  }
  start()
}

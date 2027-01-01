// Composes the film's music in the background and plays it in step with the picture.
import { debounce } from './dom.mjs'

/** What the music depends on. Words and colours do not change it, except where a shot counts them. */
const keyOf = film => JSON.stringify([film.bpm, film.mood, film.shots.map(s => [s.type, s.beats, s.props])])

export function createSound({ onchange }) {
  const worker = new Worker(new URL('../src/sound/worker.mjs', import.meta.url), { type: 'module' })
  let context, source, gain, buffer = null, track = null, made = '', wanted = '', job = 0, state = 'none', muted = false, startedAt = 0, from = 0, waiting = []
  const tell = s => { state = s; onchange?.(s) }
  const settle = () => { const list = waiting; waiting = []; for (const done of list) done() }
  worker.onmessage = ({ data }) => {
    if (data.id !== job) return // an older one: a newer film is on its way
    made = wanted
    if (data.error) { console.error(data.error); track = buffer = null; tell('failed') } else {
      track = { left: data.left, right: data.right, rate: data.rate }
      buffer = null
      tell('ready')
      if (source) api.play(api.time()) // swap it in without losing the place
    }
    settle()
  }
  worker.onerror = e => { console.error(e.message); made = wanted; track = null; tell('failed'); settle() }
  const send = film => { wanted = keyOf(film); if (wanted === made) return tell(track ? 'ready' : 'failed'); tell('working'); worker.postMessage({ id: ++job, film }) }
  const later = debounce(send, 500)

  const api = {
    get state() { return state },
    get muted() { return muted },
    /** Call this whenever the film changes. */
    update(film) { const key = keyOf(film); if (key === wanted && state !== 'none') return; wanted = key; tell('working'); later(film) },
    /** The finished track for this film, or null when it could not be made. */
    async track(film) { later.cancel(); const key = keyOf(film); if (key !== made || !track) { const ready = new Promise(done => waiting.push(done)); wanted = ''; send(film); await ready } return track },
    play(at) {
      context ||= new AudioContext({ latencyHint: 'interactive' })
      context.resume()
      api.stop()
      from = at
      startedAt = context.currentTime + 0.03
      if (!track) return
      if (!buffer) { buffer = context.createBuffer(2, track.left.length, track.rate); buffer.copyToChannel(track.left, 0); buffer.copyToChannel(track.right, 1) }
      if (at >= buffer.duration) return
      gain = context.createGain()
      gain.gain.value = muted ? 0 : 1
      source = context.createBufferSource()
      source.buffer = buffer
      source.connect(gain).connect(context.destination)
      source.start(startedAt, at)
    },
    stop() { if (source) { try { source.stop() } catch {} source.disconnect(); source = null } },
    /** Seconds into the film that are being heard, or null when nothing can keep time. */
    time: () => (context && context.state === 'running' ? from + Math.max(0, context.currentTime - startedAt - (context.outputLatency || 0)) : null),
    mute(on) { muted = on; if (gain) gain.gain.value = on ? 0 : 1 },
    dispose() { later.cancel(); api.stop(); worker.terminate(); context?.close(); settle() },
  }
  return api
}

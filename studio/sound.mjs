// Composes the film's music in the background and plays it in step with the picture.
import { debounce } from './dom.mjs'

/** What the music depends on. Words and colours do not change it, except where a shot counts them. */
const keyOf = film => JSON.stringify([film.bpm, film.mood, film.shots.map(s => [s.type, s.beats, s.props])])

export function createSound({ onchange }) {
  const worker = new Worker(new URL('../src/sound/worker.mjs', import.meta.url), { type: 'module' })
  /** made is the film the track belongs to; wanted is the film on the page. They differ while a new track is on its way. */
  let context, source, gain, buffer = null, track = null, made = null, wanted = null, last = 0, state = 'none', muted = false, sounding = false, startedAt = 0, from = 0
  const jobs = new Map(), tell = s => { state = s; onchange?.(s) }
  const post = (film, done) => { const id = ++last; jobs.set(id, { key: keyOf(film), done }); worker.postMessage({ id, film }) }
  function finish(id, { left, right, rate, error }) {
    const job = jobs.get(id), result = error ? null : { left, right, rate }
    jobs.delete(id)
    if (error) console.error(error)
    job?.done?.(result)
    if (!job || job.key !== wanted) return // the film has changed since: another track is coming, or is here already
    made = job.key
    track = result
    buffer = null
    tell(track ? 'ready' : 'failed')
    if (sounding && track) api.play(api.time() ?? from) // swap it in without losing the place
  }
  worker.onmessage = ({ data }) => finish(data.id, data)
  worker.onerror = e => { for (const id of [...jobs.keys()]) finish(id, { error: e.message || 'The composer did not start.' }) }
  const later = debounce(film => { if (wanted !== made) post(film) }, 500)

  const api = {
    get state() { return state },
    get muted() { return muted },
    /** Call this whenever the film changes. */
    update(film) {
      const key = keyOf(film)
      if (key === wanted) return
      wanted = key
      if (key === made) { later.cancel(); return tell(track ? 'ready' : 'failed') }
      tell('working')
      later(film)
    },
    /** The finished track for this film, or null when it could not be made. */
    async track(film) {
      const key = keyOf(film)
      if (key === made && track) return track
      later.cancel()
      wanted = key
      tell('working')
      return new Promise(done => post(film, done))
    },
    play(at) {
      context ||= new AudioContext({ latencyHint: 'interactive' })
      context.resume()
      api.stop()
      sounding = true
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
    stop() { sounding = false; if (source) { try { source.stop() } catch {} source.disconnect(); source = null } },
    /** Seconds into the film that are being heard, or null when nothing can keep time. */
    time: () => (context && context.state === 'running' ? from + Math.max(0, context.currentTime - startedAt - (context.outputLatency || 0)) : null),
    mute(on) { muted = on; if (gain) gain.gain.value = on ? 0 : 1 },
    dispose() { later.cancel(); api.stop(); worker.terminate(); context?.close(); for (const { done } of jobs.values()) done?.(null); jobs.clear() },
  }
  return api
}

// The studio's sound player, with a stand-in for the composer: the music always belongs to the film you see.
import test from 'node:test'
import assert from 'node:assert/strict'

const posted = []
let worker, started = []
globalThis.Worker = class { constructor() { worker = this } postMessage(m) { posted.push(m) } terminate() {} }
globalThis.AudioContext = class {
  state = 'running'; currentTime = 0; destination = {}
  resume() {} close() {}
  createBuffer(c, length, rate) { return { duration: length / rate, copyToChannel() {} } }
  createGain() { return { gain: {}, connect: () => ({}) } }
  createBufferSource() { return { connect: g => g, disconnect() {}, stop() {}, start(at, from) { started.push({ length: this.buffer.duration, from }) } } }
}
const { createSound } = await import('../studio/sound.mjs')
const film = bpm => ({ bpm, mood: 'bright', shots: [] }), wait = ms => new Promise(done => setTimeout(done, ms))
/** The composer finishes a job. The track is as many samples long as the film's tempo, so that they can be told apart. */
const finish = (m, error) => worker.onmessage({ data: error ? { id: m.id, error } : { id: m.id, left: new Float32Array(m.film.bpm), right: new Float32Array(m.film.bpm), rate: 1 } })
const begin = () => { posted.length = 0; started = []; return createSound({}) }
const soon = p => Promise.race([p, wait(1500).then(() => 'never')])

test('a change made while composing is composed too', async () => {
  const s = begin()
  s.update(film(100)); await wait(520)
  s.update(film(110)); finish(posted[0]); await wait(520)
  assert.deepEqual(posted.map(p => p.film.bpm), [100, 110])
  finish(posted[1])
  assert.equal(s.state, 'ready')
  assert.equal((await soon(s.track(film(110)))).left.length, 110)
})
test('undoing while composing keeps the music of the film you see', async () => {
  const s = begin()
  s.update(film(100)); await wait(520); finish(posted[0])
  s.update(film(110)); await wait(520)
  s.update(film(100)); await wait(520)
  finish(posted[1])
  assert.equal(s.state, 'ready')
  assert.equal((await soon(s.track(film(100)))).left.length, 100)
})
test('music that is ready during playback is heard at once', async () => {
  const s = begin()
  s.update(film(100)); await wait(520)
  s.play(3)
  assert.equal(started.length, 0)
  finish(posted[0])
  assert.deepEqual(started, [{ length: 100, from: 3 }])
  s.stop()
  s.update(film(90)); await wait(520); finish(posted[1])
  assert.equal(started.length, 1, 'but not when it is paused')
})
test('asking again after it failed tries again, and never hangs', async () => {
  const s = begin()
  s.update(film(100)); await wait(520); finish(posted[0], 'no'); assert.equal(s.state, 'failed')
  const again = s.track(film(100)); await wait(10)
  assert.equal(posted.length, 2)
  finish(posted[1])
  assert.equal((await soon(again)).left.length, 100)
  const lost = s.track(film(140)); await wait(10); s.dispose()
  assert.equal(await soon(lost), null)
})

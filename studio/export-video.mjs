// Makes the MP4 in the browser: every frame is drawn and handed to the WebCodecs encoders. Nothing is sent anywhere.
import { createRuntime } from '../src/runtime.mjs'
import { createMp4 } from './mp4.mjs'

const NO_VIDEO = 'This browser cannot make MP4 video. Use a recent Chrome, Edge or Safari, and open the studio on this computer or over https.'
const OPUS_NOTE = 'This browser cannot make AAC sound, so the sound is Opus. Some players, such as QuickTime, will be silent. Use Chrome or Edge on Windows or Mac for AAC.'
const SILENT_NOTE = 'This browser cannot make sound files, so the video is silent. Use Chrome or Edge on Windows or Mac.'

/** A way to give the page a turn that is not slowed down in a hidden tab, as timers and animation frames are. */
function ticker() {
  const { port1, port2 } = new MessageChannel(), waiting = []
  port1.onmessage = () => waiting.shift()()
  return { tick: () => new Promise(next => { waiting.push(next); port2.postMessage(0) }), close: () => port1.close() }
}

const close = encoder => { if (encoder && encoder.state !== 'closed') encoder.close() }

/** The encoders hand descriptions over as an ArrayBuffer or a view of one. */
const bytes = d => (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d))
const copy = chunk => { const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); return data }

/** H.264 High if the browser has it, at a level that holds this size and speed; else Main, else Baseline. */
async function videoConfig(width, height, fps, bitrate) {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16)
  // level, blocks a frame, blocks a second, bits a second (High profile)
  const levels = [['2A', 8704, 522240, 62.5e6], ['33', 36864, 983040, 300e6], ['34', 36864, 2073600, 300e6]]
    .filter(([, frame, second, bits]) => blocks <= frame && blocks * fps <= second && bitrate <= bits)
  for (const profile of ['6400', '4D00', '42E0']) for (const [level] of levels) {
    const config = { codec: `avc1.${profile}${level}`, width, height, framerate: fps, bitrate, avc: { format: 'avc' }, latencyMode: 'quality' }
    if ((await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) return config
  }
  throw new Error(levels.length ? NO_VIDEO : `${width} x ${height} at ${fps} frames a second is too big for an MP4 video.`)
}

const soundConfig = (codec, rate) => ({ codec: codec === 'aac' ? 'mp4a.40.2' : 'opus', sampleRate: rate, numberOfChannels: 2, bitrate: 192000 })
async function soundCodec(rate) {
  if (typeof AudioEncoder === 'undefined') return null
  for (const codec of ['aac', 'opus']) if ((await AudioEncoder.isConfigSupported(soundConfig(codec, rate)).catch(() => null))?.supported) return codec
  return null
}

/** Encode two channels. length is the number of samples to feed: past the end of the sound it is silence. */
async function encodeSound(config, { left, right }, length, output, guard) {
  let failed = null
  const encoder = new AudioEncoder({ output, error: e => { failed = e } }), rate = config.sampleRate, step = 4800
  try {
    encoder.configure(config)
    for (let at = 0; at < length; at += step) {
      guard()
      const n = Math.min(step, length - at), data = new Float32Array(n * 2)
      data.set(left.subarray(at, at + n), 0)
      data.set(right.subarray(at, at + n), n)
      const block = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfChannels: 2, numberOfFrames: n, timestamp: Math.round((at * 1e6) / rate), data })
      encoder.encode(block)
      block.close()
    }
    await encoder.flush()
  } catch (e) { throw failed || e } finally { close(encoder) }
  if (failed) throw failed
}

/**
 * How many samples an encoder puts in front of the sound. The browser does not say for AAC, so this encodes a short
 * sweep, decodes it again and looks for where it came out. Resolves to null when it cannot tell.
 */
export async function encoderDelay(config) {
  if (typeof AudioDecoder === 'undefined') return null
  const rate = config.sampleRate, from = 4096, sweep = Float32Array.from({ length: 2048 }, (_, i) => {
    const t = i / rate
    return Math.sin(2 * Math.PI * (300 + 30000 * t) * t) * Math.sin((Math.PI * i) / 2048) * 0.5
  })
  const signal = new Float32Array(16384)
  signal.set(sweep, from)
  const chunks = []
  let description
  try {
    await encodeSound(config, { left: signal, right: signal }, signal.length, (chunk, meta) => { description ||= meta?.decoderConfig?.description; chunks.push(chunk) }, () => {})
    const heard = new Float32Array(signal.length + 16384)
    let at = 0, failed = null
    const decoder = new AudioDecoder({
      error: e => { failed = e },
      output: block => {
        const part = new Float32Array(block.numberOfFrames)
        block.copyTo(part, { planeIndex: 0, format: 'f32-planar' })
        heard.set(part.subarray(0, heard.length - at), at)
        at = Math.min(at + part.length, heard.length)
        block.close()
      },
    })
    // Without its description an Opus decoder skips nothing, which is what we want to measure.
    decoder.configure({ codec: config.codec, sampleRate: rate, numberOfChannels: 2, ...(config.codec !== 'opus' && description ? { description } : {}) })
    for (const chunk of chunks) decoder.decode(chunk)
    await decoder.flush()
    close(decoder)
    if (failed) return null
    let best = 0, lag = null
    for (let d = 0; d <= 8192; d++) {
      let dot = 0, power = 0
      for (let i = 0; i < sweep.length; i++) { const h = heard[from + d + i]; dot += h * sweep[i]; power += h * h }
      const match = power ? dot / Math.sqrt(power) : 0
      if (match > best) { best = match; lag = d }
    }
    const most = Math.sqrt(sweep.reduce((n, v) => n + v * v, 0))
    return best > most * 0.8 ? lag : null
  } catch { return null }
}

/**
 * Draw and encode a whole film. film comes from defineFilm; sound is null or { left, right, rate: 48000 }.
 * onProgress gets { done, total, secondsLeft }. Resolves to { blob, notes }, where notes are sentences for the user.
 * The page must have loaded the film's fonts.
 */
export async function exportVideo({ film, width, height, samples = 4, bitrate, sound = null, onProgress, signal }) {
  signal?.throwIfAborted()
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') throw new Error(NO_VIDEO)
  const notes = [], W = Math.round(width / 2) * 2, H = Math.round(height / 2) * 2, { fps } = film
  const total = Math.round(film.duration * fps)
  bitrate ||= Math.round(Math.min(Math.max(W * H * fps * 0.14, 4e6), 40e6))
  const config = await videoConfig(W, H, fps, bitrate)
  await film.prepare?.()
  await globalThis.document?.fonts?.ready

  const { tick, close: closeTicker } = ticker()
  let canvas, runtime, encoder, failed = null, wake = () => {}
  const guard = () => { signal?.throwIfAborted(); if (failed) throw failed }
  const stop = () => { close(encoder); wake() }
  signal?.addEventListener('abort', stop)
  try {
    let mp4Sound = null, codec = null
    if (sound) {
      codec = await soundCodec(sound.rate)
      if (!codec) notes.push(SILENT_NOTE)
      else if (codec === 'opus') notes.push(OPUS_NOTE)
    }
    if (codec) {
      const samplesInFilm = Math.min(sound.left.length, Math.round((total / fps) * sound.rate))
      // Opus says how long its delay is. AAC does not, so measure it; 1024 is the least an AAC-LC encoder can add.
      const measured = codec === 'aac' ? await encoderDelay(soundConfig(codec, sound.rate)) : null
      const delay = codec === 'aac' ? (measured >= 1024 ? measured : /Mac/.test(navigator.userAgent) ? 2112 : 1024) : undefined
      mp4Sound = { codec, rate: sound.rate, channels: 2, delay, samples: samplesInFilm }
    }
    const mp4 = createMp4({ width: W, height: H, fps, sound: mp4Sound })
    if (mp4Sound) {
      // Silence after the end pushes the last real samples out of the encoder. The file is told to stop before it.
      const length = mp4Sound.samples, padded = length + (mp4Sound.delay ?? 312) + 1024
      const clipped = { left: sound.left.subarray(0, length), right: sound.right.subarray(0, length) }
      let described = false
      await encodeSound(soundConfig(codec, sound.rate), clipped, padded, (chunk, meta) => {
        const description = meta?.decoderConfig?.description
        if (description && !described) { mp4.setAudioConfig(bytes(description)); described = true }
        mp4.addAudio({ data: copy(chunk), duration: chunk.duration })
      }, guard)
    }

    guard()
    canvas = document.createElement('canvas')
    runtime = createRuntime(film, canvas, W, H)
    const gl = canvas.getContext('webgl2')
    encoder = new VideoEncoder({
      error: e => { failed = e; wake() },
      output: (chunk, meta) => {
        const made = meta?.decoderConfig
        // colorSpace is what the encoder really converted the canvas to, which is not always BT.709 limited range.
        if (made?.description) mp4.setVideoConfig(bytes(made.description), config.codec, made.colorSpace)
        mp4.addVideo({ data: copy(chunk), key: chunk.type === 'key', timestamp: chunk.timestamp, duration: chunk.duration ?? Math.round(1e6 / fps) })
      },
    })
    encoder.configure(config)
    const time = n => Math.round((n * 1e6) / fps), every = Math.round(fps * 2), started = performance.now()
    for (let n = 0; n < total; n++) {
      while (!failed && !signal?.aborted && encoder.encodeQueueSize > 4) await new Promise(next => { wake = next; encoder.addEventListener('dequeue', next, { once: true }) })
      guard()
      runtime.frame(n, samples)
      if (gl.isContextLost()) throw new Error('The graphics card stopped drawing. Close other tabs that use it and export again.')
      const frame = new VideoFrame(canvas, { timestamp: time(n), duration: time(n + 1) - time(n) })
      try { encoder.encode(frame, { keyFrame: n % every === 0 }) } finally { frame.close() }
      onProgress?.({ done: n + 1, total, secondsLeft: ((performance.now() - started) / 1000 / (n + 1)) * (total - n - 1) })
      await tick()
    }
    await encoder.flush()
    guard()
    return { blob: mp4.finish(), notes }
  } catch (e) {
    // closing the encoder to stop it makes its own error, which is not the one to report
    if (signal?.aborted) throw signal.reason
    throw failed || e
  } finally {
    signal?.removeEventListener('abort', stop)
    close(encoder)
    closeTicker()
    if (runtime?.dispose) runtime.dispose()
    else canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
  }
}

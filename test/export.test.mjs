// The browser export: the zip and MP4 writers on their own, then a real second of film through WebCodecs.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { zip } from '../studio/zip.mjs'
import { createMp4 } from '../studio/mp4.mjs'
import { serve } from '../cli/server.mjs'
import { FRAMEWORK } from '../cli/project.mjs'

const has = (tool, flag = '-version') => !spawnSync(tool, [flag]).error
const noFfmpeg = has('ffmpeg') && has('ffprobe') ? false : 'ffmpeg is not installed'
let chromium = null
try { ({ chromium } = createRequire(import.meta.url)('playwright')) } catch {}

const run = (tool, args) => {
  const r = spawnSync(tool, args, { maxBuffer: 1 << 27 })
  assert.equal(r.status, 0, `${tool}: ${r.stderr}`)
  assert.equal(String(r.stderr), '', `${tool} complained`)
  return r.stdout
}
const tmp = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liquid-export-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir }
const probe = file => JSON.parse(run('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', file]))
const pcm = file => { const out = run('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:a', '-ac', '1', '-f', 'f32le', '-']); return new Float32Array(out.buffer, out.byteOffset, out.length / 4) }

/** The box tree of an MP4, as { type, at, body, boxes }. */
function boxes(data, from = 0, to = data.length) {
  const out = [], view = new DataView(data.buffer, data.byteOffset)
  for (let at = from; at < to;) {
    const size = view.getUint32(at), type = String.fromCharCode(...data.subarray(at + 4, at + 8))
    assert.ok(size >= 8 && at + size <= to, `the box ${type} has a wrong size`)
    const deeper = ['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'dinf'].includes(type)
    out.push({ type, at, body: data.subarray(at + 8, at + size), boxes: deeper ? boxes(data, at + 8, at + size) : [] })
    at += size
  }
  return out
}
const find = (list, name) => name.split('/').reduce((found, type) => found.flatMap(b => b.boxes.filter(c => c.type === type)), [{ boxes: list }])
const words = body => Array.from({ length: body.length / 4 | 0 }, (_, i) => new DataView(body.buffer, body.byteOffset).getUint32(i * 4))

/** How many samples later than expected the sound is: the best match around the moment the tone starts. */
function lag(heard, expected, from = 9600, length = 4800, reach = 2000) {
  let best = -Infinity, at = 0
  for (let d = -reach; d <= reach; d++) {
    let dot = 0, power = 1e-9
    for (let i = from; i < from + length; i++) { dot += expected[i] * (heard[i + d] || 0); power += (heard[i + d] || 0) ** 2 }
    if (dot / Math.sqrt(power) > best) { best = dot / Math.sqrt(power); at = d }
  }
  return at
}
/** Silence for a quarter of a second, then a 440 Hz tone that fades in over 50 ms. */
const tone = (i, rate = 48000) => (i < rate / 4 ? 0 : 0.5 * Math.sin((2 * Math.PI * 440 * (i - rate / 4)) / rate) * Math.min(1, (i - rate / 4) / 2400))

test('zip holds the files as they were given', { skip: !has('python3', '--version') && 'python3 is not installed' }, t => {
  const dir = tmp(t), file = path.join(dir, 'a.zip'), binary = Uint8Array.from({ length: 70000 }, (_, i) => (i * 31) % 256)
  fs.writeFileSync(file, zip([{ name: 'film.mjs', data: 'héllo 💧\n' }, { name: 'assets/ünï.bin', data: binary }, { name: 'empty', data: '' }]))
  const script = 'import zipfile,sys,json,hashlib\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps([[i.filename,i.flag_bits,z.read(i).hex()] for i in z.infolist()]))'
  const got = JSON.parse(run('python3', ['-I', '-c', script, file]))
  assert.deepEqual(got.map(g => g[0]), ['film.mjs', 'assets/ünï.bin', 'empty'])
  assert.ok(got.every(g => g[1] & 0x800))
  assert.equal(Buffer.from(got[0][2], 'hex').toString(), 'héllo 💧\n')
  assert.ok(Buffer.from(got[1][2], 'hex').equals(Buffer.from(binary)))
  assert.equal(got[2][2], '')
})

test('the MP4 writer makes a well-formed box tree', async () => {
  const mp4 = createMp4({ width: 64, height: 36, fps: 30, sound: { codec: 'opus', rate: 48000, channels: 2 } })
  mp4.setVideoConfig(Uint8Array.of(1, 100, 0, 30, 255, 224, 0), 'avc1.64001E')
  // frames 0, 2, 1, 3, 4 …: out of order, as with B-frames
  for (let i = 0; i < 45; i++) { const n = i === 1 ? 2 : i === 2 ? 1 : i; mp4.addVideo({ data: new Uint8Array(10).fill(n), key: i % 30 === 0, timestamp: Math.round((n * 1e6) / 30), duration: 33333 }) }
  mp4.setAudioConfig(Uint8Array.from([...Buffer.from('OpusHead'), 1, 2, 0x38, 1, 0x80, 0xbb, 0, 0, 0, 0, 0]))
  for (let i = 0; i < 76; i++) mp4.addAudio({ data: new Uint8Array(5).fill(200), duration: 20000 })
  const data = new Uint8Array(await mp4.finish().arrayBuffer()), tree = boxes(data)
  assert.deepEqual(tree.map(b => b.type), ['ftyp', 'moov', 'mdat'])
  assert.equal(find(tree, 'moov/trak').length, 2)
  const [picture, sound] = find(tree, 'moov/trak/mdia/minf/stbl')
  assert.deepEqual(picture.boxes.map(b => b.type), ['stsd', 'stts', 'ctts', 'stsc', 'stsz', 'stco', 'stss'])
  assert.deepEqual(sound.boxes.map(b => b.type), ['stsd', 'stts', 'stsc', 'stsz', 'stco', 'sgpd', 'sbgp'])
  assert.deepEqual(words(picture.boxes[1].body), [0, 1, 45, 1000], '45 frames of 1000 ticks at 30000 a second')
  assert.deepEqual(words(picture.boxes.at(-1).body), [0, 2, 1, 31])
  assert.deepEqual(words(find(tree, 'moov/trak/edts/elst')[1].body), [0, 1, 45000, 312, 0x10000], 'the Opus delay is skipped')
  // dOps is the OpusHead turned big-endian
  const dops = Buffer.from(data).indexOf('dOps')
  assert.deepEqual([...data.subarray(dops + 4, dops + 15)], [0, 2, 1, 0x38, 0, 0, 0xbb, 0x80, 0, 0, 0])
  // every chunk offset points at its first sample, and the two tracks take turns
  const chunks = [picture, sound].map(s => words(s.boxes.find(b => b.type === 'stco').body).slice(2))
  assert.deepEqual(chunks.map(c => c.length), [3, 4])
  for (const [k, first] of [[0, [0, 15, 30]], [1, [200, 200, 200, 200]]]) assert.deepEqual(chunks[k].map(at => data[at]), first)
  assert.ok(chunks[0][0] < chunks[1][0] && chunks[1][0] < chunks[0][1])
})

test('muxes AAC and B-frames from ffmpeg so that ffmpeg reads them back', { skip: noFfmpeg }, async t => {
  const dir = tmp(t), [source, adts, out] = ['v.mp4', 'a.aac', 'out.mp4'].map(f => path.join(dir, f))
  const samples = Float32Array.from({ length: 96000 }, (_, i) => tone(i))
  fs.writeFileSync(path.join(dir, 'a.f32'), Buffer.from(samples.buffer))
  run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=60:duration=2', '-c:v', 'libx264', '-bf', '2', '-pix_fmt', 'yuv420p', source])
  run('ffmpeg', ['-v', 'error', '-f', 'f32le', '-ar', '48000', '-ac', '1', '-i', path.join(dir, 'a.f32'), '-ac', '2', '-c:a', 'aac', '-b:a', '192k', '-f', 'adts', adts])

  const mp4 = createMp4({ width: 160, height: 90, fps: 60, sound: { codec: 'aac', rate: 48000, channels: 2, delay: 1024, samples: samples.length } })
  const file = fs.readFileSync(source), at = file.indexOf('avcC')
  mp4.setVideoConfig(file.subarray(at + 4, at - 4 + file.readUInt32BE(at - 4)), 'avc1')
  const { packets } = JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'packet=pts_time,pos,size,flags', '-of', 'json', source]))
  for (const p of packets) mp4.addVideo({ data: file.subarray(+p.pos, +p.pos + +p.size), key: p.flags.startsWith('K'), timestamp: Math.round(p.pts_time * 1e6), duration: 16667 })
  for (let a = fs.readFileSync(adts), i = 0; i < a.length;) {
    const length = ((a[i + 3] & 3) << 11) | (a[i + 4] << 3) | (a[i + 5] >> 5)
    mp4.addAudio({ data: a.subarray(i + (a[i + 1] & 1 ? 7 : 9), i + length), duration: 21333 })
    i += length
  }
  fs.writeFileSync(out, new Uint8Array(await mp4.finish().arrayBuffer()))

  run('ffmpeg', ['-v', 'error', '-i', out, '-f', 'null', '-'])
  const { streams } = probe(out), [video, audio] = streams
  assert.equal(+video.nb_read_frames, 120)
  assert.equal(+video.start_time, 0)
  assert.equal(+video.duration, 2)
  assert.equal(video.r_frame_rate, '60/1')
  assert.equal(audio.codec_name, 'aac')
  assert.ok(Math.abs(audio.duration - 2) < 0.001)
  const pictures = f => run('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:v', '-f', 'framemd5', '-']).toString().split('\n').filter(l => l && l[0] !== '#').map(l => l.split(',').pop())
  assert.deepEqual(pictures(out), pictures(source), 'the same pictures in the same order')
  const late = lag(pcm(out), samples)
  assert.ok(Math.abs(late) <= 2, `the sound is off by ${late} samples`)
})

test('exports a second of film in the browser', { skip: noFfmpeg || (!chromium && 'playwright is not installed'), timeout: 180_000 }, async t => {
  const dir = tmp(t), out = path.join(dir, 'film.mp4')
  const html = '<!doctype html><script type="importmap">{ "imports": { "liquid-motion": "/framework/src/index.mjs" } }</script>'
  const { server, url } = await serve(path.join(FRAMEWORK, 'templates/starter'), { '/export': (request, u, response) => { response.setHeader('content-type', 'text/html'); response.end(html) } })
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  t.after(async () => { await browser.close(); server.closeAllConnections(); server.close() })
  const page = await browser.newPage()
  await page.goto(url + '/export')

  const W = 160, H = 90, looked = [0, 30, 59]
  const result = await page.evaluate(async ({ W, H, looked, tone }) => {
    const { exportVideo, encoderDelay } = await import('/framework/studio/export-video.mjs')
    const { createRuntime } = await import('/framework/src/runtime.mjs')
    const { default: whole } = await import('/project/film.mjs')
    // one second from the part with the coloured stages
    const film = { ...whole, duration: 1, setup: stage => { const a = whole.setup(stage); return { scene: (t, s) => a.scene(t + 7, s), paint: (t, s, l) => a.paint(t + 7, s, l) } } }
    const wave = Float32Array.from({ length: 48000 }, (_, i) => new Function('return ' + tone)()(i))
    const base64 = blob => new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result.split(',')[1]); r.readAsDataURL(blob) })

    const progress = []
    const { blob, notes } = await exportVideo({ film, width: W, height: H, samples: 1, sound: { left: wave, right: wave, rate: 48000 }, onProgress: p => progress.push(p) })

    const stopper = new AbortController(), reason = new Error('stopped by the user')
    const stopped = await exportVideo({ film, width: W, height: H, samples: 1, signal: stopper.signal, onProgress: p => { if (p.done === 3) stopper.abort(reason) } }).then(() => null, e => e === reason)

    const canvas = document.createElement('canvas'), flat = document.createElement('canvas'), { frame } = createRuntime(film, canvas, W, H)
    flat.width = W
    flat.height = H
    const ctx = flat.getContext('2d', { willReadFrequently: true })
    const shown = looked.map(n => { frame(n, 1); ctx.drawImage(canvas, 0, 0); return Array.from(ctx.getImageData(0, 0, W, H).data) })
    const delay = await encoderDelay({ codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 })
    return { video: await base64(blob), notes, progress, stopped, shown, delay }
  }, { W, H, looked, tone: tone.toString() })

  fs.writeFileSync(out, Buffer.from(result.video, 'base64'))
  assert.equal(result.progress.length, 60)
  assert.deepEqual(result.progress.at(-1), { done: 60, total: 60, secondsLeft: 0 })
  assert.equal(result.stopped, true, 'an abort throws its reason')
  assert.ok(Math.abs(result.delay - 312) <= 48, `measured an Opus delay of ${result.delay} samples`)

  const data = fs.readFileSync(out)
  assert.deepEqual(boxes(data).map(b => b.type), ['ftyp', 'moov', 'mdat'])
  run('ffmpeg', ['-v', 'error', '-i', out, '-f', 'null', '-'])
  const { streams, format } = probe(out), [video, audio] = streams
  assert.deepEqual([video.codec_name, video.width, video.height, video.r_frame_rate, +video.nb_read_frames], ['h264', W, H, '60/1', 60])
  assert.equal(+video.start_time, 0)
  assert.ok(Math.abs(format.duration - 1) < 0.005, `it lasts ${format.duration} s`)
  assert.ok(['aac', 'opus'].includes(audio.codec_name))
  assert.equal(result.notes.length, audio.codec_name === 'opus' ? 1 : 0)
  assert.ok(Math.abs(audio.duration - 1) < 0.005 && Math.abs(audio.start_time) < 0.005, `sound ${audio.start_time} + ${audio.duration} s`)
  const heard = pcm(out), expected = Float32Array.from({ length: 48000 }, (_, i) => tone(i))
  // ffmpeg hands out the last packet whole, so it may run on by less than one
  assert.ok(heard.length >= 48000 && heard.length < 48000 + 1024, `${heard.length} samples of sound`)
  const late = lag(heard, expected)
  t.diagnostic(`the sound is ${late} samples late`)
  assert.ok(Math.abs(late) <= 240, `the sound is off by ${late} samples`)

  // the colours come back as the canvas showed them, reading the file the way it describes itself
  const raw = run('ffmpeg', ['-v', 'error', '-i', out, '-vf', `select='${looked.map(n => `eq(n,${n})`).join('+')}',scale=in_color_matrix=auto:in_range=auto:out_range=pc:flags=accurate_rnd+full_chroma_int,format=rgb24`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'])
  assert.equal(raw.length, W * H * 3 * looked.length)
  looked.forEach((n, k) => {
    // averages of 10 x 10 blocks, so that halved colour resolution does not count
    let worst = 0, sum = 0, count = 0
    for (let y = 0; y < H; y += 10) for (let x = 0; x < W; x += 10) for (let c = 0; c < 3; c++) {
      let a = 0, b = 0
      for (let j = y; j < Math.min(y + 10, H); j++) for (let i = x; i < x + 10; i++) { a += result.shown[k][(j * W + i) * 4 + c]; b += raw[(k * W * H + j * W + i) * 3 + c] }
      const off = Math.abs(a - b) / (10 * Math.min(10, H - y))
      worst = Math.max(worst, off); sum += off; count++
    }
    t.diagnostic(`frame ${n}: colours off by ${(sum / count).toFixed(2)} levels on average, ${worst.toFixed(2)} at worst`)
    assert.ok(sum / count < 3 && worst < 20, `frame ${n}: colours off by ${(sum / count).toFixed(1)} on average, ${worst.toFixed(1)} at worst`)
  })
  t.diagnostic(`${video.pix_fmt} ${video.color_range} ${video.color_space} ${video.color_transfer} ${video.color_primaries}, sound ${audio.codec_name}`)
})

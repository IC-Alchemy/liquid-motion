// A small MP4 writer for what WebCodecs gives back: one H.264 video track and one AAC or Opus sound track.
// The index (moov) goes before the data, so the file starts playing before it has all arrived.

const text = s => Uint8Array.from(s, c => c.charCodeAt(0))
const be = (size, values) => {
  const out = new Uint8Array(size * values.length), view = new DataView(out.buffer)
  values.forEach((v, i) => {
    if (size === 2) view.setUint16(i * 2, v)
    else if (size === 4) view.setUint32(i * 4, v >>> 0)
    else view.setBigUint64(i * 8, BigInt(v))
  })
  return out
}
const u8 = (...v) => Uint8Array.from(v), u16 = (...v) => be(2, v), u32 = (...v) => be(4, v)
const join = parts => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
const box = (type, ...parts) => { const body = join(parts); return join([u32(body.length + 8), text(type), body]) }
const full = (type, version, flags, ...parts) => box(type, u32(version * 0x1000000 + flags), ...parts)
const table = (type, version, rows, width = 1) => full(type, version, 0, u32(rows.length / width), u32(...rows))
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)

// The numbers the MP4 standard gives to the names WebCodecs uses.
const PRIMARIES = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 }
const TRANSFER = { bt709: 1, smpte170m: 6, linear: 8, 'iec61966-2-1': 13, pq: 16, hlg: 18 }
const MATRICES = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 }

/** [[count, value], …] from a list of values, flattened for a table. */
const runs = values => {
  const out = []
  for (const v of values) { if (out.length && out[out.length - 1] === v) out[out.length - 2]++; else out.push(1, v) }
  return out
}

/** An MPEG-4 descriptor: a tag, its length in four bytes, then the body. */
const descriptor = (tag, ...parts) => { const body = join(parts), n = body.length; return join([u8(tag, 0x80 | (n >> 21), 0x80 | ((n >> 14) & 127), 0x80 | ((n >> 7) & 127), n & 127), body]) }

const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350]
/** The two bytes that describe AAC-LC, for an encoder that does not hand them over. */
const defaultAsc = (rate, channels) => { const i = AAC_RATES.indexOf(rate); return u8(0x10 | (i >> 1), ((i & 1) << 7) | (channels << 3)) }

/** WebCodecs describes Opus with an OpusHead (little-endian, "OpusHead" in front). MP4 wants dOps: the same, big-endian. */
function opusBox(head, rate, channels, delay) {
  if (!head) return box('dOps', u8(0, channels), u16(delay), u32(rate), u16(0), u8(0))
  const v = new DataView(head.buffer, head.byteOffset, head.byteLength)
  const family = head[18], map = family ? head.subarray(19, 21 + head[9]) : new Uint8Array(0)
  return box('dOps', u8(0, head[9]), u16(v.getUint16(10, true)), u32(v.getUint32(12, true)), u16(v.getUint16(16, true)), u8(family), map)
}

const isOpusHead = d => d && d.length >= 19 && String.fromCharCode(...d.subarray(0, 8)) === 'OpusHead'

/**
 * sound is null or { codec: 'aac' | 'opus', rate, channels, delay?, samples? }.
 * delay: samples the encoder put in front (priming), which players are told to skip. Opus says it itself (preSkip);
 * for AAC it defaults to 1024, the least any AAC-LC encoder adds. samples: how much real sound there is (default: as long as the picture).
 * Times are in microseconds. The data handed in is kept, so do not reuse its buffer.
 */
export function createMp4({ width, height, fps, sound = null }) {
  const videoScale = Math.round(fps * 1000), video = [], audio = []
  let avcC = null, audioConfig = null, color = null

  /** Put samples in chunks of about half a second, picture and sound taking turns. */
  function interleave(tracks) {
    const chunks = []
    tracks.forEach((track, order) => {
      let chunk = null
      for (const s of track.samples) {
        const slot = Math.floor((s.dts / track.scale) * 2)
        if (chunk?.slot !== slot) chunks.push((chunk = { slot, order, track, samples: [] }))
        chunk.samples.push(s)
      }
    })
    return chunks.sort((a, b) => a.slot - b.slot || a.order - b.order)
  }

  function videoTrack() {
    const pts = video.map(s => Math.round((s.timestamp * videoScale) / 1e6)), dts = [...pts].sort((a, b) => a - b), first = dts[0]
    const last = video[pts.indexOf(dts[dts.length - 1])], lasts = Math.round((last.duration * videoScale) / 1e6) || 1000
    const deltas = dts.map((d, i) => (i + 1 < dts.length ? dts[i + 1] - d : lasts))
    // Frames that arrive out of order (B-frames) are decoded early, and shown this much later than decoded.
    const lead = pts.reduce((most, p, i) => Math.max(most, dts[i] - p), 0), offsets = pts.map((p, i) => p - dts[i] + lead)
    const samples = video.map((s, i) => ({ data: s.data, key: s.key, dts: dts[i] - first, delta: deltas[i], offset: offsets[i] }))
    const length = deltas.reduce((a, b) => a + b, 0)
    return { video: true, scale: videoScale, samples, length, skip: lead, shown: length / videoScale }
  }

  function audioTrack(videoSeconds) {
    const scale = sound.rate, usual = sound.codec === 'aac' ? 1024 : 960
    let at = 0
    const samples = audio.map(s => {
      const delta = Math.round((s.duration * scale) / 1e6) || usual, sample = { data: s.data, key: true, dts: at, delta, offset: 0 }
      at += delta
      return sample
    })
    const head = sound.codec === 'opus' && isOpusHead(audioConfig) ? audioConfig : null
    const skip = head ? head[10] | (head[11] << 8) : sound.delay ?? (sound.codec === 'aac' ? 1024 : 312)
    const real = Math.max(0, Math.min(at - skip, sound.samples ?? Math.round(videoSeconds * scale)))
    return { video: false, scale, samples, length: at, skip, shown: real / scale, head }
  }

  function sampleEntry(track) {
    if (track.video) {
      const c = color || {}
      return box('avc1', u8(0, 0, 0, 0, 0, 0), u16(1), new Uint8Array(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff),
        box('avcC', avcC),
        box('colr', text('nclx'), u16(PRIMARIES[c.primaries] ?? 1, TRANSFER[c.transfer] ?? 1, MATRICES[c.matrix] ?? 1), u8(c.fullRange ? 0x80 : 0)),
        box('pasp', u32(1, 1)))
    }
    const aac = sound.codec === 'aac'
    let codecBox
    if (aac) {
      const bytes = audio.reduce((n, s) => n + s.data.length, 0), rate = Math.round((bytes * 8 * track.scale) / track.length)
      codecBox = full('esds', 0, 0, descriptor(3, u16(0), u8(0),
        descriptor(4, u8(0x40, 0x15, 0, 0, 0), u32(rate, rate), descriptor(5, audioConfig || defaultAsc(sound.rate, sound.channels))),
        descriptor(6, u8(2))))
    } else codecBox = opusBox(track.head, sound.rate, sound.channels, track.skip)
    return box(aac ? 'mp4a' : 'Opus', u8(0, 0, 0, 0, 0, 0), u16(1), u32(0, 0), u16(sound.channels, 16, 0, 0), u32((aac ? sound.rate : 48000) * 0x10000), codecBox)
  }

  /** Opus needs a run-up of 80 ms after a seek. This says so. */
  function preRoll(track) {
    const frames = Math.ceil(3840 / (track.samples[0].delta || 960))
    return [
      full('sgpd', 1, 0, text('roll'), u32(2, 1), u16(-frames & 0xffff)),
      full('sbgp', 0, 0, text('roll'), u32(1, track.samples.length, 1)),
    ]
  }

  function trak(track, id, chunks, wide) {
    const mine = chunks.filter(c => c.track === track), { samples } = track
    const shown = Math.round(track.shown * videoScale)
    const perChunk = []
    mine.forEach((c, i) => { if (perChunk[perChunk.length - 2] !== c.samples.length) perChunk.push(i + 1, c.samples.length, 1) })
    const stbl = [
      full('stsd', 0, 0, u32(1), sampleEntry(track)),
      table('stts', 0, runs(samples.map(s => s.delta)), 2),
      ...(samples.some(s => s.offset) ? [table('ctts', 0, runs(samples.map(s => s.offset)), 2)] : []),
      table('stsc', 0, perChunk, 3),
      full('stsz', 0, 0, u32(0, samples.length), u32(...samples.map(s => s.data.length))),
      full(wide ? 'co64' : 'stco', 0, 0, u32(mine.length), be(wide ? 8 : 4, mine.map(c => c.offset))),
      ...(samples.some(s => !s.key) ? [table('stss', 0, samples.flatMap((s, i) => (s.key ? [i + 1] : [])))] : []),
      ...(!track.video && sound.codec === 'opus' ? preRoll(track) : []),
    ]
    return box('trak',
      full('tkhd', 0, 3, u32(0, 0, id, 0, shown, 0, 0), u16(0, 0, track.video ? 0 : 0x100, 0), MATRIX, u32(track.video ? width * 0x10000 : 0, track.video ? height * 0x10000 : 0)),
      ...(track.skip || !track.video ? [box('edts', full('elst', 0, 0, u32(1, shown, track.skip), u16(1, 0)))] : []),
      box('mdia',
        full('mdhd', 0, 0, u32(0, 0, track.scale, track.length), u16(0x55c4, 0)),
        full('hdlr', 0, 0, u32(0), text(track.video ? 'vide' : 'soun'), u32(0, 0, 0), text(track.video ? 'Video\0' : 'Sound\0')),
        box('minf',
          track.video ? full('vmhd', 0, 1, u16(0, 0, 0, 0)) : full('smhd', 0, 0, u16(0, 0)),
          box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl', ...stbl))))
  }

  function finish() {
    if (!video.length) throw new Error('The video has no frames.')
    if (!avcC) throw new Error('The video encoder did not describe its H.264 stream.')
    const picture = videoTrack(), tracks = [picture]
    if (sound && audio.length) tracks.push(audioTrack(picture.shown))
    const chunks = interleave(tracks)
    const size = chunks.reduce((n, c) => n + c.samples.reduce((m, s) => m + s.data.length, 0), 0)
    const ftyp = box('ftyp', text('isom'), u32(0x200), text('isomiso2avc1mp41'))
    const long = size + 8 > 0xffffffff
    const mdat = long ? join([u32(1), text('mdat'), be(8, [size + 16])]) : join([u32(size + 8), text('mdat')])
    const duration = Math.round(Math.max(...tracks.map(t => t.shown)) * videoScale)
    const moov = (start, wide) => {
      let at = start
      for (const c of chunks) { c.offset = at; for (const s of c.samples) at += s.data.length }
      return box('moov',
        full('mvhd', 0, 0, u32(0, 0, videoScale, duration, 0x10000), u16(0x100, 0, 0, 0, 0, 0), MATRIX, u32(0, 0, 0, 0, 0, 0, tracks.length + 1)),
        ...tracks.map((t, i) => trak(t, i + 1, chunks, wide)))
    }
    // The length of the index does not depend on the offsets in it, so measure first and then fill them in.
    let wide = false, start = ftyp.length + moov(0, wide).length + mdat.length
    if (start + size > 0xffffffff) { wide = true; start = ftyp.length + moov(0, wide).length + mdat.length }
    return new Blob([ftyp, moov(start, wide), mdat, ...chunks.flatMap(c => c.samples.map(s => s.data))], { type: 'video/mp4' })
  }

  return {
    addVideo: ({ data, key, timestamp, duration }) => { video.push({ data, key, timestamp, duration }) },
    addAudio: ({ data, duration }) => { audio.push({ data, duration }) },
    /** colorSpace is what the encoder says it used ({ primaries, transfer, matrix, fullRange }). Default: BT.709, limited range. */
    setVideoConfig: (description, codecString, colorSpace) => { avcC = new Uint8Array(description); if (colorSpace?.matrix) color = colorSpace },
    setAudioConfig: description => { audioConfig = new Uint8Array(description) },
    finish,
  }
}

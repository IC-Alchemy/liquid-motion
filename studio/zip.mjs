// A zip file with everything stored as it is: no compression, which pictures and sound would hardly gain from.

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n
})
const crc32 = data => {
  let c = ~0
  for (const byte of data) c = TABLE[(c ^ byte) & 255] ^ (c >>> 8)
  return ~c >>> 0
}
/** Little-endian fields: [bytes, value] pairs. */
const record = fields => {
  const out = new Uint8Array(fields.reduce((n, [size]) => n + size, 0)), view = new DataView(out.buffer)
  let at = 0
  for (const [size, value] of fields) { if (size === 2) view.setUint16(at, value, true); else view.setUint32(at, value, true); at += size }
  return out
}

/** zip([{ name, data: string or Uint8Array }]) gives the bytes of the archive. Names are UTF-8. */
export function zip(files) {
  if (files.length > 0xffff) throw new Error('Too many files for a zip.')
  const encoder = new TextEncoder(), now = new Date(), parts = [], index = []
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  let offset = 0
  for (const file of files) {
    const name = encoder.encode(file.name), data = typeof file.data === 'string' ? encoder.encode(file.data) : file.data
    if (offset + data.length > 0xfffffff0) throw new Error('Too big for a zip.')
    // version 2.0, UTF-8 names, stored, time, date, CRC, both sizes, name length, no extra field
    const common = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, date], [4, crc32(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]]
    parts.push(record([[4, 0x04034b50], ...common]), name, data)
    index.push(record([[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), name)
    offset += 30 + name.length + data.length
  }
  const indexSize = index.reduce((n, p) => n + p.length, 0)
  const end = record([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, indexSize], [4, offset], [2, 0]])
  const all = [...parts, ...index, end], out = new Uint8Array(offset + indexSize + end.length)
  let at = 0
  for (const p of all) { out.set(p, at); at += p.length }
  return out
}

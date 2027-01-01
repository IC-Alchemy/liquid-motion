// Icons. Each one is SVG path data, turned into a distance field so it can be cast in glass and morph into the others.

const disc = (x, y, r) => `M${x - r} ${y} A${r} ${r} 0 1 1 ${x + r} ${y} A${r} ${r} 0 1 1 ${x - r} ${y} Z `
export { disc }

/**
 * Ready-made icons on a 24×24 grid. Write your own the same way:
 *   { fill, stroke, strokeWidth, box: [x, y, size], soften }
 * fill is path data with holes by the even-odd rule; stroke is a centre line. Give at least one.
 * box is the square of the drawing to use (default [0, 0, 24]). soften rounds the corners (default 3.2).
 */
export const SYMBOLS = {
  Drop: { fill: disc(12, 12, 8.5) },
  Check: { fill: 'M3 14 A2 2 0 1 1 6 11.4 L9.7 15.4 L18.5 5.4 A1.65 1.65 0 0 1 21 7.6 L11.6 18.8 Q9.8 21 7.7 18.8 Z' },
  Play: { fill: 'M7 4.5 Q7 2.5 9 3.6 L20 10.4 Q22 12 20 13.6 L9 20.4 Q7 21.5 7 19.5 Z' },
  Heart: { fill: 'M12 21 C4 15.5 2 11.5 2 8.2 A5.2 5.2 0 0 1 12 6.2 A5.2 5.2 0 0 1 22 8.2 C22 11.5 20 15.5 12 21 Z' },
  Chat: { fill: 'M3.5 16 C0 7 6 2.5 12 2.5 C18 2.5 22 6.2 22 11.3 C22 17 17.6 20 11.5 20 C8.5 19.8 7.8 22 4.5 21.6 C2.6 21.4 4.8 18.6 3.5 16 Z ' + disc(6.9, 11.3, 1.3) + disc(11.9, 11.3, 1.8) + disc(17, 11.3, 1.3) },
  Search: { fill: 'M17.2 13 C16.5 16 23.6 17.4 21.5 20.9 C18.7 24 16.2 16.5 13.1 17.4 A7.9 7.9 0 1 1 17.2 13 Z ' + disc(10, 10, 5.1) },
  Send: { fill: 'M2.6 6 Q1 1 7 3.5 L20 9 Q24 12 20 15 L7 20.5 Q1 23 2.6 18 L4.5 13.5 L14 13 Q16 12 14 11 L4.5 10.5 Z' },
  Mic: { fill: 'M8 6 A4 4 0 0 1 16 6 V10 A4 4 0 0 1 8 10 Z M8 22 Q8 19.5 12 19.5 Q16 19.5 16 22 Z', stroke: 'M5 10.5 A7 7 0 0 0 19 10.5 M12 17.5 V21' },
  Key: { fill: 'M12 9 C14 11 18 9.5 20 10 Q22 10 22 12 V16 H18 V13.5 H16 V15.5 H13.5 V13.5 Q12.5 13 12 15 A5.9 5.9 0 1 1 12 9 Z ' + disc(6.5, 12, 2.2) },
  Phone: { fill: 'M6 5 Q6 1.5 9.5 1.5 H14.5 Q18 1.5 18 5 V19 Q18 22.5 14.5 22.5 H9.5 Q6 22.5 6 19 Z M10.3 18.2 H13.7 V20 H10.3 Z' },
}

/**
 * Draw a symbol flat on a canvas, centred on x, y and s pixels wide.
 * A symbol can also be a whole drawing: { paths: [{ d, m, fill, stroke, width, rule, cut }], box }. m is a 2D matrix and
 * cut takes the shape away from what is under it.
 */
export function drawSymbol(ctx, symbol, x, y, s, color) {
  const [bx, by, size] = symbol.box || [0, 0, 24]
  ctx.save()
  ctx.translate(x - s / 2, y - s / 2)
  ctx.scale(s / size, s / size)
  ctx.translate(-bx, -by)
  ctx.fillStyle = ctx.strokeStyle = color
  for (const { d, m, fill, stroke, width = 1, rule = 'nonzero', cut } of symbol.paths || []) {
    ctx.save()
    if (m) ctx.transform(...m)
    if (cut) ctx.globalCompositeOperation = 'destination-out'
    const path = new Path2D(d)
    if (fill) ctx.fill(path, rule)
    if (stroke) { ctx.lineWidth = width; ctx.lineCap = ctx.lineJoin = 'round'; ctx.stroke(path) }
    ctx.restore()
  }
  if (symbol.fill) ctx.fill(new Path2D(symbol.fill), 'evenodd')
  if (symbol.stroke) {
    ctx.lineWidth = symbol.strokeWidth || (1.65 * size) / 24
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.stroke(new Path2D(symbol.stroke))
  }
  ctx.restore()
}

const FAR = 1e12

/** Squared distance to the nearest zero along one line (Felzenszwalb and Huttenlocher). */
function distance1d(f, n, d, v, z) {
  let k = 0
  v[0] = 0; z[0] = -FAR; z[1] = FAR
  for (let q = 1; q < n; q++) {
    let s
    do { const r = v[k]; s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r) } while (s <= z[k] && --k > -1)
    k++; v[k] = q; z[k] = s; z[k + 1] = FAR
  }
  k = 0
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]] }
}

/** The same in two dimensions, in place. */
export function distance2d(g, n) {
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1)
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) f[y] = g[y * n + x]
    distance1d(f, n, d, v, z)
    for (let y = 0; y < n; y++) g[y * n + x] = d[y]
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) f[x] = g[y * n + x]
    distance1d(f, n, d, v, z)
    for (let x = 0; x < n; x++) g[y * n + x] = d[x]
  }
}

const KERNEL = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map(i => [i, Math.exp((-i * i) / 10)])
const KERNEL_SUM = KERNEL.reduce((s, k) => s + k[1], 0)

/** A light blur. Glass magnifies every pixel ridge in the slopes, so they have to be smooth. */
function smooth(d, n) {
  const h = new Float32Array(n * n), out = new Float32Array(n * n), edge = v => (v < 0 ? 0 : v >= n ? n - 1 : v)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (const [o, k] of KERNEL) s += d[y * n + edge(x + o)] * k; h[y * n + x] = s / KERNEL_SUM }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (const [o, k] of KERNEL) s += h[edge(y + o) * n + x] * k; out[y * n + x] = s / KERNEL_SUM }
  return out
}

const known = new Map() // fields are slow to make, and an editor asks for the same ones again and again

/** Signed distance fields for a set of symbols, one layer each. A field covers 32 grid units, and 24 units are 2.4 in the scene. */
export function symbolFields(symbols, n = 512) {
  const names = Object.keys(symbols), data = new Float32Array(n * n * Math.max(names.length, 1))
  const big = new OffscreenCanvas(n * 2, n * 2), bx = big.getContext('2d', { willReadFrequently: true })
  const small = new OffscreenCanvas(n, n), sx = small.getContext('2d', { willReadFrequently: true })
  names.forEach((name, layer) => {
    const key = n + JSON.stringify(symbols[name])
    if (known.has(key)) return data.set(known.get(key), layer * n * n)
    bx.clearRect(0, 0, n * 2, n * 2)
    drawSymbol(bx, symbols[name], n, n, (n * 2 * 24) / 32, '#fff')
    sx.clearRect(0, 0, n, n)
    sx.filter = `blur(${symbols[name].soften ?? 3.2}px)` // blurred here and cut at half below, which rounds the corners
    sx.drawImage(big, 0, 0, n, n)
    sx.filter = 'none'
    const px = sx.getImageData(0, 0, n, n).data, out = new Float64Array(n * n), inn = new Float64Array(n * n), d = new Float32Array(n * n)
    for (let i = 0; i < n * n; i++) {
      const a = px[i * 4 + 3] / 255
      out[i] = a > 0.5 ? 0 : a <= 0 ? FAR : (0.5 - a) ** 2
      inn[i] = a <= 0.5 ? 0 : a >= 1 ? FAR : (a - 0.5) ** 2
    }
    distance2d(out, n)
    distance2d(inn, n)
    for (let i = 0; i < n * n; i++) d[i] = ((Math.sqrt(out[i]) - Math.sqrt(inn[i])) * 3.2) / n
    if (known.size > 60) known.clear()
    known.set(key, smooth(d, n))
    data.set(known.get(key), layer * n * n)
  })
  return { data, n, layers: Math.max(names.length, 1) }
}

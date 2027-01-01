// Turns an SVG file into the outline data a film can cast in glass.

const SHAPES = 'path,rect,circle,ellipse,line,polyline,polygon', n = v => +(+v).toFixed(3)
const arc = (x, y, rx, ry) => `M${n(x - rx)} ${n(y)} A${n(rx)} ${n(ry)} 0 1 1 ${n(x + rx)} ${n(y)} A${n(rx)} ${n(ry)} 0 1 1 ${n(x - rx)} ${n(y)} Z`

/** Any basic shape as path data. */
function pathOf(el) {
  const v = name => el[name]?.baseVal?.value ?? 0
  switch (el.localName) {
    case 'path': return el.getAttribute('d') || ''
    case 'circle': return v('r') ? arc(v('cx'), v('cy'), v('r'), v('r')) : ''
    case 'ellipse': return v('rx') && v('ry') ? arc(v('cx'), v('cy'), v('rx'), v('ry')) : ''
    case 'line': return `M${n(v('x1'))} ${n(v('y1'))} L${n(v('x2'))} ${n(v('y2'))}`
    case 'polyline': case 'polygon': { const p = [...el.points].map(p => `${n(p.x)} ${n(p.y)}`); return p.length > 1 ? `M${p.join(' L')}${el.localName === 'polygon' ? ' Z' : ''}` : '' }
    case 'rect': {
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map(v)
      if (!w || !h) return ''
      const has = k => el.hasAttribute(k), r = Math.min(has('rx') ? v('rx') : v('ry'), w / 2), q = Math.min(has('ry') ? v('ry') : v('rx'), h / 2)
      return r && q ? `M${n(x + r)} ${n(y)} H${n(x + w - r)} A${n(r)} ${n(q)} 0 0 1 ${n(x + w)} ${n(y + q)} V${n(y + h - q)} A${n(r)} ${n(q)} 0 0 1 ${n(x + w - r)} ${n(y + h)} H${n(x + r)} A${n(r)} ${n(q)} 0 0 1 ${n(x)} ${n(y + h - q)} V${n(y + q)} A${n(r)} ${n(q)} 0 0 1 ${n(x + r)} ${n(y)} Z` : `M${n(x)} ${n(y)} H${n(x + w)} V${n(y + h)} H${n(x)} Z`
    }
  }
  return ''
}
/** 0 (black) to 1 (white), or null for no paint. Gradients count as solid. */
function paint(value) {
  if (!value || value === 'none' || value === 'transparent') return null
  const c = /rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+))?/.exec(value)
  if (!c) return 0.4
  return c[4] !== undefined && +c[4] < 0.05 ? null : (0.2126 * c[1] + 0.7152 * c[2] + 0.0722 * c[3]) / 255
}

/** Answers { paths, box }. Throws an error meant for the person when there is nothing to use. */
export async function readSvg(text) {
  const parsed = new DOMParser().parseFromString(text, 'image/svg+xml'), root = parsed.documentElement
  if (root.localName !== 'svg' || parsed.querySelector('parsererror')) throw new Error('That is not an SVG file. Export the logo as SVG from the program that made it.')
  // styles only resolve in a page, so this uses an empty one in which no script can run
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-same-origin')
  frame.style.cssText = 'position:fixed;left:-9999px;width:800px;height:800px;visibility:hidden'
  document.body.append(frame)
  try {
    const page = frame.contentDocument
    for (const el of root.querySelectorAll('script,foreignObject,image,animate,set,animateTransform')) el.remove()
    for (const el of [root, ...root.querySelectorAll('*')]) for (const { name } of [...el.attributes]) if (/^on/i.test(name)) el.removeAttribute(name)
    const svg = page.importNode(root, true)
    svg.setAttribute('width', '800'); svg.setAttribute('height', '800')
    page.body.append(svg)
    for (let round = 0; round < 4; round++) for (const use of svg.querySelectorAll('use')) {
      const from = svg.querySelector(`[id="${CSS.escape((use.getAttribute('href') || use.getAttribute('xlink:href') || '').slice(1))}"]`), g = page.createElementNS('http://www.w3.org/2000/svg', 'g')
      if (from && !from.contains(use)) {
        g.setAttribute('transform', `${use.getAttribute('transform') || ''} translate(${use.x.baseVal.value} ${use.y.baseVal.value})`)
        for (const k of ['fill', 'stroke', 'class', 'style']) if (use.hasAttribute(k)) g.setAttribute(k, use.getAttribute(k))
        const copy = from.cloneNode(true)
        if (copy.localName === 'symbol') {
          // a symbol is a small drawing of its own, fitted into the place it is used
          const inner = page.createElementNS('http://www.w3.org/2000/svg', 'svg')
          for (const k of ['width', 'height']) inner.setAttribute(k, use.getAttribute(k) || copy.getAttribute(k) || '100%')
          for (const k of ['viewBox', 'preserveAspectRatio']) if (copy.hasAttribute(k)) inner.setAttribute(k, copy.getAttribute(k))
          inner.append(...copy.childNodes)
          g.append(inner)
        } else g.append(copy)
      }
      use.replaceWith(g)
    }
    const found = []
    const back = svg.getScreenCTM().inverse()
    const unseen = el => { for (; el && el !== svg.parentNode; el = el.parentNode) { const s = frame.contentWindow.getComputedStyle(el); if (s.display === 'none' || +s.opacity < 0.05) return true } return false }
    for (const el of svg.querySelectorAll(SHAPES)) {
      if (el.closest('defs,clipPath,mask,pattern,marker,symbol')) continue
      const style = frame.contentWindow.getComputedStyle(el), hidden = style.visibility === 'hidden' || unseen(el)
      const fill = el.localName === 'line' || +style.fillOpacity < 0.05 ? null : paint(style.fill), stroke = +style.strokeOpacity < 0.05 || !parseFloat(style.strokeWidth) ? null : paint(style.stroke), d = pathOf(el)
      if (hidden || !d || (fill === null && stroke === null)) continue
      const box = el.getBoundingClientRect(), m = back.multiply(el.getScreenCTM()), grow = stroke === null ? 0 : parseFloat(style.strokeWidth) / 2
      const corners = (b => [[b.x - grow, b.y - grow], [b.x + b.width + grow, b.y - grow], [b.x - grow, b.y + b.height + grow], [b.x + b.width + grow, b.y + b.height + grow]])(el.getBBox()).map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f])
      const xs = corners.map(c => c[0]), ys = corners.map(c => c[1])
      found.push({ area: box.width * box.height, light: fill ?? stroke, b: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], simple: el.localName === 'rect' || /^M[^MmCcSsQqTt]*$/.test(d), fillOnly: stroke === null, path: { d, m: [m.a, m.b, m.c, m.d, m.e, m.f].map(n), fill: fill !== null, stroke: stroke !== null, width: n(parseFloat(style.strokeWidth) || 1), rule: style.fillRule } })
    }
    const around = list => list.reduce((a, { b }) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [Infinity, Infinity, -Infinity, -Infinity])
    const inside = (a, b) => a[0] >= b[0] - 1e-3 && a[1] >= b[1] - 1e-3 && a[2] <= b[2] + 1e-3 && a[3] <= b[3] + 1e-3
    // a plain white sheet behind everything is the paper, not the logo
    if (found.length > 1 && found[0].simple && found[0].fillOnly && found[0].light > 0.9 && found.every(f => inside(f.b, found[0].b))) found.shift()
    if (!found.length) throw new Error(svg.querySelector('text') ? 'The words in that SVG are still text. Turn them into outlines first, then export it again.' : 'That SVG has no shapes in it. If it holds a photo or a PNG, export a vector version.')
    // white drawn on top of something darker is a hole in it
    found.forEach((f, i) => { f.path.cut = f.light > 0.9 && found.slice(0, i).some(under => under.light < 0.75 && inside(f.b, under.b)) })
    const [x0, y0, x1, y1] = around(found), size = Math.max(x1 - x0, y1 - y0) || 1, pad = size * 0.04
    if (found.length > 400) throw new Error('That SVG is too detailed for glass. Use a simpler version of the logo, with fewer than 400 shapes.')
    return { paths: found.map(f => f.path), box: [n((x0 + x1) / 2 - size / 2 - pad), n((y0 + y1) / 2 - size / 2 - pad), n(size + pad * 2)] }
  } finally { frame.remove() }
}

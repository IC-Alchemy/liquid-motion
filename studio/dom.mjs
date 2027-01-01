// Small helpers for building the page.
import { ICONS } from '../src/kit/index.mjs'

/** h('button.main', { onclick, title }, 'Words', child): an element. Attributes that are false, null or undefined are left out. */
export function h(tag, props, ...children) {
  const [name, ...classes] = tag.split('.'), el = document.createElement(name || 'div')
  if (classes.length) el.className = classes.join(' ')
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { children.unshift(props); props = null }
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x)
    else if (k in el && !k.startsWith('aria') && typeof v !== 'string') el[k] = v
    else el.setAttribute(k, v === true ? '' : v)
  }
  el.append(...children.flat().filter(c => c != null && c !== false))
  return el
}

const NS = 'http://www.w3.org/2000/svg'
/** A film icon or a logo, drawn flat in the colour of the text around it. */
export function glyph(symbol, size = 20) {
  const svg = document.createElementNS(NS, 'svg'), [x, y, w] = symbol?.box || [0, 0, 24]
  for (const [k, v] of Object.entries({ viewBox: `${x} ${y} ${w} ${w}`, width: size, height: size, 'aria-hidden': 'true' })) svg.setAttribute(k, v)
  const add = (d, a) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); for (const [k, v] of Object.entries(a)) p.setAttribute(k, v); svg.append(p) }
  const line = { fill: 'none', stroke: 'currentColor', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
  for (const p of symbol?.paths || []) if (!p.cut) add(p.d, { ...(p.fill ? { fill: 'currentColor', 'fill-rule': p.rule } : { fill: 'none' }), ...(p.stroke && { ...line, ...(p.fill && { fill: 'currentColor' }), 'stroke-width': p.width }), ...(p.m && { transform: `matrix(${p.m.join(' ')})` }) })
  if (symbol?.fill) add(symbol.fill, { fill: 'currentColor', 'fill-rule': 'evenodd' })
  if (symbol?.stroke) add(symbol.stroke, { ...line, 'stroke-width': symbol.strokeWidth || (1.65 * w) / 24 })
  return svg
}
const UI = {
  pause: { stroke: 'M8 5 V19 M16 5 V19', strokeWidth: 3.4 }, back: { stroke: 'M14.5 5 L7.5 12 L14.5 19', strokeWidth: 2.2 }, forward: { stroke: 'M9.5 5 L16.5 12 L9.5 19', strokeWidth: 2.2 },
  close: { stroke: 'M6 6 L18 18 M18 6 L6 18', strokeWidth: 2.2 }, undo: { stroke: 'M8.5 4.5 L4 9 L8.5 13.5 M4.5 9 H14 A5.5 5.5 0 0 1 14 20 H9', strokeWidth: 2 }, redo: { stroke: 'M15.5 4.5 L20 9 L15.5 13.5 M19.5 9 H10 A5.5 5.5 0 0 0 10 20 H15', strokeWidth: 2 },
  repeat: { stroke: 'M17 2.5 L20.5 6 L17 9.5 M4 11 V9 Q4 6 7 6 H20 M7 21.5 L3.5 18 L7 14.5 M20 13 V15 Q20 18 17 18 H4', strokeWidth: 2 }, copy: { stroke: 'M9 9 H18.5 Q20 9 20 10.5 V18.5 Q20 20 18.5 20 H10.5 Q9 20 9 18.5 Z M15 5.5 Q15 4 13.5 4 H5.5 Q4 4 4 5.5 V13.5 Q4 15 5.5 15', strokeWidth: 2 },
  bin: { stroke: 'M4.5 6.5 H19.5 M9 6 V4 H15 V6 M6.5 7 L7.5 20 H16.5 L17.5 7', strokeWidth: 2 }, start: { stroke: 'M6 5 V19 M18 5.5 L9.5 12 L18 18.5 Z', strokeWidth: 2 }, sound: { stroke: 'M4 9.5 V14.5 H7.5 L12 18.5 V5.5 L7.5 9.5 Z M15.5 9 Q17.5 12 15.5 15 M18 6.5 Q21.8 12 18 17.5', strokeWidth: 1.9 }, mute: { stroke: 'M4 9.5 V14.5 H7.5 L12 18.5 V5.5 L7.5 9.5 Z M16 9.5 L21 14.5 M21 9.5 L16 14.5', strokeWidth: 1.9 },
}
export const icon = (name, size) => glyph(UI[name] || ICONS[name], size)
/** A button that is only an icon, with its name for the tooltip and for screen readers. */
export const iconButton = (name, label, onclick, props) => h('button.icon', { type: 'button', title: label, 'aria-label': label, onclick, ...props }, icon(name, 20))

let region
/** A short note at the bottom of the page. */
export function toast(message, { action, run, seconds = 5 } = {}) {
  region ||= document.body.appendChild(h('div.toasts', { role: 'status' }))
  const note = h('div.toast', h('span', message), action && h('button.text', { type: 'button', onclick: () => { note.remove(); run() } }, action))
  region.append(note)
  const timer = setTimeout(() => note.remove(), seconds * 1000)
  return () => { clearTimeout(timer); note.remove() }
}

/** A window over the page. It closes with Escape, the cross or a click outside, unless guard() says no. */
export function dialog(title, body, { wide, guard, onclose } = {}) {
  const close = () => { if (!guard || guard()) el.close() }
  const el = h(wide ? 'dialog.wide' : 'dialog', { 'aria-label': title, onclose: () => { el.remove(); onclose?.() }, oncancel: e => { e.preventDefault(); close() }, onpointerdown: e => { if (e.target === el) close() } },
    h('div.sheet', h('header', h('h2', title), iconButton('close', 'Close', close)), body))
  document.body.append(el)
  el.showModal()
  return el
}
export const debounce = (fn, ms) => { let timer; const run = (...a) => { clearTimeout(timer); timer = setTimeout(() => { timer = null; fn(...a) }, ms) }; run.cancel = () => { clearTimeout(timer); timer = null }; run.now = (...a) => { const waiting = timer; run.cancel(); if (waiting) return fn(...a) }; return run }
export const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
export const download = (blob, name) => { const url = URL.createObjectURL(blob), a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000) }
export const fileName = title => title.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase().slice(0, 60) || 'film'

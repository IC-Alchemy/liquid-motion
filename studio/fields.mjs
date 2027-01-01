// The form for a shot, built from the fields the shot says it has.
import { h, icon, iconButton, glyph, dialog, toast } from './dom.mjs'
import { addPicture, assetUrl } from './api.mjs'
import { readSvg } from './svg.mjs'
import { ICONS, PALETTES } from '../src/kit/index.mjs'

let serial = 0
const spaced = name => name.replace(/([a-z])([A-Z])/g, '$1 $2')
/** A label tied to its control, with an optional hint. */
function row(label, control, hint, extra) {
  const id = `f${++serial}`, target = control.matches?.('input,textarea,select') ? control : null
  if (target) { target.id = id; if (hint) target.setAttribute('aria-describedby', `${id}h`) }
  return h('div.field', h(target ? 'label' : 'span.label', target ? { for: id } : null, label), control, extra, hint && h('small', { id: `${id}h` }, hint))
}
const grow = area => { area.style.height = 'auto'; area.style.height = `${area.scrollHeight + 2}px` }

/** A group of choices of which one is on. */
export function choices(label, options, value, onpick, className = 'segments') {
  const name = `c${++serial}`
  return h(`div.${className}`, { role: 'radiogroup', 'aria-label': label }, options.map(([v, text, extra]) => h('label', { title: extra || false }, h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onpick(v) }), h('span', text))))
}

export function colorPicker(label, value, ctx, set, { auto = true } = {}) {
  const wrap = h('div.swatches', { role: 'group', 'aria-label': label })
  const fill = () => {
    const own = value && !ctx.accents().some(a => a.toUpperCase() === value.toUpperCase())
    const pick = v => { value = v; set(v); fill() }
    const active = document.activeElement?.dataset?.color
    wrap.replaceChildren(...[
      auto && h('button.auto', { type: 'button', 'aria-pressed': String(!value), 'data-color': 'auto', onclick: () => pick('') }, 'Auto'),
      ...ctx.accents().map((a, i) => h('button.swatch', { type: 'button', style: { '--c': a }, title: `Colour ${i + 1} of the film`, 'aria-label': `Colour ${i + 1} of the film`, 'aria-pressed': String(value?.toUpperCase() === a.toUpperCase()), 'data-color': a, onclick: () => pick(a) })),
      h('label.swatch.own', { style: { '--c': own ? value : 'transparent' }, title: 'Another colour', ...(own && { 'data-on': '' }) }, !own && icon('Plus', 14), h('input', { type: 'color', 'aria-label': 'Another colour', value: value || '#4FB3FF', oninput: e => { value = e.target.value.toUpperCase(); set(value); e.target.parentElement.style.setProperty('--c', value) }, onchange: fill })),
    ].filter(Boolean))
    if (active && wrap.isConnected) wrap.querySelector(`[data-color="${active}"]`)?.focus()
  }
  fill()
  return wrap
}

function iconPicker(current, ctx, set) {
  const own = ctx.film().icons, all = { ...own, ...ICONS }, grid = h('div.icons')
  const show = filter => grid.replaceChildren(...Object.entries(all).filter(([name]) => spaced(name).toLowerCase().includes(filter)).map(([name, symbol]) => h('button', { type: 'button', title: spaced(name), 'aria-label': spaced(name), 'aria-pressed': String(name === current), onclick: () => { set(name); box.close() } }, glyph(symbol, 30))))
  const search = h('input', { type: 'search', placeholder: 'Find an icon', 'aria-label': 'Find an icon', oninput: e => show(e.target.value.trim().toLowerCase()) })
  const file = h('input', { type: 'file', accept: '.svg,image/svg+xml', hidden: true, onchange: async e => {
    try { const f = e.target.files[0]; if (!f) return; const name = ctx.addIcon(f.name.replace(/\.svg$/i, ''), await readSvg(await f.text())); set(name); box.close() } catch (e) { toast(e.message, { seconds: 8 }) }
  } })
  show('')
  const box = dialog('Choose an icon', h('div.pick', h('div.bar', search, h('button.quiet', { type: 'button', onclick: () => file.click() }, 'Add your own SVG'), file), grid), { wide: true })
  search.focus()
}

const makers = {
  text: (f, v, ctx, set) => row(f.label, h('input', { type: 'text', value: v, maxlength: String(f.max), oninput: e => set(e.target.value) }), f.hint),
  lines(f, v, ctx, set) { const area = h('textarea', { maxlength: String(f.max), rows: '1', oninput: e => { grow(area); set(area.value) } }); area.value = v; ctx.later(() => grow(area)); return row(f.label, area, f.hint) },
  number: (f, v, ctx, set) => row(f.label, h('input', { type: 'number', value: String(v), min: String(f.min), max: String(f.max), step: f.step ? String(f.step) : 'any', oninput: e => { if (e.target.value !== '' && Number.isFinite(e.target.valueAsNumber)) set(e.target.valueAsNumber) }, onblur: e => { const v = e.target.valueAsNumber; if (!Number.isFinite(v)) e.target.value = f.default ?? 0; else if (v > f.max || v < f.min) e.target.value = Math.min(f.max, Math.max(f.min, v)) } }), f.hint),
  toggle: (f, v, ctx, set) => h('label.toggle', h('input', { type: 'checkbox', checked: v, onchange: e => set(e.target.checked) }), h('span', f.label)),
  choice: (f, v, ctx, set) => row(f.label, choices(f.label, f.options, v, set), f.hint),
  color: (f, v, ctx, set) => row(f.label, colorPicker(f.label, v, ctx, set), f.hint),
  icon(f, v, ctx, set) {
    const symbol = name => ctx.film().icons[name] || ICONS[name], button = h('button.iconfield', { type: 'button', onclick: () => iconPicker(v, ctx, name => { v = name; set(name); fill() }) }), fill = () => { button.replaceChildren(glyph(symbol(v), 24), h('span', spaced(v))); button.setAttribute('aria-label', `${f.label}: ${spaced(v)}. Change it`) }
    fill()
    return row(f.label, button, f.hint)
  },
  image(f, v, ctx, set) {
    const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/*', hidden: true, onchange: e => take(e.target.files[0]) }), box = h('div.picture')
    async function take(given) {
      if (!given) return
      box.dataset.busy = ''
      fill('Adding the picture')
      try { v = await addPicture(given); set(v) } catch (e) { toast(e.message, { seconds: 8 }) }
      delete box.dataset.busy
      file.value = ''
      fill()
    }
    const fill = busy => box.replaceChildren(...(busy ? [h('p', { role: 'status' }, busy)] : v ? [h('img', { src: assetUrl(v), alt: '' }), h('div.bar', h('button.quiet', { type: 'button', onclick: () => file.click() }, 'Replace'), h('button.quiet', { type: 'button', onclick: () => { v = ''; set(''); fill() } }, 'Remove'))] : [h('button.drop', { type: 'button', onclick: () => file.click() }, 'Choose a picture, or drop one here')]), file)
    for (const on of ['dragenter', 'dragover']) box.addEventListener(on, e => { e.preventDefault(); box.dataset.over = '' })
    box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) delete box.dataset.over })
    box.addEventListener('drop', e => { e.preventDefault(); delete box.dataset.over; take(e.dataTransfer.files[0]) })
    fill()
    return row(f.label, box, f.hint)
  },
  list(f, v, ctx, set) {
    const wrap = h('fieldset.list', h('legend', f.label)), body = h('ol'), rows = structuredClone(v), push = () => set(structuredClone(rows))
    const fill = focus => {
      body.replaceChildren(...rows.map((item, i) => {
        const move = to => { rows.splice(to, 0, rows.splice(i, 1)[0]); push(); fill(to) }
        return h('li', h('div.fields', f.of.map(sub => makers[sub.kind](sub, item[sub.key], ctx, value => { item[sub.key] = value; push() }))),
          h('div.tools', iconButton('back', 'Move earlier', () => move(i - 1), { disabled: !i, class: 'icon up' }), iconButton('forward', 'Move later', () => move(i + 1), { disabled: i === rows.length - 1, class: 'icon up' }), iconButton('close', 'Remove', () => { rows.splice(i, 1); push(); fill(Math.min(i, rows.length - 1)) }, { disabled: rows.length <= f.least })))
      }))
      add.disabled = rows.length >= f.most
      add.title = add.disabled ? `${f.most} is the most this shot can hold` : ''
      if (focus !== undefined) body.children[focus]?.querySelector('input,textarea,button')?.focus()
      ctx.now()
    }
    const add = h('button.quiet', { type: 'button', onclick: () => { rows.push(Object.fromEntries(f.of.map(sub => [sub.key, sub.default ?? '']))); push(); fill(rows.length - 1) } }, icon('Plus', 16), 'Add one')
    wrap.append(body, add)
    ctx.later(() => fill())
    return wrap
  },
}

/**
 * ctx: { film(), accents(), addIcon(name, symbol) }. set(key, value) is called on every change.
 */
export function formFor(fields, values, ctx, set) {
  const waiting = [], inner = { ...ctx, later: fn => waiting.push(fn), now: () => { for (const fn of waiting.splice(0)) fn() } }
  const form = h('div.fields', fields.map(f => makers[f.kind](f, values[f.key], inner, v => set(f.key, v))))
  requestAnimationFrame(inner.now)
  return form
}
export const paletteButtons = (film, pick) => h('div.palettes', { role: 'group', 'aria-label': 'Palettes' }, PALETTES.map(p => h('button', { type: 'button', title: p.name, 'aria-label': p.name, 'aria-pressed': String(p.background.toUpperCase() === film.colors.background.toUpperCase() && p.accents.every((a, i) => a.toUpperCase() === film.colors.accents[i].toUpperCase())), style: { '--ground': p.background }, onclick: () => pick(p) }, h('span.dots', p.accents.map(a => h('i', { style: { '--c': a } }))), h('span', { style: { color: 'inherit' } }, p.name))))

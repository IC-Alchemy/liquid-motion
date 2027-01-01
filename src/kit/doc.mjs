// The film document: plain data that the editor, the server, the AI and the renderer all share.
import { FORMATS } from './formats.mjs'
import { SHOTS } from './shots/index.mjs'
import { ICONS } from './icons.mjs'
import { FONTS } from './fonts.mjs'
import { PALETTES } from './palettes.mjs'

export const FPS = 60
export const MOODS = ['bright', 'drive', 'deep', 'dream']
const LIMITS = { shots: 40, text: 400, icons: 24, icon: 30_000, logo: 300_000, seconds: 180 }

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v, max) => [...String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')].slice(0, max).join('')
const number = (v, { min = -1e9, max = 1e9, fallback = 0, step = 0 }) => {
  const n = typeof v === 'string' && !v.trim() ? NaN : Number(v)
  if (!Number.isFinite(n) || v === null) return fallback
  const k = Math.min(max, Math.max(min, n))
  return step ? Math.round(k / step) * step : k
}
export const isColor = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
/** Names a stored picture: a hash and an ending, never a path. */
export const isAsset = v => typeof v === 'string' && /^[0-9a-f]{32}\.(png|jpg|webp)$/.test(v)

/** One value, made to fit its field. ctx knows which icons this film has. */
function clean(field, v, ctx) {
  switch (field.kind) {
    case 'text': case 'lines': { const s = text(v ?? field.default ?? '', field.max || 120); return field.kind === 'text' ? s.replace(/\n/g, ' ') : s }
    case 'number': return number(v, { ...field, fallback: field.default ?? 0 })
    case 'color': return isColor(v) ? v.toUpperCase() : field.default ?? ''
    case 'icon': return ctx.icons.has(v) ? v : field.default ?? 'Drop'
    case 'image': return isAsset(v) ? v : ''
    case 'toggle': return v === undefined ? !!field.default : !!v
    case 'choice': return field.options.some(o => o[0] === v) ? v : field.default ?? field.options[0][0]
    case 'list': {
      const rows = (Array.isArray(v) ? v : field.default).filter(isObject).slice(0, field.most)
      while (rows.length < field.least) rows.push(field.default[rows.length % field.default.length])
      return rows.map(row => cleanAll(field.of, row, ctx))
    }
  }
  throw new Error(`Unknown kind of field: ${field.kind}`)
}
const cleanAll = (fields, props, ctx) => Object.fromEntries(fields.map(f => [f.key, clean(f, props[f.key], ctx)]))

/**
 * A drawing for an icon or the logo, or null when it cannot be used. Path data is data, so it is only checked for shape
 * and size: `most` characters in all, which keeps a whole film well under what the server takes. It is all or nothing,
 * because a logo with a part missing is worse than none.
 */
function cleanSymbol(v, most) {
  if (!isObject(v)) return null
  let size = 0
  const fine = s => { if (typeof s !== 'string' || !/^[\sMmLlHhVvCcSsQqTtAaZz0-9eE.,+-]+$/.test(s)) return false; size += s.length; return size <= most }
  const box = Array.isArray(v.box) && v.box.length === 3 && v.box.every(Number.isFinite) && v.box[2] > 0 ? v.box : [0, 0, 24]
  const out = { box }
  if (Number.isFinite(v.soften)) out.soften = number(v.soften, { min: 0, max: 12 })
  if (Array.isArray(v.paths)) {
    if (!v.paths.length || v.paths.length > 400 || !v.paths.every(p => isObject(p) && fine(p.d))) return null
    out.paths = v.paths.map(p => ({
      d: p.d, fill: !!p.fill, stroke: !!p.stroke, width: number(p.width, { min: 0, max: 1e5, fallback: 1 }), rule: p.rule === 'evenodd' ? 'evenodd' : 'nonzero', cut: !!p.cut,
      ...(Array.isArray(p.m) && p.m.length === 6 && p.m.every(Number.isFinite) ? { m: p.m } : {}),
    }))
    return out
  }
  if (fine(v.fill)) out.fill = v.fill
  if (fine(v.stroke)) { out.stroke = v.stroke; if (v.strokeWidth) out.strokeWidth = number(v.strokeWidth, { min: 0, max: 1e5, fallback: 1 }) }
  return out.fill || out.stroke ? out : null
}

let count = 0
const newId = taken => { let id; do id = 's' + (++count).toString(36) + Math.floor(Math.random() * 46656).toString(36); while (taken.has(id)); return id }

/** Beats a shot needs to say everything in it. */
export const suggestBeats = (type, props) => { const { beats, suggest } = SHOTS[type]; return Math.min(beats.max, Math.max(beats.min, suggest?.(props) ?? beats.default)) }

/** A new shot with everything filled in. */
export function makeShot(type, props = {}, beats) {
  const shot = SHOTS[type], filled = cleanAll(shot.fields, props, { icons: new Set(Object.keys(ICONS)) })
  return { id: newId(new Set()), type, beats: beats ?? suggestBeats(type, filled), props: filled }
}

/** Turn anything into a film that can be drawn. What is missing gets a default, and what is unknown is dropped. */
export function normalize(input) {
  const v = isObject(input) ? input : {}, palette = PALETTES[0], colors = isObject(v.colors) ? v.colors : {}
  const accents = (Array.isArray(colors.accents) ? colors.accents : []).filter(isColor).slice(0, 5).map(c => c.toUpperCase())
  while (accents.length < 5) accents.push(palette.accents[accents.length])
  const icons = {}
  for (const [name, symbol] of Object.entries(isObject(v.icons) ? v.icons : {}).slice(0, LIMITS.icons)) { const s = cleanSymbol(symbol, LIMITS.icon), key = text(name, 30).trim(); if (s && key && !ICONS[key] && key !== 'Logo') icons[key] = s }
  const ctx = { icons: new Set([...Object.keys(ICONS), ...Object.keys(icons)]) }
  const taken = new Set(), shots = []
  for (const shot of Array.isArray(v.shots) ? v.shots : []) {
    if (shots.length >= LIMITS.shots) break
    if (!isObject(shot) || !Object.hasOwn(SHOTS, shot.type)) continue
    const kind = SHOTS[shot.type], props = cleanAll(kind.fields, isObject(shot.props) ? shot.props : {}, ctx)
    const id = typeof shot.id === 'string' && /^[\w-]{1,24}$/.test(shot.id) && !taken.has(shot.id) ? shot.id : newId(taken)
    taken.add(id)
    shots.push({ id, type: shot.type, beats: number(shot.beats, { min: kind.beats.min, max: kind.beats.max, step: 1, fallback: suggestBeats(shot.type, props) }), props })
  }
  const formats = (Array.isArray(v.formats) ? v.formats : []).filter((f, i, a) => Object.hasOwn(FORMATS, f) && a.indexOf(f) === i)
  return {
    v: 1,
    title: text(v.title, 120).replace(/\n/g, ' ').trim() || 'Untitled film',
    bpm: number(v.bpm, { min: 80, max: 160, step: 1, fallback: 120 }),
    mood: MOODS.includes(v.mood) ? v.mood : 'bright',
    formats: formats.length ? formats : ['wide', 'vertical'],
    font: Object.hasOwn(FONTS, v.font) ? v.font : 'Rubik',
    colors: { background: isColor(colors.background) ? colors.background.toUpperCase() : palette.background, accents },
    logo: cleanSymbol(v.logo, LIMITS.logo),
    icons,
    shots: shots.length ? shots : [makeShot('logo')],
  }
}

/**
 * When everything happens. Shots start on whole frames, so no frame ever looks across a cut.
 * Cues are what the sound plays, with `at` in seconds from the start of the film.
 */
export function timeline(film) {
  const beat = 60 / film.bpm, shots = []
  let beats = 0
  for (const [i, shot] of film.shots.entries()) {
    const kind = SHOTS[shot.type], next = film.shots[i + 1], start = Math.round(beats * beat * FPS) / FPS
    beats += shot.beats
    const end = Math.round(beats * beat * FPS) / FPS, hitNext = !!next && !!SHOTS[next.type].hit
    // the last beat or so of a shot is where it gathers; before a hit it gathers sooner and holds its breath
    const hush = hitNext ? Math.min(beat * 0.5, 0.3) : 0, gather = next ? Math.min(hitNext ? beat * 1.5 : beat, hitNext ? 0.9 : 0.6, (end - start) * 0.3) : 0
    shots.push({ ...shot, index: i, start, dur: end - start, beat, first: i === 0, last: !next, hitNext, hush, gatherAt: next ? end - start - hush - gather : Infinity, gather, kind })
  }
  const duration = shots.at(-1).start + shots.at(-1).dur, cues = []
  for (const s of shots) {
    for (const cue of s.kind.cues(s.props, s)) if (cue.at * beat < s.dur + 1e-6) cues.push({ ...cue, at: s.start + cue.at * beat, shot: s.index, beatAt: cue.at })
    if (s.hitNext) cues.push({ at: s.start + s.gatherAt, do: 'rise', length: s.gather, shot: s.index }, { at: s.start + s.dur - s.hush, do: 'silence', length: s.hush, shot: s.index })
    else if (!s.last) cues.push({ at: s.start + s.gatherAt, do: 'gather', length: s.gather, shot: s.index })
  }
  return { fps: FPS, duration, beat, bpm: film.bpm, mood: film.mood, shots, cues: cues.sort((a, b) => a.at - b.at) }
}
/** The moment that shows best what a shot is, in seconds from the start of the film. s comes from timeline(). */
export const bestMoment = s => s.start + Math.max(0, Math.min(s.kind.best ? s.kind.best(s.props, s) * s.beat : s.dur * 0.62, s.gatherAt - 0.15))
export const filmSeconds = film => (film.shots.reduce((n, s) => n + s.beats, 0) * 60) / film.bpm
export const MAX_SECONDS = LIMITS.seconds

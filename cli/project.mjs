// What the command line knows about a film: its score, its formats and a fingerprint of everything that shapes its frames.
import fs from 'node:fs'
import module from 'node:module'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { FORMATS } from '../src/kit/formats.mjs'

export const FRAMEWORK = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

// A score may import liquid-motion wherever its folder is. In the page an import map does the same.
const { exports } = JSON.parse(fs.readFileSync(path.join(FRAMEWORK, 'package.json'), 'utf8'))
module.registerHooks?.({ resolve: (name, context, next) => (/^liquid-motion(\/|$)/.test(name) && exports['.' + name.slice(13)] ? { url: pathToFileURL(path.join(FRAMEWORK, exports['.' + name.slice(13)])).href, shortCircuit: true } : next(name, context)) })
export { FORMATS }

export class UserError extends Error {}

export async function loadProject(dir) {
  const root = path.resolve(dir)
  for (const f of ['score.mjs', 'film.mjs']) if (!fs.existsSync(path.join(root, f))) throw new UserError(`${root} has no ${f}. Run this inside a film's folder, or make one with: liquid new my-film`)
  const score = await import(pathToFileURL(path.join(root, 'score.mjs')))
  if (!(score.FPS > 0) || !(score.DURATION > 0)) throw new UserError('score.mjs has to export FPS and DURATION.')
  const names = score.FORMATS || ['wide', 'vertical']
  for (const n of names) if (!FORMATS[n]) throw new UserError(`score.mjs lists the format "${n}". Use ${Object.keys(FORMATS).join(', ')}.`)
  return { root, name: path.basename(root), score, fps: score.FPS, duration: score.DURATION, frames: Math.round(score.DURATION * score.FPS), formats: Object.fromEntries(names.map(n => [n, FORMATS[n]])), out: path.join(root, 'out') }
}

/** score.json, for the sound: every export that is data, plus what an exported toJSON() returns. */
export function scoreData(score) {
  const data = Object.fromEntries(Object.entries(score).filter(([k, v]) => k !== 'default' && typeof v !== 'function'))
  return { ...data, ...score.toJSON?.() }
}
export function writeScore(project) {
  const file = path.join(project.root, 'score.json'), text = JSON.stringify(scoreData(project.score), null, 1)
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text)
  return file
}

export function sizeOf(format, res = 1080) {
  const [w, h] = FORMATS[format], even = v => Math.round((v * res) / 1080 / 2) * 2
  return [even(w), even(h)]
}

const SKIP = new Set(['out', 'node_modules', '.git', '__pycache__', 'score.json'])
function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (SKIP.has(e.name)) continue
    const full = path.join(dir, e.name)
    if (e.isDirectory()) yield* walk(full)
    else yield full
  }
}
/** Changes when anything that can change a frame does, so finished parts are reused only when they still fit. */
export function fingerprint(project, settings) {
  const h = createHash('sha256').update(JSON.stringify(settings))
  const feed = (root, files) => { for (const f of files) h.update(path.relative(root, f).replaceAll('\\', '/')).update(fs.readFileSync(f)) }
  feed(project.root, [...walk(project.root)].filter(f => !/\.(py|md|sh|wav|mp3)$/i.test(f)))
  for (const d of ['src', 'fonts']) feed(FRAMEWORK, walk(path.join(FRAMEWORK, d)))
  return h.digest('hex').slice(0, 12)
}

/** Cut a film into parts that render, fail and resume on their own. */
export function planParts(frames, size) {
  const parts = []
  for (let from = 0; from < frames; from += size) parts.push({ from, to: Math.min(from + size, frames) })
  return parts
}

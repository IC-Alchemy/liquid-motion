import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { FRAMEWORK, FORMATS, UserError, loadProject, writeScore, sizeOf, fingerprint, planParts } from './project.mjs'
import { renderJobs } from './render.mjs'
import { finalPasses, probe, run, sheet } from './ffmpeg.mjs'
import { serve } from './server.mjs'

const PART_SECONDS = 4
const number = (v, name, min = 0) => { const n = Number(v); if (!Number.isFinite(n) || n < min) throw new UserError(`--${name} has to be a number of at least ${min}.`); return n }
const chosen = (project, flags) => {
  const names = flags.format ? flags.format.split(',') : Object.keys(project.formats)
  for (const n of names) if (!FORMATS[n]) throw new UserError(`There is no format "${n}". Use ${Object.keys(FORMATS).join(', ')}.`)
  return names
}
const show = file => path.relative(process.cwd(), file) || file

export async function create(dir, flags) {
  if (!dir) throw new UserError('Name the new film: liquid new my-film')
  const to = path.resolve(dir), template = path.join(FRAMEWORK, flags.example ? 'examples/swarmory' : 'templates/starter')
  if (fs.existsSync(to) && fs.readdirSync(to).length) throw new UserError(`${to} already exists and is not empty.`)
  fs.cpSync(template, to, { recursive: true, filter: f => !/[\\/](out|__pycache__|score\.json)$/.test(f) })
  fs.writeFileSync(path.join(to, '.gitignore'), 'out/\nscore.json\n__pycache__/\n')
  console.log(`Made ${to}\n\nNext:\n  cd "${to}"\n  liquid dev`)
}

const info = (project, flags, reloads) => async () => ({ formats: project.formats, res: number(flags.res ?? 540, 'res', 90), title: project.name, reloads })

/** The preview for a web host: open to the network, at the port the host asks for, and without watching files. */
export async function host(project, flags) {
  writeScore(project)
  const port = number(flags.port ?? (process.env.PORT || 3000), 'port')
  const { server } = await serve(project.root, { '/info': info(project, flags, false) }, port, '0.0.0.0')
  console.log(`Serving ${project.name} to the network on port ${server.address().port}`)
  await new Promise(() => {})
}

export async function dev(project, flags) {
  writeScore(project)
  const listeners = new Set()
  const { url } = await serve(project.root, {
    '/info': info(project, flags, true),
    '/changes': async (request, _, response) => { response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); response.write(':\n\n'); listeners.add(response); request.on('close', () => listeners.delete(response)) },
  }, number(flags.port ?? 0, 'port'))
  let timer
  const changed = (_, file) => { if (!file || /^(out|\.git|__pycache__)([\\/]|$)|score\.json$/.test(file)) return; clearTimeout(timer); timer = setTimeout(() => { for (const l of listeners) l.write('data: changed\n\n') }, 150) }
  for (const d of [project.root, path.join(FRAMEWORK, 'src')]) fs.watch(d, { recursive: true }, changed)
  console.log(`Preview: ${url}\nSpace plays, the arrow keys step one frame (one second with Shift). It reloads when a file changes.\nIt draws as fast as this GPU can, so it may skip frames that the finished video has. Ctrl+C stops it.`)
  await new Promise(() => {})
}

const parseTimes = (text, project) => text.split(',').map(s => { const t = Number(s); if (!s.trim() || !Number.isFinite(t) || t < 0 || t >= project.duration) throw new UserError(`"${s}" is not a time in this film. It runs from 0 to ${project.duration} s.`); return t })

async function drawStills(project, format, times, flags, dir) {
  const [W, H] = sizeOf(format, number(flags.res ?? 1080, 'res', 90)), samples = number(flags.samples ?? 6, 'samples', 1)
  fs.mkdirSync(dir, { recursive: true })
  const jobs = times.map((t, i) => ({ still: t, frame: Math.min(Math.round(t * project.fps), project.frames - 1), samples, file: path.join(dir, `${format}-${String(i).padStart(3, '0')}-${t}s.png`) }))
  await renderJobs(project, jobs, { W, H })
  return jobs.map(j => j.file)
}

export async function stills(project, times, flags) {
  if (!times) throw new UserError('Give one or more times: liquid stills 1,2.5')
  for (const format of chosen(project, flags)) for (const f of await drawStills(project, format, parseTimes(times, project), flags, path.join(project.out, 'stills'))) console.log(show(f))
}

export async function contactSheet(project, times, flags) {
  const count = number(flags.count ?? 24, 'count', 1), list = times ? parseTimes(times, project) : Array.from({ length: count }, (_, i) => +((project.duration * (i + 0.5)) / count).toFixed(2))
  for (const format of chosen(project, flags)) {
    const dir = path.join(project.out, `sheet-${format}-${process.pid}`), [w, h] = FORMATS[format], cellWidth = w > h ? 480 : 270, cellHeight = Math.round((cellWidth * h) / w / 2) * 2
    try {
      const files = await drawStills(project, format, list, { res: 540, samples: 4, ...flags }, dir), output = path.join(project.out, `sheet-${format}.png`)
      await sheet(files, output, { columns: number(flags.columns ?? (w > h ? 6 : 8), 'columns', 1), cellWidth, cellHeight })
      console.log(show(output))
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  }
}

export async function audio(project) {
  const script = path.join(project.root, 'music.py')
  if (!fs.existsSync(script)) throw new UserError('This film has no music.py.')
  writeScore(project)
  fs.mkdirSync(project.out, { recursive: true })
  const python = process.env.LIQUID_PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
  await new Promise((done, fail) => {
    const child = spawn(python, [script], { cwd: project.root, stdio: 'inherit', env: { ...process.env, PYTHONPATH: [path.join(FRAMEWORK, 'audio'), process.env.PYTHONPATH].filter(Boolean).join(path.delimiter) } })
    child.on('error', () => fail(new UserError(`${python} was not found. Install Python, or set LIQUID_PYTHON.`)))
    child.on('close', code => (code ? fail(new UserError('music.py failed. Its message is above. If a module is missing: pip install -r audio/requirements.txt')) : done()))
  })
}

export async function render(project, flags) {
  const res = number(flags.res ?? 1080, 'res', 90), samples = number(flags.samples ?? 8, 'samples', 1), browsers = number(flags.browsers ?? 1, 'browsers', 1), megabytes = number(flags.mb ?? 0, 'mb'), crf = number(flags.crf ?? 17, 'crf')
  const sound = path.join(project.out, 'music.wav'), hasSound = fs.existsSync(sound), made = []
  for (const format of chosen(project, flags)) {
    const [W, H] = sizeOf(format, res), key = fingerprint(project, { format, res, samples }), dir = path.join(project.out, 'parts', `${format}-${key}`)
    fs.mkdirSync(dir, { recursive: true })
    const parts = planParts(project.frames, Math.round(PART_SECONDS * project.fps)).map((p, i) => ({ ...p, samples, file: path.join(dir, `${String(i).padStart(4, '0')}.mp4`) }))
    const todo = parts.filter(p => !fs.existsSync(p.file))
    console.log(`${format}: ${W}×${H}, ${project.frames} frames${todo.length < parts.length ? `, ${parts.length - todo.length} of ${parts.length} parts already done` : ''}`)
    if (todo.length) await renderJobs(project, todo, { W, H, browsers })
    const list = path.join(dir, 'parts.txt'), output = path.join(project.out, `${project.name}-${format}${res === 1080 ? '' : `-${res}`}.mp4`), partial = output.replace(/mp4$/, 'partial.mp4')
    fs.writeFileSync(list, parts.map(p => `file '${path.basename(p.file)}'\n`).join(''))
    console.log('Encoding')
    for (const pass of finalPasses({ list, sound: hasSound && sound, output: partial, seconds: project.duration, crf, megabytes, passlog: path.join(dir, 'pass') })) await run('ffmpeg', pass)
    const got = await probe(partial)
    if (got.frames !== project.frames) throw new Error(`${show(partial)} holds ${got.frames} frames instead of ${project.frames}.`)
    fs.renameSync(partial, output)
    made.push(output)
    console.log(`${show(output)}: ${got.width}×${got.height}, ${got.seconds.toFixed(2)} s, ${(got.bytes / 1e6).toFixed(1)} MB, ${got.hasSound ? 'with sound' : 'no sound (out/music.wav is missing; run liquid audio first)'}`)
  }
  return made
}

export async function clean(project) {
  const dir = path.join(project.out, 'parts')
  fs.rmSync(dir, { recursive: true, force: true })
  console.log(`Removed ${show(dir)}`)
}

export async function build(project, flags) {
  if (fs.existsSync(path.join(project.root, 'music.py'))) await audio(project)
  await render(project, flags)
}
export { loadProject }

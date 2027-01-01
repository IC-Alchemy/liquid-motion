// Renders a queue of jobs (stills or parts of the video) with one or more browsers.
import fs from 'node:fs'
import { serve, readBody } from './server.mjs'
import { openBrowser } from './browser.mjs'
import { partEncoder, probe } from './ffmpeg.mjs'

const TRIES = 3, FIRST_WAIT = 420_000, WAIT = 180_000 // the first shader compile can take minutes on a slow machine

/**
 * jobs: { still, frame, samples, file } or { from, to, samples, file }. Each file appears only once it is complete.
 * A browser that fails or stalls is replaced, and its unfinished job goes back in the queue.
 */
export async function renderJobs(project, jobs, { W, H, browsers = 1, log = console.log }) {
  const queue = jobs.map((job, id) => ({ ...job, id, tries: 0 })), byId = new Map(queue.map(j => [j.id, j]))
  const total = jobs.reduce((n, j) => n + (j.still !== undefined ? 1 : j.to - j.from), 0), started = Date.now()
  let drawn = 0, left = queue.length, greeted = false, settle
  const finished = new Promise((done, fail) => { settle = { done, fail } })

  const workers = new Map()
  function start(slot) {
    const key = `${slot}-${Date.now()}`, worker = { key, slot, job: null, encoder: null, last: Date.now(), ready: false, browser: null }
    workers.set(key, worker)
    worker.browser = openBrowser(`${url}/?render&w=${W}&h=${H}&key=${key}`, W, H)
    worker.browser.child.on('exit', () => lose(worker, 'the browser closed'))
  }
  function stop(worker) { workers.delete(worker.key); worker.browser.close() }
  function lose(worker, why) {
    if (!workers.has(worker.key)) return
    stop(worker)
    const { job } = worker
    worker.encoder?.abort()
    if (job) {
      drawn -= job.sent || 0
      if (++job.tries >= TRIES) return settle.fail(new Error(`${job.still !== undefined ? `The still at ${job.still} s` : `Frames ${job.from} to ${job.to}`} failed ${TRIES} times. Last reason: ${why}`))
      queue.unshift(job)
    } else if ((worker.slot.lost = (worker.slot.lost || 0) + 1) >= TRIES) return settle.fail(new Error(`The browser failed ${TRIES} times before drawing anything. Last reason: ${why}`))
    log(`${why}; starting again`)
    setTimeout(() => left && start(worker.slot), 800)
  }

  // requests name their browser in the referring page's address
  const from = request => { const key = new URL(request.headers.referer || 'http://x').searchParams.get('key'), w = workers.get(key); if (!w) throw new Error('This page is no longer needed.'); w.last = Date.now(); return w }
  async function complete(worker) { worker.job = worker.encoder = null; if (!--left) settle.done() }
  const handlers = {
    '/ready': async r => { const w = from(r), text = String(await readBody(r)); w.ready = true; if (!greeted) log(text); greeted = true },
    '/failed': async r => { const w = from(r), text = String(await readBody(r)); for (const x of workers.values()) stop(x); settle.fail(new Error(w.job?.still !== undefined ? `At ${w.job.still} s: ${text}` : text)) },
    '/job': async r => {
      const w = from(r), job = queue.shift()
      if (!job) return null
      w.job = job
      job.sent = 0
      if (job.still === undefined) w.encoder = partEncoder(job.file + '.partial', W, H, project.fps)
      return job.still !== undefined ? { id: job.id, still: job.still, frame: job.frame, samples: job.samples } : { id: job.id, from: job.from, to: job.to, samples: job.samples }
    },
    '/still': async (r, u) => { const w = from(r), job = byId.get(+u.searchParams.get('id')); fs.writeFileSync(job.file, await readBody(r)); drawn++; await complete(w) },
    '/frame': async r => {
      const w = from(r), body = await readBody(r)
      if (body.length !== W * H * 4) throw new Error('A frame arrived incomplete.')
      await w.encoder.write(body)
      w.last = Date.now()
      w.job.sent++
      if (++drawn % project.fps === 0) { const each = (Date.now() - started) / drawn; const left = ((total - drawn) * each) / 1000; log(`${drawn} of ${total} frames, ${Math.round(each)} ms each${left < 1 ? '' : `, about ${left < 90 ? `${Math.ceil(left)} s` : `${Math.ceil(left / 60)} min`} left`}`) }
    },
    '/done': async r => {
      const w = from(r), { job } = w, partial = job.file + '.partial'
      await w.encoder.finish()
      const { frames } = await probe(partial)
      if (frames !== job.to - job.from) throw new Error(`The part holds ${frames} frames instead of ${job.to - job.from}.`)
      fs.renameSync(partial, job.file)
      await complete(w)
    },
  }
  const { server, url } = await serve(project.root, handlers)
  const watch = setInterval(() => { for (const w of workers.values()) if (Date.now() - w.last > (w.ready ? WAIT : FIRST_WAIT)) lose(w, `no progress for ${(w.ready ? WAIT : FIRST_WAIT) / 1000} s`) }, 2000)
  try {
    for (let i = 0; i < Math.min(browsers, jobs.length); i++) start({ i })
    await finished
  } finally {
    clearInterval(watch)
    left = 0
    for (const w of [...workers.values()]) { w.encoder?.abort(); stop(w) }
    server.closeAllConnections()
    server.close()
  }
}

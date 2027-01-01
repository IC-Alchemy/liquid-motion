// Renders a real, tiny film. Skipped where there is no browser or ffmpeg.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { FRAMEWORK, loadProject } from '../cli/project.mjs'
import { findBrowser } from '../cli/browser.mjs'
import { renderJobs } from '../cli/render.mjs'
import { probe } from '../cli/ffmpeg.mjs'

let missing = spawnSync('ffmpeg', ['-version']).error ? 'ffmpeg is not installed' : false
try { findBrowser() } catch (e) { missing ||= e.message }

test('renders, resumes and reports a broken film', { skip: missing, timeout: 300_000 }, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liquid-test-')), log = () => {}
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))
  fs.cpSync(path.join(FRAMEWORK, 'templates/starter'), dir, { recursive: true })
  const project = await loadProject(dir), size = { W: 160, H: 90, log }

  const part = { from: 360, to: 372, samples: 1, file: path.join(dir, 'a.mp4') }, still = { still: 7.5, frame: 450, samples: 1, file: path.join(dir, 's.png') }
  await renderJobs(project, [part, still], size)
  assert.equal((await probe(part.file)).frames, 12)
  assert.ok(fs.statSync(still.file).size > 2000)
  assert.ok(!fs.existsSync(part.file + '.partial'))

  const again = { ...still, file: path.join(dir, 's2.png') }
  await renderJobs(project, [again], size)
  assert.ok(fs.readFileSync(still.file).equals(fs.readFileSync(again.file)), 'the same frame comes out the same twice')

  fs.writeFileSync(path.join(dir, 'film.mjs'), fs.readFileSync(path.join(dir, 'film.mjs'), 'utf8').replace("s.drop(wide", "s.drip(wide"))
  await assert.rejects(renderJobs(project, [{ still: 3, frame: 180, samples: 1, file: path.join(dir, 'x.png') }], size), /At 3 s: .*drip/s)
})

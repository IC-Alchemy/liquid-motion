import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { FRAMEWORK, loadProject, scoreData, fingerprint, planParts, sizeOf, UserError } from '../cli/project.mjs'
import { locate } from '../cli/server.mjs'
import { bitrateFor, finalPasses } from '../cli/ffmpeg.mjs'

const copyStarter = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liquid-test-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); fs.cpSync(path.join(FRAMEWORK, 'templates/starter'), dir, { recursive: true }); return dir }

test('parts cover every frame once', () => {
  assert.deepEqual(planParts(500, 240), [{ from: 0, to: 240 }, { from: 240, to: 480 }, { from: 480, to: 500 }])
})

test('sizes are even at any resolution', () => {
  assert.deepEqual(sizeOf('wide'), [1920, 1080])
  for (const res of [90, 360, 541]) for (const v of sizeOf('feed', res)) assert.equal(v % 2, 0)
})

test('the score keeps data, drops functions and adds what toJSON returns', () => {
  assert.deepEqual(scoreData({ FPS: 60, ease: () => 1, TALK: [1], toJSON: () => ({ TALK: [2] }) }), { FPS: 60, TALK: [2] })
})

test('finished parts are reused until something that shapes the frames changes', async t => {
  const dir = copyStarter(t), project = await loadProject(dir), key = fingerprint(project, { res: 1080 })
  fs.appendFileSync(path.join(dir, 'music.py'), '\n# louder\n')
  fs.mkdirSync(path.join(dir, 'out'))
  fs.writeFileSync(path.join(dir, 'out', 'x.mjs'), '1')
  assert.equal(fingerprint(project, { res: 1080 }), key)
  assert.notEqual(fingerprint(project, { res: 540 }), key)
  fs.appendFileSync(path.join(dir, 'film.mjs'), '\n// changed\n')
  assert.notEqual(fingerprint(project, { res: 1080 }), key)
})

test('the page can read only the framework and the film', () => {
  const root = path.resolve('some-film')
  assert.equal(locate('/project/a/film.mjs', root), path.join(root, 'a', 'film.mjs'))
  for (const p of ['/project/../secret', '/project/..%2f..%2fsecret', '/project/%2e%2e/secret', '/framework/../../x', '/project/', '/etc/passwd', '/project/%', '/project/C:/Windows/win.ini']) {
    const file = locate(p, root)
    assert.ok(file === null || file.startsWith(root + path.sep), p)
  }
})

test('a size limit sets the bitrate, sound included, and runs two passes', () => {
  const k = bitrateFor(30, 47, 192)
  assert.ok(((k + 192) * 47) / 8000 < 30)
  const base = { list: 'l', output: 'o', seconds: 47, passlog: 'p' }
  assert.equal(finalPasses({ ...base, sound: 's', megabytes: 30 }).length, 2)
  assert.equal(finalPasses(base).length, 1)
  assert.ok(!finalPasses(base)[0].includes('1:a'))
  assert.throws(() => finalPasses({ ...base, megabytes: 1 }), UserError)
})

test('a folder without a film is explained', () => assert.rejects(loadProject(os.tmpdir()), /has no score.mjs/))

// The preview as a host such as Coolify runs it.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { FRAMEWORK } from '../cli/project.mjs'
import { locate, serve } from '../cli/server.mjs'

const tempDir = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liquid-test-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir }
const freePort = () => new Promise(done => { const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => done(port)) }) })

test('liquid serve listens on every interface at PORT, without live reload', { timeout: 20_000 }, async t => {
  const dir = tempDir(t), port = await freePort()
  fs.cpSync(path.join(FRAMEWORK, 'templates/starter'), dir, { recursive: true })
  const child = spawn(process.execPath, [path.join(FRAMEWORK, 'bin/liquid.mjs'), 'serve', '--project', dir], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] })
  t.after(() => child.kill('SIGKILL'))
  let said = ''
  await new Promise((done, fail) => { for (const s of [child.stdout, child.stderr]) s.on('data', d => { said += d; if (said.includes(`port ${port}`)) done() }); child.on('exit', () => fail(new Error(`It stopped: ${said}`))) })
  const outside = Object.values(os.networkInterfaces()).flat().find(a => a.family === 'IPv4' && !a.internal)?.address || '127.0.0.1'
  const info = await (await fetch(`http://${outside}:${port}/info`)).json()
  assert.equal(info.reloads, false)
  for (const p of ['/', '/project/film.mjs', '/framework/src/index.mjs']) assert.equal((await fetch(`http://${outside}:${port}${p}`)).status, 200, p)
  const code = new Promise(done => child.removeAllListeners('exit').on('exit', done))
  child.kill('SIGTERM')
  assert.equal(await code, 130, 'it stops when the host asks')
})

test('hidden files are never served', () => {
  const root = path.resolve('some-film')
  for (const p of ['/framework/.git/config', '/project/.env', '/project/a/.secret/x', '/project/%2eenv']) assert.equal(locate(p, root), null, p)
})

test('a download that is given up closes its file', { skip: process.platform !== 'linux' && 'reads /proc' }, async t => {
  const dir = tempDir(t), file = path.join(dir, 'big.wav')
  fs.writeFileSync(file, Buffer.alloc(2e7))
  const { server, url } = await serve(dir, {})
  t.after(() => { server.closeAllConnections(); server.close() })
  const open = () => fs.readdirSync('/proc/self/fd').filter(f => { try { return fs.readlinkSync(`/proc/self/fd/${f}`) === file } catch { return false } }).length
  for (const headers of [{}, { range: 'bytes=10-' }]) await new Promise(done => http.get(`${url}/project/big.wav`, { agent: false, headers }, r => r.once('data', () => { r.destroy(); done() })))
  for (let i = 0; i < 40 && open(); i++) await new Promise(r => setTimeout(r, 50))
  assert.equal(open(), 0)
})

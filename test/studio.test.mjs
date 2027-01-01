// Liquid Studio's server: saving, signing in, and what it refuses.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { FRAMEWORK } from '../cli/project.mjs'
import { startStudio } from '../cli/studio.mjs'

const tempDir = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liquid-test-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir }
const freePort = () => new Promise(done => { const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => done(port)) }) })
const start = async (t, options = {}) => {
  const data = options.data || tempDir(t), studio = await startStudio({ port: 0, ...options, data })
  t.after(studio.close)
  return { ...studio, data }
}

/** http.request, because fetch tidies paths and will not let Host be set. */
const ask = (studio, route, { method = 'GET', headers = {}, body, json, cookie } = {}) => new Promise((done, fail) => {
  const payload = json !== undefined ? JSON.stringify(json) : body
  const h = { ...(json !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }), ...(payload !== undefined && { 'content-length': Buffer.byteLength(payload) }), ...headers }
  const request = http.request({ host: '127.0.0.1', port: studio.server.address().port, path: route, method, headers: h, agent: false }, response => {
    const chunks = []
    response.on('data', c => chunks.push(c))
    response.on('end', () => {
      const bytes = Buffer.concat(chunks), text = bytes.toString()
      let value
      try { value = JSON.parse(text) } catch {}
      done({ status: response.statusCode, headers: response.headers, bytes, text, body: value })
    })
  })
  request.on('error', fail)
  request.end(payload)
})
const signIn = async (studio, password) => {
  const answer = await ask(studio, '/api/login', { method: 'POST', json: { password } })
  assert.equal(answer.status, 200, answer.text)
  return answer.headers['set-cookie'][0].split(';')[0]
}

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('picture')])
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
const WEBP = Buffer.from('RIFF\x04\0\0\0WEBPVP8 ', 'latin1')
const upload = (studio, body, type, extra = {}) => ask(studio, '/api/assets', { method: 'POST', body, headers: { 'content-type': type }, ...extra })
const PASSWORD = 'open sesame'

test('a film can be made, listed, changed and deleted', async t => {
  const studio = await start(t)
  assert.deepEqual((await ask(studio, '/api/session')).body, { authed: true, password: false, ai: false })
  assert.deepEqual((await ask(studio, '/api/films')).body, [])
  const made = (await ask(studio, '/api/films', { method: 'POST', json: { film: { title: '  First  ', shots: [] } } })).body
  assert.match(made.id, /^[A-Za-z0-9_-]{12}$/)
  assert.equal(made.rev, 1)
  await new Promise(done => setTimeout(done, 5))
  const second = (await ask(studio, '/api/films', { method: 'POST', json: { film: {} } })).body
  assert.deepEqual((await ask(studio, '/api/films')).body.map(f => [f.id, f.title]), [[second.id, 'Untitled film'], [made.id, 'First']])
  const changed = await ask(studio, `/api/films/${made.id}`, { method: 'PUT', json: { film: { title: 'x'.repeat(300) }, rev: 1 } })
  assert.equal(changed.body.rev, 2)
  const got = (await ask(studio, `/api/films/${made.id}`)).body
  assert.equal(got.rev, 2)
  assert.equal(got.film.title.length, 300, 'the film is kept as it was sent')
  assert.equal((await ask(studio, '/api/films')).body.find(f => f.id === made.id).title.length, 120)
  assert.equal((await ask(studio, `/api/films/${made.id}`, { method: 'DELETE' })).status, 200)
  assert.equal((await ask(studio, `/api/films/${made.id}`)).status, 404)
  assert.equal((await ask(studio, `/api/films/${made.id}`, { method: 'DELETE' })).status, 404)
  assert.ok(fs.existsSync(path.join(studio.data, 'films', '.trash', `${made.id}.json`)))
  assert.equal((await ask(studio, '/api/films')).body.length, 1)
})

test('an old rev gets 409 and what is there now; saves at once do not overwrite each other', async t => {
  const studio = await start(t)
  const { id } = (await ask(studio, '/api/films', { method: 'POST', json: { film: { n: 0 } } })).body
  const put = (n, rev) => ask(studio, `/api/films/${id}`, { method: 'PUT', json: { film: { n }, rev } })
  assert.equal((await put(1, 1)).status, 200)
  const late = await put(2, 1)
  assert.equal(late.status, 409)
  assert.equal(late.body.rev, 2)
  assert.deepEqual(late.body.film, { n: 1 })
  assert.ok(late.body.error)
  const both = await Promise.all([3, 4, 5, 6].map(n => put(n, 2)))
  assert.deepEqual(both.map(a => a.status).sort(), [200, 409, 409, 409])
  assert.deepEqual(fs.readdirSync(path.join(studio.data, 'films')).filter(f => f.endsWith('.tmp')), [])
})

test('only objects are saved, as JSON, and not too big', async t => {
  const studio = await start(t)
  for (const film of [null, 3, 'x', [1]]) assert.equal((await ask(studio, '/api/films', { method: 'POST', json: { film } })).status, 400, JSON.stringify(film))
  for (const body of ['{', 'null', '[]']) {
    const answer = await ask(studio, '/api/films', { method: 'POST', body, headers: { 'content-type': 'application/json' } })
    assert.equal(answer.status, 400, body)
    assert.ok(answer.body.error)
  }
  assert.equal((await ask(studio, '/api/films', { method: 'POST', body: '{"film":{}}', headers: { 'content-type': 'text/plain' } })).status, 415)
  const big = await ask(studio, '/api/films', { method: 'POST', json: { film: { a: 'x'.repeat(2 * 1024 * 1024) } } })
  assert.equal(big.status, 413)
  const chunked = await ask(studio, '/api/films', { method: 'POST', json: { film: { a: 'x'.repeat(3e6) } }, headers: { 'transfer-encoding': 'chunked', 'content-length': [] } }).catch(e => e)
  assert.equal(chunked.status, 413)
  const { id } = (await ask(studio, '/api/films', { method: 'POST', json: { film: {} } })).body
  assert.equal((await ask(studio, `/api/films/${id}`, { method: 'PUT', json: { film: {} } })).status, 400, 'a save needs a rev')
  const wrong = await ask(studio, `/api/films/${id}`, { method: 'PATCH' })
  assert.equal(wrong.status, 405)
  assert.ok(wrong.body.error)
  assert.equal((await ask(studio, '/api/films', { method: 'DELETE' })).status, 405)
  assert.equal((await ask(studio, '/api/nothing')).status, 404)
})

test('a broken film file is skipped, with a warning', async t => {
  const studio = await start(t)
  const { id } = (await ask(studio, '/api/films', { method: 'POST', json: { film: { title: 'Good' } } })).body
  fs.writeFileSync(path.join(studio.data, 'films', 'brokenbroken.json'), '{"title":')
  fs.writeFileSync(path.join(studio.data, 'films', 'emptyobject_.json'), 'null')
  const warn = t.mock.method(console, 'warn', () => {})
  assert.deepEqual((await ask(studio, '/api/films')).body.map(f => f.id), [id])
  assert.equal(warn.mock.callCount(), 2)
  assert.equal((await ask(studio, '/api/films/brokenbroken')).status, 404)
})

test('pictures are checked, named by what they hold, and served safely', async t => {
  const studio = await start(t)
  for (const [bytes, type, ext] of [[PNG, 'image/png', 'png'], [JPG, 'image/jpeg', 'jpg'], [WEBP, 'image/webp', 'webp']]) {
    const first = await upload(studio, bytes, type)
    assert.equal(first.status, 200, first.text)
    assert.match(first.body.id, new RegExp(`^[0-9a-f]{32}\\.${ext}$`))
    assert.equal((await upload(studio, bytes, type)).body.id, first.body.id)
    const got = await ask(studio, `/assets/${first.body.id}`)
    assert.equal(got.status, 200)
    assert.deepEqual(got.bytes, bytes)
    assert.equal(got.headers['content-type'], type)
    assert.equal(got.headers['x-content-type-options'], 'nosniff')
    assert.match(got.headers['cache-control'], /private.*max-age=\d{6,}/)
  }
  assert.equal(fs.readdirSync(path.join(studio.data, 'assets')).length, 3)
  for (const [bytes, type] of [[PNG, 'image/jpeg'], [JPG, 'image/png'], [Buffer.from('<svg/>'), 'image/svg+xml'], [Buffer.from('<svg/>'), 'image/png'], [Buffer.alloc(0), 'image/png'], [PNG, 'text/plain']]) assert.equal((await upload(studio, bytes, type)).status, 415, type)
  assert.equal((await upload(studio, Buffer.concat([PNG, Buffer.alloc(12 * 1024 * 1024)]), 'image/png')).status, 413)
  assert.equal((await ask(studio, '/assets/' + '0'.repeat(32) + '.png')).status, 404)
})

test('paths cannot leave their folders or reach hidden files', async t => {
  const root = tempDir(t)
  for (const [file, text] of [['src/a.mjs', 'export default 1'], ['src/.env', 'SECRET'], ['studio/app.css', 'body{}'], ['fonts/f.ttf', 'font'], ['cli/secret.mjs', 'SECRET'], ['package.json', 'SECRET']]) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), text)
  }
  const studio = await start(t, { root })
  fs.writeFileSync(path.join(studio.data, 'outside.json'), JSON.stringify({ title: 'SECRET', film: {}, rev: 1, updated: 1 }))
  for (const p of ['/framework/src/a.mjs', '/framework/studio/app.css', '/framework/fonts/f.ttf']) assert.equal((await ask(studio, p)).status, 200, p)
  const bad = ['/framework/cli/secret.mjs', '/framework/package.json', '/framework/src/../cli/secret.mjs', '/framework/src/..%2fcli%2fsecret.mjs', '/framework/src/%2e%2e/package.json', '/framework/src/..%5ccli%5csecret.mjs', '/framework/src/.env', '/framework/src/%2eenv', '/framework/src/%00', '/framework/src/%', '/framework/src/', '/framework/src/' + 'a'.repeat(5000), '//framework/src/a.mjs/../../../package.json', '/framework/Src/../package.json',
    '/api/films/..%2foutside', '/api/films/../outside', '/api/films/%2e%2e%2foutside', '/api/films/.trash', '/assets/..%2foutside.json', '/assets/../outside.json', '/assets/..%2f..%2fpackage.json', '/outside.json']
  for (const p of bad) {
    const answer = await ask(studio, p)
    assert.ok([400, 404].includes(answer.status), `${p}: ${answer.status}`)
    assert.ok(!answer.text.includes('SECRET') && !answer.text.includes(root) && !answer.text.includes(studio.data), p)
  }
  assert.equal((await ask(studio, '/api/films/..%2foutside', { method: 'DELETE' })).status, 404)
  assert.equal((await ask(studio, '/api/films/..%2foutside', { method: 'PUT', json: { film: {}, rev: 1 } })).status, 404)
  assert.ok(fs.existsSync(path.join(studio.data, 'outside.json')))
})

test('framework files revalidate with an ETag, and the page has a content policy', async t => {
  const root = tempDir(t)
  fs.mkdirSync(path.join(root, 'src'))
  fs.writeFileSync(path.join(root, 'src', 'a.mjs'), 'export default 1')
  const studio = await start(t, { root })
  assert.equal((await ask(studio, '/')).status, 404, 'no page yet')
  const first = await ask(studio, '/framework/src/a.mjs')
  assert.equal(first.headers['content-type'], 'text/javascript')
  assert.equal(first.headers['cache-control'], 'no-cache')
  const again = await ask(studio, '/framework/src/a.mjs', { headers: { 'if-none-match': first.headers.etag } })
  assert.equal(again.status, 304)
  assert.equal(again.bytes.length, 0)
  fs.writeFileSync(path.join(root, 'src', 'a.mjs'), 'export default 22')
  assert.equal((await ask(studio, '/framework/src/a.mjs', { headers: { 'if-none-match': first.headers.etag } })).status, 200)
  fs.mkdirSync(path.join(root, 'studio'))
  fs.writeFileSync(path.join(root, 'studio', 'index.html'), '<!doctype html>')
  const page = await ask(studio, '/?film=1')
  assert.equal(page.status, 200)
  assert.match(page.headers['content-type'], /text\/html/)
  for (const part of ["default-src 'self'", "script-src 'self' 'unsafe-inline'", "worker-src 'self' blob:", "frame-ancestors 'self'"]) assert.ok(page.headers['content-security-policy'].includes(part), part)
  assert.equal((await ask(studio, '/', { method: 'POST' })).status, 405)
})

test('in public, everything private needs a session', async t => {
  const studio = await start(t, { isPublic: true, password: PASSWORD, draft: async () => ({}) })
  assert.deepEqual((await ask(studio, '/api/session')).body, { authed: false, password: true, ai: true })
  for (const [method, route] of [['GET', '/api/films'], ['POST', '/api/films'], ['GET', '/api/films/aaaaaaaaaaaa'], ['PUT', '/api/films/aaaaaaaaaaaa'], ['DELETE', '/api/films/aaaaaaaaaaaa'], ['POST', '/api/assets'], ['GET', '/assets/' + '0'.repeat(32) + '.png'], ['POST', '/api/draft'], ['POST', '/api/logout'], ['GET', '/api/anything']]) {
    const answer = await ask(studio, route, { method })
    assert.equal(answer.status, 401, `${method} ${route}`)
    assert.ok(answer.body.error)
  }
  assert.equal((await ask(studio, '/healthz')).text, 'ok')
  const signedIn = await ask(studio, '/api/login', { method: 'POST', json: { password: PASSWORD } })
  const set = signedIn.headers['set-cookie'][0]
  for (const part of ['HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=2592000']) assert.ok(set.includes(part), part)
  assert.ok(!set.includes('Secure'))
  const secure = await ask(studio, '/api/login', { method: 'POST', json: { password: PASSWORD }, headers: { 'x-forwarded-proto': 'https' } })
  assert.ok(secure.headers['set-cookie'][0].includes('Secure'))
  const cookie = set.split(';')[0]
  assert.equal((await ask(studio, '/api/films', { cookie: `other=1; ${cookie}` })).status, 200)
  assert.equal((await ask(studio, '/api/session', { cookie })).body.authed, true)
  assert.match((await ask(studio, '/api/logout', { method: 'POST', cookie })).headers['set-cookie'][0], /Max-Age=0/)
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(studio.data, 'secret')).mode & 0o777, 0o600)
})

test('a changed or made-up cookie is refused, and a new password signs everyone out', async t => {
  const first = await start(t, { isPublic: true, password: PASSWORD }), cookie = await signIn(first, PASSWORD)
  const [name, value] = cookie.split('='), [expiry, mac] = value.split('.')
  for (const forged of [`${name}=${+expiry + 1000}.${mac}`, `${name}=${expiry}.${mac.slice(0, -1)}${mac.endsWith('A') ? 'B' : 'A'}`, `${name}=${expiry}`, `${name}=`, `${name}=x.y.z`, `${name}=${expiry}.é`]) assert.equal((await ask(first, '/api/films', { cookie: forged })).status, 401, forged)
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 31 * 24 * 3600 * 1000 })
  assert.equal((await ask(first, '/api/films', { cookie })).status, 401, 'after 30 days')
  t.mock.timers.reset()
  const same = await start(t, { isPublic: true, password: PASSWORD, data: first.data })
  assert.equal((await ask(same, '/api/films', { cookie })).status, 200, 'a restart keeps people signed in')
  const changed = await start(t, { isPublic: true, password: 'another', data: first.data })
  assert.equal((await ask(changed, '/api/films', { cookie })).status, 401)
})

test('wrong passwords are slowed down without locking out who is signed in', async t => {
  const studio = await start(t, { isPublic: true, password: PASSWORD }), cookie = await signIn(studio, PASSWORD)
  const guess = password => ask(studio, '/api/login', { method: 'POST', json: { password } })
  for (let i = 0; i < 5; i++) assert.equal((await guess('nope' + i)).status, 401)
  const locked = await guess(PASSWORD)
  assert.equal(locked.status, 429)
  assert.ok(+locked.headers['retry-after'] >= 1 && +locked.headers['retry-after'] <= 60)
  const from = address => ask(studio, '/api/login', { method: 'POST', json: { password: PASSWORD }, headers: { 'x-forwarded-for': address } })
  assert.equal((await from('203.0.113.9')).status, 200, 'someone else can still sign in')
  assert.equal((await ask(studio, '/api/films', { cookie })).status, 200)
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 61_000 })
  assert.equal((await guess(PASSWORD)).status, 200)
})

test('without a password of its own, one is made and kept', async t => {
  const first = await start(t, { isPublic: true })
  assert.match(first.generated, /^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/)
  const file = path.join(first.data, 'password')
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600)
  const second = await start(t, { isPublic: true, data: first.data })
  assert.equal(second.generated, first.generated)
  await signIn(second, first.generated)
  assert.equal((await start(t, { isPublic: true, password: PASSWORD })).generated, undefined)
})

test('other sites cannot change anything, and local mode answers only to local names', async t => {
  const studio = await start(t), port = studio.server.address().port
  const post = headers => ask(studio, '/api/films', { method: 'POST', json: { film: {} }, headers })
  for (const origin of ['http://evil.example', 'null', `http://127.0.0.1:${port + 1}`]) assert.equal((await post({ origin })).status, 403, origin)
  assert.equal((await post({ origin: `http://127.0.0.1:${port}` })).status, 200)
  assert.equal((await post({ origin: 'https://films.example', 'x-forwarded-host': 'films.example' })).status, 200)
  assert.equal((await ask(studio, '/api/logout', { method: 'POST', headers: { origin: 'http://evil.example' } })).status, 403)
  for (const host of ['evil.example', `evil.example:${port}`, '127.0.0.1.evil.example', 'localhost.evil.example']) assert.equal((await ask(studio, '/api/films', { headers: { host } })).status, 403, host)
  const bare = await new Promise(done => { let said = ''; const socket = net.connect(port, '127.0.0.1', () => socket.end('GET /api/films HTTP/1.0\r\n\r\n')); socket.on('data', d => said += d).on('close', () => done(said)) })
  assert.match(bare, /^HTTP\/1\.1 403/, 'no Host at all')
  for (const host of ['localhost', `LocalHost:${port}`, `[::1]:${port}`, '127.0.0.1']) assert.equal((await ask(studio, '/api/films', { headers: { host } })).status, 200, host)
  const open = await start(t, { isPublic: true, password: PASSWORD })
  assert.equal((await ask(open, '/api/session', { headers: { host: 'films.example' } })).status, 200)
  assert.equal((await ask(open, '/api/login', { method: 'POST', json: { password: PASSWORD }, headers: { host: 'films.example', origin: 'https://films.example' } })).status, 200)
  assert.equal((await ask(open, '/api/login', { method: 'POST', json: { password: PASSWORD }, headers: { origin: 'https://evil.example' } })).status, 403)
})

test('drafting is off without a drafter', async t => {
  const answer = await ask(await start(t), '/api/draft', { method: 'POST', json: { brief: 'a film' } })
  assert.equal(answer.status, 501)
  assert.ok(answer.body.error)
})

test('drafting: one at a time, errors passed on or hidden, and stopped when the visitor leaves', async t => {
  let release, signal, calls = 0
  const draft = (brief, options) => {
    calls++
    signal = options.signal
    if (brief === 'slow') return new Promise((done, fail) => { release = () => done({ brief }); signal.addEventListener('abort', () => fail(signal.reason)) })
    if (brief === 'known') return Promise.reject(Object.assign(new Error('The AI is busy.'), { status: 503 }))
    if (brief === 'bug') return Promise.reject(new Error('/home/me/secret broke'))
    return Promise.resolve({ brief })
  }
  const studio = await start(t, { draft }), post = brief => ask(studio, '/api/draft', { method: 'POST', json: { brief } })
  const until = async check => { for (let i = 0; i < 100 && !check(); i++) await new Promise(done => setTimeout(done, 10)); assert.ok(check()) }
  for (const brief of [undefined, '', '  ', 3, 'x'.repeat(4001)]) assert.equal((await post(brief)).status, 400)
  assert.equal(calls, 0)
  assert.deepEqual((await post('x'.repeat(4000))).body, { film: { brief: 'x'.repeat(4000) } })
  const slow = post('slow')
  await until(() => release)
  assert.equal((await post('another')).status, 429)
  release()
  assert.deepEqual((await slow).body, { film: { brief: 'slow' } })
  const known = await post('known')
  assert.equal(known.status, 503)
  assert.deepEqual(known.body, { error: 'The AI is busy.' })
  const logged = t.mock.method(console, 'error', () => {})
  const bug = await post('bug')
  assert.equal(bug.status, 500)
  assert.ok(!bug.text.includes('secret'))
  assert.equal(logged.mock.callCount(), 1)
  release = null
  const leaving = http.request({ host: '127.0.0.1', port: studio.server.address().port, path: '/api/draft', method: 'POST', headers: { 'content-type': 'application/json' }, agent: false })
  leaving.on('error', () => {})
  leaving.end(JSON.stringify({ brief: 'slow' }))
  await until(() => release)
  assert.equal(signal.aborted, false)
  leaving.destroy()
  await until(() => signal.aborted)
  assert.equal((await post('after')).status, 200)
})

test('liquid studio --public listens at PORT and asks for LIQUID_PASSWORD', { timeout: 20_000 }, async t => {
  const data = tempDir(t), port = await freePort()
  const child = spawn(process.execPath, [path.join(FRAMEWORK, 'bin/liquid.mjs'), 'studio', '--public'], { env: { ...process.env, PORT: String(port), LIQUID_DATA: data, LIQUID_PASSWORD: '', ANTHROPIC_API_KEY: '', OPENROUTER_API_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe'] })
  t.after(() => child.kill('SIGKILL'))
  let said = ''
  await new Promise((done, fail) => { for (const s of [child.stdout, child.stderr]) s.on('data', d => { said += d; if (said.includes('LIQUID_PASSWORD')) done() }); child.on('exit', () => fail(new Error(`It stopped: ${said}`))) })
  assert.match(said, new RegExp(`port ${port}`))
  const password = fs.readFileSync(path.join(data, 'password'), 'utf8').trim()
  assert.ok(said.includes(password))
  const base = `http://127.0.0.1:${port}`
  assert.deepEqual(await (await fetch(`${base}/api/session`)).json(), { authed: false, password: true, ai: false })
  const code = new Promise(done => child.removeAllListeners('exit').on('exit', done))
  child.kill('SIGTERM')
  assert.equal(await code, 130)
})

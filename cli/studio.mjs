// Liquid Studio's web server: the page and the framework's files, and an API that saves films and pictures.
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { FRAMEWORK, UserError } from './project.mjs'
import { TYPES, send } from './server.mjs'
import { openStore, HttpError } from './store.mjs'
import { openAuth, generatedPassword } from './auth.mjs'

const MB = 1024 * 1024, JSON_LIMIT = 2 * MB, PICTURE_LIMIT = 12 * MB, BRIEF_LIMIT = 4000
const CSP = "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' blob:; font-src 'self' data:; frame-ancestors 'self'"
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i
const defaultData = () => process.env.LIQUID_DATA || path.join(os.homedir(), '.liquid-motion')

/** The whole body, or 413. What is over the limit is read and thrown away, so that the answer arrives. */
function readBody(request, limit) {
  return new Promise((done, fail) => {
    const tooBig = () => { request.removeAllListeners('data').resume(); fail(new HttpError(413, `That is over the limit of ${limit / MB} MB.`)) }
    if (+request.headers['content-length'] > limit) return tooBig()
    const chunks = []
    let size = 0
    request.on('data', c => { if ((size += c.length) > limit) tooBig(); else chunks.push(c) })
    request.on('end', () => done(Buffer.concat(chunks)))
    request.on('error', () => fail(new HttpError(400, 'The request was cut off.')))
  })
}

const typeOf = request => (request.headers['content-type'] || '').split(';')[0].trim().toLowerCase()

async function readJson(request) {
  if (typeOf(request) !== 'application/json') throw new HttpError(415, 'Send this as application/json.')
  const text = await readBody(request, JSON_LIMIT)
  let value
  try { value = JSON.parse(text) } catch { throw new HttpError(400, 'That is not valid JSON.') }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'Send a JSON object.')
  return value
}

/** A browser says which site a change comes from; only this one may make one. */
function sameSite(request) {
  const origin = request.headers.origin
  if (origin === undefined) return true
  let from
  try { from = new URL(origin) } catch { return false }
  return [request.headers.host, request.headers['x-forwarded-host']?.split(',')[0]].some(name => {
    try { return !!name && new URL(`${from.protocol}//${name.trim()}`).host === from.host } catch { return false }
  })
}

/** The file a path names under /framework/src, studio or fonts, or null. Hidden files and ways out are refused. */
function frameworkFile(root, pathname) {
  if (pathname === '/') return path.join(root, 'studio', 'index.html')
  let parts
  try { parts = decodeURIComponent(pathname).split('/') } catch { return null }
  const [empty, framework, folder, ...rest] = parts
  if (empty !== '' || framework !== 'framework' || !['src', 'studio', 'fonts'].includes(folder) || !rest.length) return null
  return rest.every(p => p && !p.startsWith('.') && !/[\\:\0]/.test(p)) ? path.join(root, folder, ...rest) : null
}

const statFile = file => { try { const stat = file && fs.statSync(file); return stat?.isFile() ? stat : null } catch { return null } }

function sendFile(request, response, file, size, headers) {
  response.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'content-length': size, 'x-content-type-options': 'nosniff', ...headers })
  if (request.method === 'HEAD') return response.end()
  send(file, response)
}

function sendJson(response, status, value, headers) {
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers })
  response.end(JSON.stringify(value))
}

const readOnly = request => request.method === 'GET' || request.method === 'HEAD'
const methodError = allow => new HttpError(405, 'That cannot be done here.', { headers: { allow } })

/**
 * draft: optional async (brief, { signal }) => film. root is the folder whose page and files are served.
 * Answers { server, url, close }, with generated: the password, when one had to be made.
 */
export async function startStudio({ isPublic = false, port = isPublic ? 3000 : 4400, host = isPublic ? '0.0.0.0' : '127.0.0.1', data = defaultData(), password, draft, root = FRAMEWORK } = {}) {
  data = path.resolve(data)
  const store = await openStore(data)
  const generated = isPublic && !password ? generatedPassword(data) : undefined
  const auth = openAuth(data, isPublic ? password || generated : null)
  let drafting = false

  /** path -> method -> answer. An answer of undefined means it has replied by itself. */
  const routes = {
    '/api/session': { GET: request => ({ authed: auth.signedIn(request), password: auth.required, ai: !!draft }) },
    '/api/login': {
      async POST(request, response) {
        const { password: given } = await readJson(request)
        if (typeof given !== 'string') throw new HttpError(400, 'Type the password.')
        const { ok, retryAfter } = auth.login(given, request)
        if (retryAfter) throw new HttpError(429, 'Too many wrong tries. Wait a minute and try again.', { headers: { 'retry-after': retryAfter } })
        if (!ok) throw new HttpError(401, 'That password is not right.')
        if (auth.required) response.setHeader('set-cookie', auth.cookie(request))
        return {}
      }
    },
    '/api/logout': { POST(request, response) { if (auth.required) response.setHeader('set-cookie', auth.clearCookie(request)); return {} } },
    '/api/films': {
      GET: () => store.list(),
      async POST(request) {
        const { film, title } = await readJson(request)
        const { id, rev, updated } = await store.create(film, title)
        return { id, rev, updated }
      }
    },
    '/api/films/:id': {
      async GET(request, response, id) { const { film, rev, updated } = await store.get(id); return { id, film, rev, updated } },
      async PUT(request, response, id) {
        const body = await readJson(request), { rev, updated } = await store.put(id, body.film, body.rev, body.title)
        return { rev, updated }
      },
      async DELETE(request, response, id) { await store.remove(id); return {} }
    },
    '/api/assets': { async POST(request) { return { id: await store.saveAsset(typeOf(request), await readBody(request, PICTURE_LIMIT)) } } },
    '/api/draft': {
      async POST(request, response) {
        if (!draft) throw new HttpError(501, 'Drafting is off. Set OPENROUTER_API_KEY or ANTHROPIC_API_KEY where the studio runs to turn it on.')
        const { brief } = await readJson(request)
        if (typeof brief !== 'string' || !brief.trim() || brief.length > BRIEF_LIMIT) throw new HttpError(400, `Describe the film in 1 to ${BRIEF_LIMIT} characters.`)
        if (drafting) throw new HttpError(429, 'A film is being drafted already. Try again when it is done.')
        const stop = new AbortController(), left = () => stop.abort()
        if (response.destroyed) return
        drafting = true
        response.on('close', left)
        try {
          return { film: await draft(brief, { signal: stop.signal }) }
        } catch (e) {
          if (stop.signal.aborted) return
          if (Number.isInteger(e?.status) && e.status >= 400 && e.status < 600 && e.message) throw new HttpError(e.status, e.message)
          throw e
        } finally {
          drafting = false
          response.off('close', left)
        }
      }
    }
  }

  async function handle(request, response) {
    if (!isPublic && !LOCAL.test(request.headers.host || '')) throw new HttpError(403, 'Open the studio at localhost or 127.0.0.1.')
    let pathname
    try { pathname = new URL(`http://local${request.url}`).pathname } catch { throw new HttpError(400, 'That address makes no sense.') }
    if (!readOnly(request) && !sameSite(request)) throw new HttpError(403, 'That request came from another site.')
    const method = request.method === 'HEAD' ? 'GET' : request.method

    if (pathname === '/healthz') {
      if (method !== 'GET') throw methodError('GET, HEAD')
      response.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' })
      return response.end('ok')
    }

    if (pathname.startsWith('/api/') || pathname.startsWith('/assets/')) {
      if (pathname !== '/api/session' && pathname !== '/api/login' && !auth.signedIn(request)) throw new HttpError(401, 'Sign in first.')
      if (pathname.startsWith('/assets/')) {
        if (method !== 'GET') throw methodError('GET, HEAD')
        const file = store.assetFile(pathname.slice('/assets/'.length)), stat = statFile(file)
        if (!stat) throw new HttpError(404, 'There is no such picture.')
        return sendFile(request, response, file, stat.size, { 'cache-control': 'private, max-age=31536000, immutable' })
      }
      const one = /^\/api\/films\/([^/]+)$/.exec(pathname), route = one ? routes['/api/films/:id'] : Object.hasOwn(routes, pathname) && routes[pathname]
      if (!route) throw new HttpError(404, 'There is nothing at that address.')
      if (!Object.hasOwn(route, method)) throw methodError(Object.keys(route).join(', '))
      const answer = await route[method](request, response, one?.[1])
      if (answer !== undefined && !response.destroyed) sendJson(response, 200, answer)
      return
    }

    const file = frameworkFile(root, pathname), stat = statFile(file)
    if (!stat) throw new HttpError(404, 'There is nothing at that address.')
    if (!readOnly(request)) throw methodError('GET, HEAD')
    const etag = `"${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}"`
    const headers = { 'cache-control': 'no-cache', etag, ...(file.endsWith('.html') && { 'content-security-policy': CSP }) }
    if (request.headers['if-none-match'] === etag) { response.writeHead(304, headers); return response.end() }
    sendFile(request, response, file, stat.size, headers)
  }

  const server = http.createServer((request, response) => {
    handle(request, response).catch(e => {
      const known = e instanceof HttpError
      if (!known) console.error(e)
      if (response.headersSent || response.destroyed) return response.destroy()
      sendJson(response, known ? e.status : 500, { error: known ? e.message : 'Something went wrong in the studio. Its log says more.', ...e.body }, known ? e.headers : undefined)
    })
  })
  await new Promise((done, fail) => { server.once('error', fail); server.listen(port, host, done) })
  const close = () => new Promise(done => { server.close(() => done()); server.closeAllConnections() })
  return { server, url: `http://127.0.0.1:${server.address().port}`, close, generated }
}

/** Who drafts films, by the keys that are set. Loaded only when asked for, so the studio starts without the AI's package. */
export function drafterFor(env) {
  const router = env.OPENROUTER_API_KEY?.trim(), model = env.OPENROUTER_MODEL?.trim() || undefined
  if (router) return Object.assign(async (brief, options) => (await import('./openrouter.mjs')).draftWithOpenRouter(brief, { ...options, key: router, model }), { via: 'OpenRouter' })
  if (env.ANTHROPIC_API_KEY?.trim()) return Object.assign(async (brief, options) => (await import('./draft.mjs')).draft(brief, options), { via: 'Claude API' })
}

/** liquid studio */
export async function studio(flags) {
  const isPublic = !!flags.public, port = Number(flags.port || (isPublic && process.env.PORT) || (isPublic ? 3000 : 4400))
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new UserError('The port has to be a number from 0 to 65535.')
  const data = path.resolve(flags.data || defaultData())
  const draft = drafterFor(process.env)
  let started
  try { started = await startStudio({ isPublic, port, data, draft, password: process.env.LIQUID_PASSWORD }) } catch (e) {
    if (e.code === 'EADDRINUSE') throw new UserError(`Port ${port} is taken. Choose another with --port.`)
    if (['EACCES', 'EROFS', 'EPERM'].includes(e.code) && e.path) throw new UserError(`The studio may not write to ${data}, where films are kept. In a container, give that folder to the user "node" (uid 1000), or use a named volume.`)
    throw e
  }
  const at = started.server.address().port
  console.log(isPublic ? `Liquid Studio is open to the network on port ${at}. Films are kept in ${data}.` : `Liquid Studio: ${started.url}  (films are kept in ${data}; Ctrl+C stops it)`)
  if (draft) console.log(`Films can be drafted from a description, through ${draft.via === 'OpenRouter' ? 'OpenRouter' : 'the Claude API'}.`)
  if (started.generated) console.log(`The password is ${started.generated}\nTo choose your own, set LIQUID_PASSWORD and start it again.`)
}

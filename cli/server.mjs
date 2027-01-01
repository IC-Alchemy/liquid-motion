// The web server for the page. It listens on this computer only, unless it is given another host.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream'
import { FRAMEWORK } from './project.mjs'

export const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.wav': 'audio/wav' }

/** The file a URL path names, or null when it is hidden or outside the two folders the page may read. */
export function locate(urlPath, projectRoot) {
  let p
  try { p = decodeURIComponent(urlPath) } catch { return null }
  if (p === '/') return path.join(FRAMEWORK, 'page', 'index.html')
  for (const [prefix, root] of [['/framework/', FRAMEWORK], ['/project/', projectRoot]]) {
    if (!p.startsWith(prefix)) continue
    const file = path.resolve(root, p.slice(prefix.length)), rel = path.relative(root, file)
    return rel && !path.isAbsolute(rel) && !rel.split(path.sep).some(part => part.startsWith('.')) ? file : null
  }
  return null
}

export const readBody = request => new Promise((done, fail) => {
  const chunks = []
  request.on('data', c => chunks.push(c))
  request.on('end', () => done(Buffer.concat(chunks)))
  request.on('error', fail)
})

/** Unlike pipe(), this closes the file when the visitor leaves halfway, which seeking in the sound does all the time. */
export const send = (file, response, part) => pipeline(fs.createReadStream(file, part), response, () => {})

/** handlers: { '/path': async (request, url, response) => object, or undefined when it answered by itself } */
export function serve(projectRoot, handlers, port = 0, host = '127.0.0.1') {
  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://local'), handler = handlers[url.pathname]
      if (handler) {
        const answer = await handler(request, url, response)
        if (response.headersSent) return
        response.setHeader('content-type', 'application/json')
        return response.end(JSON.stringify(answer ?? null))
      }
      const file = locate(url.pathname, projectRoot)
      if (!file || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) { response.statusCode = 404; return response.end() }
      response.setHeader('content-type', TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream')
      response.setHeader('cache-control', 'no-store')
      const size = fs.statSync(file).size, range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '')
      if (range && +range[1] < size) { // the preview needs this to seek in the sound
        const from = +range[1], to = Math.min(range[2] ? +range[2] : size - 1, size - 1)
        response.writeHead(206, { 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${to}/${size}`, 'content-length': to - from + 1 })
        return send(file, response, { start: from, end: to })
      }
      response.setHeader('accept-ranges', 'bytes')
      response.setHeader('content-length', size)
      send(file, response)
    } catch (e) {
      if (!response.headersSent) response.statusCode = 500
      response.end(String(e.message || e))
    }
  })
  return new Promise((done, fail) => {
    server.on('error', fail)
    server.listen(port, host, () => done({ server, url: `http://127.0.0.1:${server.address().port}` }))
  })
}

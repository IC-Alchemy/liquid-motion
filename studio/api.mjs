// Talks to the studio's server.
export class ApiError extends Error { constructor(status, body) { super(body.error || 'The studio did not answer as expected.'); Object.assign(this, { status, body }) } }

let onSignedOut = () => {}
export const whenSignedOut = fn => { onSignedOut = fn }

async function call(method, path, body, { type = 'application/json', ...options } = {}) {
  let answer
  try { answer = await fetch(path, { method, ...(body !== undefined && { body: type === 'application/json' ? JSON.stringify(body) : body, headers: { 'content-type': type } }), ...options }) } catch (e) {
    if (e.name === 'AbortError') throw e
    throw new ApiError(0, { error: 'The studio cannot be reached. Check that it is running.' })
  }
  const value = await answer.json().catch(() => ({}))
  if (answer.ok) return value
  if (answer.status === 401 && path !== '/api/login') onSignedOut()
  throw new ApiError(answer.status, value)
}
export const api = {
  session: () => call('GET', '/api/session'),
  login: password => call('POST', '/api/login', { password }),
  logout: () => call('POST', '/api/logout', {}),
  films: () => call('GET', '/api/films'),
  film: id => call('GET', `/api/films/${id}`),
  create: film => call('POST', '/api/films', { film, title: film.title }),
  save: (id, film, rev, options) => call('PUT', `/api/films/${id}`, { film, rev, title: film.title }, options),
  remove: id => call('DELETE', `/api/films/${id}`),
  draft: (brief, signal) => call('POST', '/api/draft', { brief }, { signal }),
  picture: blob => call('POST', '/api/assets', blob, { type: blob.type }),
}
export const assetUrl = id => `/assets/${id}`

/** Store a picture, made smaller first when it is bigger than any film needs. Answers its id. */
export async function addPicture(file) {
  let bitmap
  try { bitmap = await createImageBitmap(file) } catch { throw new Error('That file is not a picture this browser can read. Use a PNG, JPEG or WebP.') }
  const most = bitmap.height > bitmap.width * 2.4 ? 8000 : 3000, k = Math.min(1, most / Math.max(bitmap.width, bitmap.height))
  if (k === 1 && /^image\/(png|jpeg|webp)$/.test(file.type) && file.size < 6e6) return (await api.picture(file)).id
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)))
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const webp = await canvas.convertToBlob({ type: 'image/webp', quality: 0.92 }) // Safari answers with a PNG instead
  return (await api.picture(webp)).id
}

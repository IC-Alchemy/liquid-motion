// Where Liquid Studio keeps its work: one JSON file for each film, and the pictures, named by what they hold.
import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash, randomBytes } from 'node:crypto'

/** An error whose message is meant for the person using the page. */
export class HttpError extends Error {
  constructor(status, message, { headers, ...body } = {}) { super(message); Object.assign(this, { status, headers, body }) }
}

const FILM_ID = /^[A-Za-z0-9_-]{12}$/, ASSET_ID = /^[0-9a-f]{32}\.(png|jpg|webp)$/
const PICTURES = {
  'image/png': ['png', b => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  'image/jpeg': ['jpg', b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  'image/webp': ['webp', b => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP']
}
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const titleOf = (...choices) => (choices.find(c => typeof c === 'string' && c.trim())?.trim().slice(0, 120).trim()) || 'Untitled film'
const noFilm = () => new HttpError(404, 'There is no such film.')

/** A reader never sees half a file: it is written beside and moved into place. */
async function replace(file, data) {
  const temp = `${file}.${randomBytes(6).toString('hex')}.tmp`
  try {
    await fs.writeFile(temp, data, { mode: 0o600, flush: true })
    await fs.rename(temp, file)
  } catch (e) {
    await fs.rm(temp, { force: true })
    throw e
  }
}

export async function openStore(data) {
  const films = path.join(data, 'films'), trash = path.join(films, '.trash'), assets = path.join(data, 'assets')
  for (const dir of [trash, assets]) await fs.mkdir(dir, { recursive: true, mode: 0o700 })

  const fileOf = id => { if (!FILM_ID.test(id)) throw noFilm(); return path.join(films, `${id}.json`) }

  /** The saved record, or null when there is none or it cannot be understood. */
  async function read(file) {
    let text
    try { text = await fs.readFile(file, 'utf8') } catch (e) { if (e.code === 'ENOENT') return null; throw e }
    try {
      const saved = JSON.parse(text)
      if (isObject(saved?.film) && Number.isInteger(saved.rev)) return saved
    } catch {}
    console.warn(`Skipping ${path.basename(file)}: it is not a saved film.`)
    return null
  }

  const queue = new Map() // one write at a time for each film
  function inTurn(id, job) {
    const done = (queue.get(id) || Promise.resolve()).then(job), settled = done.catch(() => {})
    queue.set(id, settled)
    settled.then(() => { if (queue.get(id) === settled) queue.delete(id) })
    return done
  }

  const checked = film => { if (!isObject(film)) throw new HttpError(400, 'A film has to be a JSON object.'); return film }
  const write = async (id, record) => { await replace(fileOf(id), JSON.stringify(record)); return { id, ...record } }

  return {
    async list() {
      const found = []
      for (const name of await fs.readdir(films)) {
        const id = name.replace(/\.json$/, '')
        if (id === name || !FILM_ID.test(id)) continue
        const saved = await read(path.join(films, name))
        if (saved) found.push({ id, title: titleOf(saved.title), updated: saved.updated })
      }
      return found.sort((a, b) => b.updated - a.updated)
    },
    async get(id) {
      const saved = await read(fileOf(id))
      if (!saved) throw noFilm()
      return { id, ...saved }
    },
    async create(film, title) {
      checked(film)
      const id = randomBytes(9).toString('base64url')
      return write(id, { title: titleOf(title, film.title), film, rev: 1, updated: Date.now() })
    },
    /** rev is the one the caller last saw: when another save came first, nothing is written. */
    async put(id, film, rev, title) {
      checked(film)
      if (!Number.isInteger(rev)) throw new HttpError(400, 'Saving needs the rev the film was opened at.')
      fileOf(id)
      return inTurn(id, async () => {
        const saved = await this.get(id)
        if (saved.rev !== rev) throw new HttpError(409, 'This film was changed somewhere else.', { rev: saved.rev, film: saved.film })
        return write(id, { title: titleOf(title, film.title, saved.title), film, rev: rev + 1, updated: Date.now() })
      })
    },
    async remove(id) {
      const file = fileOf(id)
      return inTurn(id, () => fs.rename(file, path.join(trash, `${id}.json`)).catch(e => { throw e.code === 'ENOENT' ? noFilm() : e }))
    },

    /** The id is a hash of the bytes, so the same picture is kept once. */
    async saveAsset(type, bytes) {
      const kind = Object.hasOwn(PICTURES, type) && PICTURES[type]
      if (!kind || !kind[1](bytes)) throw new HttpError(415, 'Send a PNG, JPEG or WebP picture, with its matching content type.')
      const id = `${createHash('sha256').update(bytes).digest('hex').slice(0, 32)}.${kind[0]}`
      await replace(path.join(assets, id), bytes)
      return id
    },
    /** The file of a picture, or null when the id is not one. */
    assetFile: id => ASSET_ID.test(id) ? path.join(assets, id) : null
  }
}

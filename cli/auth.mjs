// Signing in with one password: a signed cookie that lasts 30 days, and a brake on guessing.
import fs from 'node:fs'
import path from 'node:path'
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

const NAME = 'liquid_session', DAYS = 30, TRIES = 5, TRIES_OF_ALL = 200, WINDOW = 60_000
const sha = text => createHash('sha256').update(text).digest()

/** What a private file holds, made the first time. */
function kept(file, make) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const read = () => { try { return fs.readFileSync(file, 'utf8').trim() } catch (e) { if (e.code !== 'ENOENT') throw e } }
  const found = read()
  if (found) return found
  fs.rmSync(file, { force: true }) // an empty one is no use
  try { fs.writeFileSync(file, make() + '\n', { mode: 0o600, flag: 'wx' }) } catch (e) { if (e.code !== 'EEXIST') throw e }
  return read()
}

const LETTERS = 'abcdefghijkmnpqrstuvwxyz23456789' // none that look alike
export const generatedPassword = data => kept(path.join(data, 'password'), () => Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')).join('-'))

/**
 * Who is asking. Behind a proxy on the same machine or network that is the last address the proxy noted down: anything
 * before it could have been made up by the visitor. A visitor who comes directly cannot choose what we see.
 */
function addressOf({ socket, headers }) {
  const near = (socket.remoteAddress || '').replace(/^::ffff:/, ''), inside = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd])/i.test(near)
  return (inside && headers['x-forwarded-for']?.split(',').at(-1).trim()) || near
}

/** With no password, everyone is signed in. */
export function openAuth(data, password) {
  if (!password) return { required: false, signedIn: () => true, login: () => ({ ok: true }), cookie: () => null, clearCookie: () => null }
  const secret = kept(path.join(data, 'secret'), () => randomBytes(32).toString('hex'))
  // the password is part of the signature, so changing it signs everyone out
  const sign = expiry => createHmac('sha256', secret).update(`${expiry}.${sha(password).toString('hex')}`).digest('base64url')
  const same = (a, b) => timingSafeEqual(sha(a), sha(b))
  const header = (request, value, age) => `${NAME}=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${/^\s*https\b/i.test(request.headers['x-forwarded-proto'] || '') ? '; Secure' : ''}`
  const wrong = new Map() // address -> when its last wrong tries were, so that a stranger's guesses do not lock the owner out

  return {
    required: true,
    signedIn(request) {
      return (request.headers.cookie || '').split(';').some(part => {
        const [name, value = ''] = part.trim().split('='), [expiry, mac = ''] = value.split('.')
        return name === NAME && +expiry > Date.now() && same(mac, sign(expiry))
      })
    },
    /** { ok }, or { retryAfter } in seconds when there have been too many wrong tries. */
    login(given, request) {
      const now = Date.now(), who = addressOf(request)
      for (const [address, tries] of wrong) { const recent = tries.filter(at => now - at < WINDOW); if (recent.length) wrong.set(address, recent); else wrong.delete(address) }
      const mine = wrong.get(who) || [], all = [...wrong.values()].flat()
      if (mine.length >= TRIES || all.length >= TRIES_OF_ALL) return { ok: false, retryAfter: Math.max(1, Math.ceil((Math.min(...(mine.length >= TRIES ? mine : all)) + WINDOW - now) / 1000)) }
      const ok = same(given, password)
      if (!ok) wrong.set(who, [...mine, now])
      return { ok }
    },
    cookie(request) {
      const expiry = Date.now() + DAYS * 86_400_000
      return header(request, `${expiry}.${sign(expiry)}`, DAYS * 86_400)
    },
    clearCookie: request => header(request, '', 0)
  }
}

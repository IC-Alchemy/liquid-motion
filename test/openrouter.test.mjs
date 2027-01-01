// Drafting a film through OpenRouter, against a stand-in for it: what is sent, what comes back, and what goes wrong.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { draftWithOpenRouter } from '../cli/openrouter.mjs'
import { drafterFor } from '../cli/studio.mjs'
import { draftSchema } from '../cli/draft.mjs'
import { normalize } from '../src/kit/index.mjs'

const REPLY = JSON.stringify({ title: 'Kettle – für dich', mood: 'deep', bpm: 100, font: 'Fraunces', palette: 'Brass', shots: [{ type: 'drop', small: 'It starts with', headline: 'hot water.', color: '' }, { type: 'logo', name: 'Kettle', tagline: '', call: '', small: '' }] })

/** A server that gives each answer in turn, and then the last one again. */
async function standIn(t, ...answers) {
  const seen = [], server = http.createServer(async (q, r) => { let body = ''; for await (const c of q) body += c; seen.push({ url: q.url, headers: q.headers, body: JSON.parse(body) }); answers[Math.min(seen.length, answers.length) - 1](r, q) })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  t.after(() => { server.closeAllConnections(); server.close() })
  t.mock.method(console, 'error', () => {})
  const ask = (options = {}) => draftWithOpenRouter('A kettle', { key: 'sk-or-test', url: `http://127.0.0.1:${server.address().port}`, ...options })
  return { seen, ask }
}
const line = o => `data: ${JSON.stringify(o)}\n\n`, piece = (content, finish_reason = null) => line({ choices: [{ index: 0, delta: { content }, finish_reason }] })
/** Sent a few bytes at a time, so that lines and letters arrive in halves. */
const stream = (text, end = 'stop', last = piece('', end) + 'data: [DONE]\n\n') => async r => {
  r.writeHead(200, { 'content-type': 'text/event-stream' })
  let all = ': OPENROUTER PROCESSING\n\n' + line({ choices: [{ index: 0, delta: { role: 'assistant', content: '', reasoning: 'hm' }, finish_reason: null }] })
  for (let i = 0; i < text.length; i += 40) all += piece(text.slice(i, i + 40))
  const bytes = Buffer.from(all + last)
  for (let i = 0; i < bytes.length; i += 97) { r.write(bytes.subarray(i, i + 97)); await new Promise(setImmediate) }
  r.end()
}
const failure = (code, message = 'secret detail') => r => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify({ error: { code, message } })) }

test('a description becomes a film, and only the description is sent along', async t => {
  const { seen, ask } = await standIn(t, stream(REPLY)), film = await ask()
  assert.deepEqual(film, normalize(film))
  assert.equal(film.title, 'Kettle – für dich')
  assert.deepEqual(film.shots.map(s => s.type), ['drop', 'logo'])
  const [{ url, headers, body }] = seen
  assert.equal(seen.length, 1)
  assert.equal(url, '/chat/completions')
  assert.equal(headers.authorization, 'Bearer sk-or-test')
  assert.equal(body.model, 'anthropic/claude-opus-5.6')
  assert.deepEqual(body.response_format.json_schema.schema, draftSchema())
  assert.equal(body.provider.require_parameters, true)
  assert.match(body.messages[1].content, /A kettle/)
  assert.ok(!headers.referer && !headers['http-referer'] && !headers['x-title'])
})

test('another model can be chosen', async t => {
  const { seen, ask } = await standIn(t, stream(REPLY))
  await ask({ model: 'some/model' })
  assert.equal(seen[0].body.model, 'some/model')
})

for (const code of [400, 404, 503]) test(`a model that cannot be held to the schema is shown it instead (${code})`, async t => {
  const { seen, ask } = await standIn(t, failure(code), stream('Here it is:\n```json\n' + REPLY + '\n```\n'))
  assert.equal((await ask()).shots.length, 2)
  assert.equal(seen.length, 2)
  assert.equal(seen[1].body.response_format, undefined)
  assert.equal(seen[1].body.provider, undefined)
  assert.ok(seen[1].body.messages[0].content.includes(JSON.stringify(draftSchema())))
})

for (const [name, answer, status, words, tries] of [
  ['a wrong key', failure(401), 502, /OPENROUTER_API_KEY/, 1],
  ['no credit left', failure(402), 502, /credit/, 1],
  ['a forbidden request', failure(403), 502, /not allow/, 1],
  ['a busy model', failure(429), 503, /busy/, 1],
  ['a broken model', failure(502), 502, /problem/, 1],
  ['a reply that was cut off', stream('{"ti', 'length'), 502, /cut off/, 1],
  ['a connection that ends too soon', stream('{"ti', null, ''), 502, /cut off/, 1],
  ['a refusal', stream('', 'content_filter'), 422, /declined/, 1],
  ['a reply that is no film', stream('Sorry, no.'), 502, /could not be read/, 1],
  ['a failure half way', stream('{"ti', null, line({ error: { code: 502, message: 'secret detail' }, choices: [{ index: 0, delta: { content: '' }, finish_reason: 'error' }] })), 502, /problem/, 1],
  ['a failure sent as a success', r => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ error: { code: 429, message: 'secret detail' } })) }, 503, /busy/, 1],
]) test(`${name} is explained`, async t => {
  const { seen, ask } = await standIn(t, answer)
  await assert.rejects(ask(), e => e.status === status && words.test(e.message) && !/secret detail/.test(e.message))
  assert.equal(seen.length, tries)
})

test('an unknown model is named, with what OpenRouter said', async t => {
  const { ask } = await standIn(t, failure(400, 'no/such is not a valid model ID'))
  await assert.rejects(ask({ model: 'no/such' }), e => e.status === 502 && /OPENROUTER_MODEL/.test(e.message) && /not a valid model ID/.test(e.message))
})

test('an unreachable server is explained, and stopping stops', async t => {
  t.mock.method(console, 'error', () => {})
  await assert.rejects(draftWithOpenRouter('A kettle', { key: 'k', url: 'http://127.0.0.1:1' }), e => e.status === 502 && /could not reach OpenRouter/.test(e.message))
  const stop = new AbortController(), { ask } = await standIn(t, () => stop.abort())
  await assert.rejects(ask({ signal: stop.signal }), { name: 'AbortError' })
})

test('the keys decide who writes the draft', () => {
  assert.equal(drafterFor({}), undefined)
  assert.equal(drafterFor({ ANTHROPIC_API_KEY: '', OPENROUTER_API_KEY: ' ' }), undefined)
  assert.equal(drafterFor({ ANTHROPIC_API_KEY: 'a' }).via, 'Claude API')
  assert.equal(drafterFor({ OPENROUTER_API_KEY: 'b' }).via, 'OpenRouter')
  assert.equal(drafterFor({ ANTHROPIC_API_KEY: 'a', OPENROUTER_API_KEY: 'b' }).via, 'OpenRouter')
})

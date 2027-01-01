// Drafting a film, against a stand-in for the Claude API: what is sent, what comes back, and what goes wrong.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import Anthropic from '@anthropic-ai/sdk'
import { draft, draftSchema, draftPrompt } from '../cli/draft.mjs'
import { normalize, SHOT_ORDER, TEMPLATES } from '../src/kit/index.mjs'

const REPLY = { title: 'Kettle', mood: 'deep', bpm: 100, font: 'Fraunces', palette: 'Brass', shots: [
  { type: 'drop', small: 'It starts with', headline: 'hot water.', color: '' },
  { type: 'icons', items: [{ icon: 'NoSuchIcon', word: 'x'.repeat(90), color: 'red' }], pace: '1' },
  { type: 'logo', name: 'Kettle', tagline: 'Just right.', call: '', small: '' }] }

/** A server that answers every request the same way, and a client that talks to it. */
async function standIn(t, answer) {
  const seen = [], server = http.createServer(async (q, r) => { let body = ''; for await (const c of q) body += c; seen.push({ url: q.url, headers: q.headers, body: JSON.parse(body) }); answer(r) })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  t.after(() => { server.closeAllConnections(); server.close() })
  return { seen, client: new Anthropic({ apiKey: 'test', baseURL: `http://127.0.0.1:${server.address().port}`, maxRetries: 0 }) }
}
const events = (texts, stop_reason) => r => {
  r.writeHead(200, { 'content-type': 'text/event-stream' })
  const send = e => r.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)
  send({ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } })
  texts.forEach((text, index) => {
    send({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } })
    for (let i = 0; i < text.length; i += 50) send({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: text.slice(i, i + 50) } })
    send({ type: 'content_block_stop', index })
  })
  send({ type: 'message_delta', delta: { stop_reason }, usage: { output_tokens: 9 } })
  send({ type: 'message_stop' })
  r.end()
}
const failure = (status, type) => r => { r.writeHead(status, { 'content-type': 'application/json' }); r.end(JSON.stringify({ type: 'error', error: { type, message: 'secret detail' } })) }

test('a description becomes a film that can be drawn, with bad values put right', async t => {
  const { seen, client } = await standIn(t, events([JSON.stringify(REPLY)], 'end_turn')), film = await draft('A kettle', { client })
  assert.deepEqual(film, normalize(film))
  assert.deepEqual(film.shots.map(s => s.type), ['drop', 'icons', 'logo'])
  assert.equal(film.colors.background, '#100E0A')
  assert.equal(film.shots[1].props.items[0].word.length, 28)
  assert.ok(film.shots.every(s => s.beats > 0))
  const { body, headers } = seen[0]
  assert.match(headers['anthropic-beta'], /server-side-fallback-2026-07-01/)
  assert.equal(body.fallbacks, 'default')
  assert.match(body.messages[0].content, /A kettle/)
})

test('a reply that was split in two is still read', async t => {
  const text = JSON.stringify(REPLY), { client } = await standIn(t, events([text.slice(0, 120), text.slice(120)], 'end_turn'))
  assert.equal((await draft('A kettle', { client })).title, 'Kettle')
})

for (const [name, answer, status, words] of [
  ['a refusal', events(['{"ti'], 'refusal'), 422, /declined/],
  ['a reply that was cut off', events(['{"ti'], 'max_tokens'), 502, /cut off/],
  ['a reply outside the schema', events([''], 'schema_enforcement_failed'), 502, /cut off|read/],
  ['a wrong key', failure(401, 'authentication_error'), 502, /ANTHROPIC_API_KEY/],
  ['a busy API', failure(429, 'rate_limit_error'), 503, /busy/],
  ['a broken API', failure(500, 'api_error'), 502, /problem/],
]) test(`${name} is explained`, async t => {
  const { client } = await standIn(t, answer)
  t.mock.method(console, 'error', () => {})
  await assert.rejects(draft('A kettle', { client }), e => e.status === status && words.test(e.message) && !/secret detail/.test(e.message))
})

test('the schema keeps to what the API accepts, and describes every shot', () => {
  const walk = s => {
    if (s.type === 'object') { assert.equal(s.additionalProperties, false); assert.deepEqual(s.required, Object.keys(s.properties)); Object.values(s.properties).forEach(walk) }
    for (const key of Object.keys(s)) assert.ok(['type', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'const', 'anyOf'].includes(key), key)
    if (s.items) walk(s.items)
    s.anyOf?.forEach(walk)
  }
  walk(draftSchema())
  for (const type of SHOT_ORDER) assert.ok(draftPrompt().includes(`- ${type}: `), type)
  assert.ok(!/undefined|\[object/.test(draftPrompt()))
  assert.ok(TEMPLATES.length)
})

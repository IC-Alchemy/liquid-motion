// Drafts a whole film through OpenRouter, with any model it offers. The studio loads this only when its key is set.
import { draftPrompt, draftSchema, filmOfReply } from './draft.mjs'
import { HttpError } from './store.mjs'

export const MODEL = 'anthropic/claude-opus-5.6'
const URL_OF_API = 'https://openrouter.ai/api/v1'

/** What OpenRouter answered when it was not a draft. */
class Refused extends Error { constructor(code, message) { super(message || `status ${code}`); this.code = +code || 500 } }

function explain(e, model) {
  if (e instanceof HttpError || e.name === 'AbortError') return e
  console.error(e)
  const plain = (status, message) => new HttpError(status, message)
  if (!(e instanceof Refused)) return plain(502, 'The studio could not reach OpenRouter. Check its connection and try again.')
  if (e.code === 401) return plain(502, 'OpenRouter did not accept the key. Check OPENROUTER_API_KEY where the studio runs.')
  if (e.code === 402) return plain(502, 'There is not enough credit for this on OpenRouter. Add some there, or raise the limit of the key.')
  if (e.code === 403) return plain(502, 'OpenRouter did not allow this. The key may have a limit, or the description was held back. The log of the studio says more.')
  if (e.code === 429 || e.code === 503) return plain(503, `${model} is busy on OpenRouter. Wait a minute and try again, or choose another model with OPENROUTER_MODEL.`)
  if (e.code < 500) return plain(502, `OpenRouter could not use ${model}: ${e.message}. Check OPENROUTER_MODEL where the studio runs.`)
  return plain(502, 'OpenRouter or the model has a problem right now. Try again in a minute.')
}

/** Sends one request and gathers the streamed reply. */
async function ask(url, key, body, signal) {
  const answer = await fetch(`${url}/chat/completions`, { method: 'POST', signal, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ ...body, stream: true }) })
  if (!answer.ok || !/event-stream/.test(answer.headers.get('content-type'))) {
    const { error } = await answer.json().catch(() => ({}))
    throw new Refused(error?.code || (answer.ok ? 502 : answer.status), error?.message)
  }
  let text = '', reason = null, rest = ''
  for await (const part of answer.body.pipeThrough(new TextDecoderStream())) {
    const lines = (rest + part).split('\n')
    rest = lines.pop()
    for (const line of lines) {
      if (!line.startsWith('data:')) continue // comments keep the connection open
      const data = line.slice(5).trim()
      if (!data || data === '[DONE]') continue
      const { error, choices } = JSON.parse(data)
      if (error) throw new Refused(error.code, error.message)
      text += choices?.[0]?.delta?.content || ''
      reason = choices?.[0]?.finish_reason || reason
    }
  }
  return { text, reason }
}

/** The film in the reply. A model that is not held to the schema may put words or a code fence around it. */
function read(text) {
  try { return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) } catch { return null }
}

/** brief is what the person wrote. Resolves to a film. */
export async function draftWithOpenRouter(brief, { key, model = MODEL, url = URL_OF_API, signal } = {}) {
  try {
    const schema = draftSchema(), system = draftPrompt()
    const body = more => ({ model, max_tokens: 32000, messages: [{ role: 'system', content: system + more }, { role: 'user', content: `Write a film for this:\n\n<description>\n${brief.trim()}\n</description>` }] })
    let reply
    try {
      reply = await ask(url, key, { ...body(''), response_format: { type: 'json_schema', json_schema: { name: 'film', strict: true, schema } }, provider: { require_parameters: true } }, signal)
    } catch (e) {
      // not every model can be held to a schema, and some accept only small ones: show it the schema instead
      if (!(e instanceof Refused) || ![400, 404, 422, 503].includes(e.code)) throw e
      reply = await ask(url, key, body(`\n\nReply with the film as one JSON object and nothing else. It has to fit this JSON schema:\n${JSON.stringify(schema)}`), signal)
    }
    if (reply.reason === 'content_filter') throw new HttpError(422, 'The model declined to write this film. Describe it another way and try again.')
    if (reply.reason === 'error') throw new Refused(502)
    if (reply.reason !== 'stop') throw new HttpError(502, 'The draft was cut off. Try again, or ask for a shorter film.')
    const film = read(reply.text)
    if (!Array.isArray(film?.shots) || !film.shots.length) throw new HttpError(502, 'The draft could not be read. Try again, or choose another model with OPENROUTER_MODEL.')
    return filmOfReply(film)
  } catch (e) { throw explain(e, model) }
}

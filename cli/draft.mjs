// Drafts a whole film from a description with the Claude API. The studio loads this only when a key is set.
import Anthropic, { APIConnectionError, APIError, APIUserAbortError, AuthenticationError, BadRequestError, PermissionDeniedError, RateLimitError } from '@anthropic-ai/sdk'
import { normalize, suggestBeats, FONTS, ICONS, MOODS, PALETTES, SHOTS, SHOT_ORDER, TEMPLATES } from '../src/kit/index.mjs'
import { HttpError } from './store.mjs'

const MODEL = 'claude-opus-5-6'
const MOOD_NOTES = { bright: 'warm major chords, half-time then four on the floor; suits 110 to 126 bpm', drive: 'minor, dancing, insistent; 120 to 132 bpm', deep: 'dark and sparse with heavy bass; 88 to 108 bpm', dream: 'lush, slow and floating; 80 to 100 bpm' }

// A picture can only come from the person, so the model is not asked for one.
const fieldsOf = fields => fields.filter(f => f.kind !== 'image')
function schemaOf(f) {
  switch (f.kind) {
    case 'number': return { type: 'number' }
    case 'toggle': return { type: 'boolean' }
    case 'choice': return { type: 'string', enum: f.options.map(o => o[0]) }
    case 'list': return { type: 'array', items: objectOf(f.of) }
    default: return { type: 'string' }
  }
}
const object = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })
const objectOf = fields => object(Object.fromEntries(fieldsOf(fields).map(f => [f.key, schemaOf(f)])))

/** What the reply has to look like, built from the shots themselves so that the two agree. */
export const draftSchema = () => object({
  title: { type: 'string' },
  mood: { type: 'string', enum: MOODS },
  bpm: { type: 'integer' },
  font: { type: 'string', enum: Object.keys(FONTS) },
  palette: { type: 'string', enum: PALETTES.map(p => p.name) },
  shots: { type: 'array', items: { anyOf: SHOT_ORDER.map(type => object({ type: { type: 'string', const: type }, ...objectOf(SHOTS[type].fields).properties })) } },
})

const describeField = f => {
  const limit = f.kind === 'list' ? `${f.least} to ${f.most} of { ${fieldsOf(f.of).map(describeField).join('; ')} }` : f.kind === 'text' ? `one line, at most ${f.max} characters` : f.kind === 'lines' ? `at most ${f.max} characters, \\n starts a new line` : f.kind === 'number' ? `number from ${f.min} to ${f.max}` : f.kind === 'color' ? '#RRGGBB, or "" for the next colour of the palette' : f.kind === 'icon' ? 'an icon name' : f.kind === 'choice' ? f.options.map(o => `"${o[0]}" ${o[1]}`).join(', ') : 'true or false'
  return `${f.key} (${f.label}): ${limit}`
}

export function draftPrompt() {
  const { shots, ...example } = TEMPLATES[0].film
  return `You direct short motion graphics films. Each film is made of drops of coloured liquid glass that fall, split, merge and carry glass icons, with large type beside them and music composed from the cut. You write the film as data, and a renderer draws it.

Someone describes what the film is for. Write a complete film they could show today.

How a good film goes:
- It is one story: open on something simple, build, land the main point, show the proof, close on the name. 7 to 11 shots for most films, 3 to 5 when they ask for something short. End with one logo shot.
- "burst" and "logo" land after a moment of silence, so the shot before them builds tension. Use burst once.
- Vary what follows what. Never use the same kind of shot twice in a row, and seldom use one more than twice.
- "icons" is quick and dense, and suits a list of features. "words" suits a short thought that deserves the whole frame. "talk" suits people, agents or parts working together. "prompt" suits anything you type or ask for. "freeze" suits control, limits and price. "phone" suits an app, and "picture" something worth seeing: each leaves a place for the person's own screenshot or photo, so use at most two of those, and only when they would have one.
- Words are big and seen for about a second. Headlines have 2 to 5 words, in plain speech, with a full stop if they are sentences. Break a headline over two lines with \\n where the sense breaks. No buzzwords, hashtags, emoji or exclamation marks. Let one idea run through the film and come back at the end.
- Use only facts from the description. Never make up a number, price, date, customer, award, web address or claim. When there is no number to show, leave "number" and "freeze" out. When the next step is not given, write something that is true of anything, such as "Coming soon", or leave it "".
- Names and labels on drops are one or two words.

Shots:
${SHOT_ORDER.map(type => `- ${type}: ${SHOTS[type].about}.\n  ${fieldsOf(SHOTS[type].fields).map(describeField).join('\n  ')}`).join('\n')}

Icons: ${Object.keys(ICONS).join(', ')}
Moods: ${MOODS.map(m => `${m}, ${MOOD_NOTES[m]}`).join('. ')}.
Fonts: ${Object.entries(FONTS).map(([name, f]) => `${name}, ${f.about}`).join('. ')}.
Palettes: ${PALETTES.map(p => `${p.name}, background ${p.background}, drops ${p.accents.join(' ')}`).join('. ')}.
Leave colours "" unless a colour means something.

The shots of a good film, for its rhythm and length. Write your own words and order:
${JSON.stringify({ title: example.title, mood: example.mood, bpm: example.bpm, shots: shots.map(s => ({ type: s.type, ...s.props })) })}`
}

/** From the model's reply to a film. Everything is checked and trimmed by the kit, as it is for any film. */
export function filmOfReply(reply) {
  const palette = PALETTES.find(p => p.name === reply.palette) || PALETTES[0]
  const film = normalize({ ...reply, colors: { background: palette.background, accents: palette.accents }, shots: (reply.shots || []).map(({ type, ...props }) => ({ type, props })) })
  for (const shot of film.shots) shot.beats = suggestBeats(shot.type, shot.props)
  return film
}

const plain = (status, message) => new HttpError(status, message)
/** Errors a person can act on. A 401 from the API must not reach the page as one: there it means "sign in". */
function explain(e) {
  if (e instanceof HttpError || e instanceof APIUserAbortError) return e
  console.error(e)
  if (e instanceof AuthenticationError || e instanceof PermissionDeniedError) return plain(502, 'The Claude API did not accept the key. Check ANTHROPIC_API_KEY where the studio runs.')
  if (e instanceof RateLimitError) return plain(503, 'The Claude API is busy for this key. Wait a minute and try again.')
  if (e instanceof BadRequestError) return plain(502, `The Claude API refused the request: ${e.error?.error?.message || e.message}`)
  if (e instanceof APIConnectionError) return plain(502, 'The studio could not reach the Claude API. Check its connection and try again.')
  if (e instanceof APIError) return plain(502, 'The Claude API has a problem right now. Try again in a minute.')
  return plain(502, 'The draft could not be read. Try again.')
}

/** brief is what the person wrote. Resolves to a film. */
export async function draft(brief, { signal, client } = {}) {
  try {
    client ||= new Anthropic()
    const stream = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 32000,
      stream: true,
      // if the model declines by mistake, the API asks another one within the same request
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: draftSchema() } },
      system: draftPrompt(),
      messages: [{ role: 'user', content: `Write a film for this:\n\n<description>\n${brief.trim()}\n</description>` }],
    }, { signal })
    const texts = []
    let reason = null
    for await (const event of stream) {
      if (event.type === 'content_block_start' && event.content_block.type === 'text') texts.push(event.content_block.text || '')
      else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') texts[texts.length - 1] += event.delta.text
      else if (event.type === 'message_delta') reason = event.delta.stop_reason
    }
    if (reason === 'refusal') throw plain(422, 'Claude declined to write this film. Describe it another way and try again.')
    if (reason !== 'end_turn') throw plain(502, 'The draft was cut off. Try again, or ask for a shorter film.')
    let reply = null
    for (const text of [texts.at(-1), texts.join('')]) try { reply ??= JSON.parse(text) } catch {}
    if (!reply?.shots?.length) throw plain(502, 'The draft could not be read. Try again.')
    return filmOfReply(reply)
  } catch (e) { throw explain(e) }
}

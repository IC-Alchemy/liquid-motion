// A folder with everything in the film, for finishing it by hand in code.
import { zip } from './zip.mjs'
import { wav } from '../src/sound/synth.mjs'
import { assetUrl } from './api.mjs'
import { SHOTS } from '../src/kit/index.mjs'

const FILM = `// This film was made in Liquid Studio. Everything in it is in document.mjs, drawn by the shots in liquid-motion/kit.
// To go further, write your own scene() and paint() here: see the liquid-motion README.
import { filmFrom, normalize } from 'liquid-motion/kit'
import doc from './document.mjs'

export default filmFrom(normalize(doc), { asset: id => new URL('./pictures/' + id, import.meta.url).href })
`
const SCORE = `import { normalize, timeline } from 'liquid-motion/kit'
import doc from './document.mjs'

const film = normalize(doc), { fps, duration } = timeline(film)
export const FPS = fps, DURATION = duration, FORMATS = film.formats
`
const README = title => `# ${title}

Made in Liquid Studio. With a copy of liquid-motion (and Node 22.15 or newer), from that copy's folder:

    node bin/liquid.mjs dev --project path/to/this-folder      to watch it while you change it
    node bin/liquid.mjs render --project path/to/this-folder   to make the video, with the sound in out/music.wav

document.mjs holds the words, colours and shots. film.mjs draws them. The sound was composed for these shots and this
length: change them in the studio if the music should follow.
`
export const picturesIn = film => [...new Set(film.shots.flatMap(s => SHOTS[s.type].fields.filter(f => f.kind === 'image').map(f => s.props[f.key]).filter(Boolean)))]

/** track is { left, right, rate } or null. Answers a Blob. */
export async function exportProject(film, track) {
  const text = s => new TextEncoder().encode(s), files = [
    { name: 'document.mjs', data: text(`// The film as data: the same as in the studio.\nexport default ${JSON.stringify(film, null, 2)}\n`) },
    { name: 'film.mjs', data: text(FILM) }, { name: 'score.mjs', data: text(SCORE) }, { name: 'README.md', data: text(README(film.title)) }, { name: '.gitignore', data: text('out/\nscore.json\n') },
  ]
  for (const id of picturesIn(film)) { const answer = await fetch(assetUrl(id)); if (!answer.ok) throw new Error('A picture in this film could not be read.'); files.push({ name: `pictures/${id}`, data: new Uint8Array(await answer.arrayBuffer()) }) }
  if (track) files.push({ name: 'out/music.wav', data: new Uint8Array(wav([track.left, track.right], track.rate)) })
  return new Blob([zip(files)], { type: 'application/zip' })
}

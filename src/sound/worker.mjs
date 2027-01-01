// Composes in the background, so the page never stops. Send { id, film }; get { id, left, right, rate } back.
import { normalize, timeline } from '../kit/doc.mjs'
import { arrange } from './arrange.mjs'

self.onmessage = ({ data: { id, film } }) => {
  try {
    const sound = arrange(timeline(normalize(film)))
    self.postMessage({ id, ...sound }, [sound.left.buffer, sound.right.buffer])
  } catch (e) { self.postMessage({ id, error: e.message }) }
}

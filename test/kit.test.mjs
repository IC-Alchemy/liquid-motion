// The builder's film document: anything can go in, and a film that can be drawn comes out.
import test from 'node:test'
import assert from 'node:assert/strict'
import { normalize, timeline, makeShot, SHOTS, SHOT_ORDER, ICONS, TEMPLATES, FONTS, FORMATS, filmSeconds } from '../src/kit/index.mjs'

test('the finished films survive a trip through the checker unchanged', () => {
  for (const { id, film } of TEMPLATES) {
    const once = normalize(film)
    assert.deepEqual(normalize(JSON.parse(JSON.stringify(once))), once, id)
    assert.equal(once.shots.length, film.shots.length, id)
    for (const [i, shot] of film.shots.entries()) for (const [key, value] of Object.entries(shot.props)) if (typeof value !== 'object') assert.equal(once.shots[i].props[key], value, `${id} shot ${i + 1} ${key}`)
    for (const item of film.shots.flatMap(s => s.props.items || [])) if (item.icon) assert.ok(ICONS[item.icon], `${id} uses an icon that exists: ${item.icon}`)
  }
})

test('rubbish becomes a film instead of an error', () => {
  const rubbish = [null, undefined, 7, 'film', [], {}, { shots: 'x' }, { shots: [null, 3, { type: 'nope' }, { type: '__proto__' }, { type: 'constructor' }] }, { bpm: 'NaN', colors: 9, icons: [], logo: 'x', formats: {}, font: 'toString' },
    { shots: [{ type: 'burst', beats: -5, props: { items: 'no', headline: { a: 1 } } }, { type: 'number', beats: 1e9, props: { value: Infinity, decimals: -3 } }, { type: 'talk', props: { items: [{ name: null }, 4], says: [{ who: 99, text: 5 }] } }] }]
  for (const input of rubbish) {
    const film = normalize(input)
    assert.ok(film.shots.length >= 1)
    assert.deepEqual(normalize(film), film)
    const t = timeline(film)
    assert.ok(t.duration > 0 && t.cues.every(c => Number.isFinite(c.at) && c.at >= 0), JSON.stringify(input))
    assert.ok(FONTS[film.font] && film.formats.every(f => FORMATS[f]) && film.colors.accents.length === 5)
  }
})

test('pictures are stored names and never addresses, and drawings are only path data', () => {
  const film = normalize({ shots: ['http://x.test/a.png', '../../secret', 'javascript:1', '0123456789abcdef0123456789abcdef.png'].map(image => ({ type: 'picture', props: { image } })), logo: { paths: [{ d: 'M0 0 L1 1 Z', fill: true }] }, icons: { Mine: { fill: 'M0 0 H9 V9 Z', box: [0, 0, 9] }, Star: { fill: 'M0 0' }, Bad: { fill: 'url(x)' } } })
  assert.deepEqual(film.shots.map(s => s.props.image), ['', '', '', '0123456789abcdef0123456789abcdef.png'])
  assert.equal(film.logo.paths.length, 1)
  const logo = (...all) => normalize({ logo: { paths: all.map(d => ({ d, fill: true })) } }).logo
  assert.equal(logo('M0 0 L1 1 Z', '"><script>'), null, 'a logo is never kept with a part missing')
  assert.equal(logo('M0 0 L1 1 Z', 'M' + '1 '.repeat(200_000)), null, 'nor when it is too big to save')
  assert.deepEqual(Object.keys(film.icons), ['Mine'], 'a built-in icon cannot be replaced')
})

test('shots start on whole frames, follow each other without gaps, and keep to the beat', () => {
  for (const bpm of [80, 97, 113, 126, 160]) {
    const film = normalize({ bpm, shots: SHOT_ORDER.map(type => ({ type })) }), { shots, duration, beat } = timeline(film)
    let beats = 0
    shots.forEach((s, i) => {
      assert.ok(Math.abs(s.start * 60 - Math.round(s.start * 60)) < 1e-6)
      assert.ok(Math.abs(s.start - beats * beat) < 1 / 60)
      if (i) assert.ok(Math.abs(shots[i - 1].start + shots[i - 1].dur - s.start) < 1e-9)
      beats += s.beats
    })
    assert.ok(Math.abs(duration - filmSeconds(film)) < 1 / 60)
  }
})

test('there is silence before a landing, whatever comes before it', () => {
  for (const type of SHOT_ORDER) {
    const { shots, cues } = timeline(normalize({ shots: [{ type }, { type: 'logo' }] })), hush = cues.find(c => c.do === 'silence')
    assert.ok(hush && Math.abs(hush.at + hush.length - shots[1].start) < 1e-9, type)
    assert.ok(hush.length >= 0.15)
  }
})

test('every shot has room for its own words at the length it suggests', () => {
  for (const type of SHOT_ORDER) {
    const { beats } = SHOTS[type], shot = makeShot(type)
    assert.ok(shot.beats >= beats.min && shot.beats <= beats.max, type)
    for (const n of [beats.min, beats.default, beats.max]) for (const shots of [[{ type, beats: n }], [{ type, beats: n }, { type: 'drop' }], [{ type: 'logo' }, { type, beats: n }]]) {
      const t = timeline(normalize({ shots }))
      for (const cue of t.cues) { assert.ok(cue.at <= t.duration + 1e-6, `${type} ${cue.do} at ${cue.at}`); assert.ok(cue.length === undefined || cue.length >= 0, `${type} at ${n} beats: ${cue.do} lasts ${cue.length}`) }
    }
  }
})

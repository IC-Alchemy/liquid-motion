// The studio's page in a real browser: building a film, keeping it, and taking it away as a video or as code.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { startStudio } from '../cli/studio.mjs'
import { normalize, TEMPLATES } from '../src/kit/index.mjs'

let chromium = null
try { ({ chromium } = createRequire(import.meta.url)('playwright')) } catch {}
const skip = chromium ? false : 'playwright is not installed'
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64')

async function open(t, { films = [], ...options } = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'liquid-page-')), studio = await startStudio({ port: 0, data, ...options })
  const browser = await chromium.launch({ executablePath: process.env.LIQUID_CHROME || undefined, args: [...(process.env.LIQUID_ANGLE ? [`--use-angle=${process.env.LIQUID_ANGLE}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : []), '--autoplay-policy=no-user-gesture-required'] })
  t.after(async () => { await browser.close(); await studio.close(); fs.rmSync(data, { recursive: true, force: true }) })
  const context = await browser.newContext({ viewport: { width: 1280, height: 760 }, acceptDownloads: true }), problems = [], ids = []
  for (const film of films) ids.push((await (await fetch(`${studio.url}/api/films`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ film: normalize(film) }) })).json()).id)
  const visit = async (hash = '') => { const page = await context.newPage(); page.on('pageerror', e => problems.push(e.stack)); page.on('console', m => m.type() === 'error' && !/409|401/.test(m.text()) && problems.push(m.text())); await page.goto(`${studio.url}/${hash}`); return page }
  return { studio, context, visit, problems, ids, data, saved: async id => (await (await fetch(`${studio.url}/api/films/${id}`)).json()).film }
}
const status = (page, text) => page.waitForFunction(text => document.querySelector('.status')?.textContent === text, text, { timeout: 15000 })
const clips = page => page.$$eval('.clip .face', all => all.map(c => c.getAttribute('aria-label')))
/** Where something is now. Read in one go, because the strip may be drawn again at any time. */
const place = (page, selector) => page.evaluate(selector => document.querySelector(selector).getBoundingClientRect().toJSON(), selector)
const SMALL = { title: 'Small film', bpm: 160, shots: [{ type: 'words', beats: 4, props: { lines: 'Hello.' } }, { type: 'facts', beats: 4 }, { type: 'logo', beats: 4 }] }

test('a film is changed, moved around, undone and kept', { skip }, async t => {
  const { visit, problems, ids: [id], saved } = await open(t, { films: [SMALL] }), page = await visit(`#/film/${id}`)
  await page.waitForSelector('.clip')
  await page.fill('.panel textarea', 'Hello there.')
  await page.fill('.top .title', 'Another name')
  const edge = await place(page, '.clip:nth-child(1) .edge')
  await page.mouse.move(edge.x + 6, edge.y + 50)
  await page.mouse.down()
  await page.mouse.move(edge.x + 6 + 34 * 3, edge.y + 50, { steps: 4 })
  await page.mouse.up()
  assert.deepEqual(await clips(page), ['1. Big words, 7 beats', '2. Big facts, 4 beats', '3. Logo, 4 beats'])
  const from = await place(page, '.clip:nth-child(1)'), to = await place(page, '.clip:nth-child(2)')
  await page.mouse.move(from.x + 30, from.y + 60)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width - from.width / 2 + 40, from.y + 60, { steps: 6 })
  await page.mouse.up()
  assert.deepEqual(await clips(page), ['1. Big facts, 4 beats', '2. Big words, 7 beats', '3. Logo, 4 beats'])
  await page.click('.clip:nth-child(1) .face')
  await page.keyboard.press('Delete')
  assert.equal((await clips(page)).length, 2)
  await page.keyboard.press('Control+z')
  await page.click('.more button')
  await page.click('.kind:has-text("Count up")')
  assert.deepEqual(await clips(page), ['1. Big facts, 4 beats', '2. Big words, 7 beats', '3. Logo, 4 beats', '4. Count up, 8 beats'])
  await status(page, 'Saved')
  const film = await saved(id)
  assert.equal(film.title, 'Another name')
  assert.deepEqual(film.shots.map(s => s.type), ['facts', 'words', 'logo', 'number'])
  assert.equal(film.shots[1].props.lines, 'Hello there.')
  // it plays, and the place in the film moves on
  await page.click('.ruler', { position: { x: 5, y: 8 } })
  await page.click('.play')
  await page.waitForFunction(() => +document.querySelector('.ruler').getAttribute('aria-valuenow') > 1, null, { timeout: 20000 })
  await page.click('.play')
  assert.deepEqual(problems, [])
})

test('two tabs cannot overwrite each other without asking', { skip }, async t => {
  const { visit, problems, ids: [id], saved } = await open(t, { films: [SMALL] }), a = await visit(`#/film/${id}`), b = await visit(`#/film/${id}`)
  await a.waitForSelector('.clip'); await b.waitForSelector('.clip')
  await a.fill('.top .title', 'From the first tab')
  await status(a, 'Saved')
  await b.fill('.top .title', 'From the second tab')
  await b.click('dialog >> text=Use the other version', { timeout: 15000 })
  assert.equal(await b.inputValue('.top .title'), 'From the first tab')
  await b.fill('.top .title', 'Agreed')
  await status(b, 'Saved')
  assert.equal((await saved(id)).title, 'Agreed')
  await a.fill('.top .title', 'Mine')
  await a.click('dialog >> text=Keep mine', { timeout: 15000 })
  await status(a, 'Saved')
  assert.equal((await saved(id)).title, 'Mine')
  assert.deepEqual(problems, [])
})

test('a logo and a picture go in; a video and a project come out', { skip }, async t => {
  const { visit, problems, context, ids: [id], saved } = await open(t, { films: [{ ...SMALL, shots: [{ type: 'picture', beats: 4 }, { type: 'logo', beats: 4 }] }] }), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liquid-out-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  // software graphics are too slow for a real size, so the smallest choice is made smaller for this test
  await context.route('**/export-dialog.mjs', async route => { const answer = await route.fetch(), text = await answer.text(); assert.ok(text.includes("['720', '720p'")); await route.fulfill({ response: answer, body: text.replace("['720', '720p'", "['90', '720p'") }) })
  const page = await visit(`#/film/${id}`)
  await page.waitForSelector('.clip')
  await page.setInputFiles('.picture input', { name: 'a.png', mimeType: 'image/png', buffer: PNG })
  await page.waitForSelector('.picture img')
  await page.click('role=tab[name="Whole film"]')
  await page.setInputFiles('.logo input', { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50" onload="document.title=1"><style>.a{fill:#123456}.b{fill:#fff}</style><script>parent.hacked=1</script><rect width="100" height="50" fill="#fff"/><g transform="translate(10 5)"><circle class="a" cx="20" cy="20" r="20"/><rect class="b" x="12" y="12" width="16" height="16"/></g></svg>') })
  await page.waitForSelector('.logo svg')
  await status(page, 'Saved')
  const film = await saved(id)
  assert.equal(film.logo.paths.length, 2, 'the white sheet is left out')
  assert.deepEqual(film.logo.paths.map(p => p.cut), [false, true], 'white on a colour is a hole')
  assert.deepEqual(film.logo.box.map(Math.round), [8, 3, 43])
  assert.equal(await page.evaluate(() => window.hacked), undefined)
  assert.match(film.shots[0].props.image, /^[0-9a-f]{32}\.png$/)

  await page.click('text=Get the video')
  await page.click('dialog >> role=radio[name="720p"]')
  await page.click('dialog >> role=radio[name="Draft"]')
  const zip = page.waitForEvent('download')
  await page.click('text=The code, as a zip')
  await (await zip).saveAs(path.join(dir, 'film.zip'))
  await page.click('text=Make the video')
  const video = page.waitForEvent('download')
  await page.click('text=Download the video', { timeout: 100000 })
  const file = await video
  assert.equal(file.suggestedFilename(), 'small-film-wide-90p.mp4')
  await file.saveAs(path.join(dir, 'film.mp4'))
  const bytes = fs.readFileSync(path.join(dir, 'film.mp4'))
  assert.equal(bytes.toString('latin1', 4, 8), 'ftyp')
  assert.deepEqual(problems, [])

  // the project draws with the command line, as the README in it says
  const python = spawnSync('python3', ['-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; z.extractall(sys.argv[2])', path.join(dir, 'film.zip'), path.join(dir, 'film')], { encoding: 'utf8' })
  assert.equal(python.status, 0, python.stderr)
  assert.deepEqual(fs.readdirSync(path.join(dir, 'film')).sort(), ['.gitignore', 'README.md', 'document.mjs', 'film.mjs', 'out', 'pictures', 'score.mjs'])
  const still = spawnSync(process.execPath, [new URL('../bin/liquid.mjs', import.meta.url).pathname, 'stills', '0.9', '--project', path.join(dir, 'film'), '--res', '90', '--samples', '1', '--format', 'wide'], { encoding: 'utf8' })
  assert.equal(still.status, 0, still.stderr)
  assert.ok(fs.readdirSync(path.join(dir, 'film', 'out'), { recursive: true }).some(f => String(f).endsWith('.png')))
})

test('with a password and a key, you sign in and describe a film', { skip }, async t => {
  const briefs = [], { visit, problems } = await open(t, { isPublic: true, host: '127.0.0.1', password: 'open sesame', draft: async brief => { briefs.push(brief); return normalize(TEMPLATES[2].film) } }), page = await visit()
  await page.fill('#password', 'wrong')
  await page.click('text=Sign in')
  await page.waitForFunction(() => /not right/.test(document.querySelector('.problem').textContent))
  await page.fill('#password', 'open sesame')
  await page.click('text=Sign in')
  await page.fill('.brief textarea', 'A kettle that sings')
  await page.click('text=Write the film')
  await page.waitForSelector('.clip')
  assert.deepEqual(briefs, ['A kettle that sings'])
  assert.equal((await clips(page)).length, TEMPLATES[2].film.shots.length)
  await page.click('.top >> text=Films')
  await page.waitForSelector('.mine .tile')
  await page.click('.mine .tile .icon')
  await page.click('text=Delete the film')
  await page.waitForFunction(() => document.querySelector('.mine').hidden)
  await page.click('text=Sign out')
  await page.waitForSelector('#password')
  assert.deepEqual(problems, [])
})

test('nothing is lost when the server goes away, a question is waved off or you go back', { skip }, async t => {
  const { visit, problems, context, ids: [id], saved } = await open(t, { films: [SMALL] }), page = await visit(`#/film/${id}`)
  await page.waitForSelector('.clip')
  // the server cannot be reached, and then it can
  await context.route('**/api/films/*', route => (route.request().method() === 'PUT' ? route.abort() : route.continue()))
  await page.fill('.top .title', 'Written offline')
  await page.waitForFunction(() => /Not saved/.test(document.querySelector('.status').textContent), null, { timeout: 15000 })
  await context.unroute('**/api/films/*')
  await page.click('.status >> text=Try again')
  await status(page, 'Saved')
  assert.equal((await saved(id)).title, 'Written offline')
  // the focus stays on the button that moved the shot
  await page.focus('.about [aria-label="Move this shot later"]')
  await page.keyboard.press('Enter')
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Move this shot later')
  await status(page, 'Saved')
  // someone else saves it, and the question about that cannot be skipped
  const other = await visit(`#/film/${id}`)
  await other.waitForSelector('.clip')
  await other.fill('.top .title', 'Theirs')
  await status(other, 'Saved')
  await page.fill('.top .title', 'Mine')
  await page.waitForSelector('dialog')
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape')
  await page.click('dialog >> text=Keep mine', { timeout: 15000 })
  await status(page, 'Saved')
  assert.equal((await saved(id)).title, 'Mine')
  // going back with a window open takes the window away too
  await page.click('text=Get the video')
  await page.evaluate(() => { location.hash = '#/' })
  await page.waitForSelector('.home')
  await page.waitForFunction(() => !document.querySelector('dialog'), null, { timeout: 5000 })
  assert.deepEqual(problems.filter(p => !/ERR_FAILED/.test(p)), [])
})

test('logos come in as they look: hidden layers stay out, symbols keep their place, gradients and lines count', { skip }, async t => {
  const { visit, ids: [id] } = await open(t, { films: [SMALL] }), page = await visit(`#/film/${id}`), read = text => page.evaluate(text => import('/framework/studio/svg.mjs').then(m => m.readSvg(text)).catch(e => e.message), text)
  const svg = (inner, more = 'viewBox="0 0 100 100"') => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ${more}>${inner}</svg>`
  const [hidden, symbol, rich, words, photo, none] = await Promise.all([
    svg('<g style="display:none"><rect width="100" height="100"/></g><g opacity="0"><rect width="90" height="90"/></g><circle cx="50" cy="50" r="10"/>'),
    svg('<symbol id="s" viewBox="0 0 10 10"><rect width="10" height="10"/></symbol><use xlink:href="#s" x="20" y="30" width="50" height="50"/>'),
    svg('<defs><linearGradient id="g"><stop stop-color="red"/></linearGradient></defs><path d="M0 0H40V40H0Z" fill="url(#g)"/><line x1="0" y1="60" x2="40" y2="60" stroke="#000" stroke-width="4"/>', ''),
    svg('<text x="1" y="20">Acme</text>'), svg('<image href="a.png" width="9" height="9"/>'), 'not a drawing',
  ].map(read))
  assert.equal(hidden.paths.length, 1)
  assert.deepEqual(hidden.box.map(Math.round), [39, 39, 22])
  assert.deepEqual(symbol.box.map(Math.round), [18, 28, 54], 'a 10 unit symbol shown 50 wide at 20, 30')
  assert.deepEqual(rich.paths.map(p => [p.fill, p.stroke, p.cut]), [[true, false, false], [false, true, false]])
  assert.match(words, /outlines/)
  assert.match(photo, /vector/)
  assert.match(none, /not an SVG/)
})

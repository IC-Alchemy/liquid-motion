// Starts the studio: signs in if it has to, then shows the first page or the film in the address.
import { h, toast } from './dom.mjs'
import { api, whenSignedOut } from './api.mjs'
import { createStills, hasWebGL } from './stage.mjs'
import { openHome } from './home.mjs'
import { openEditor } from './editor.mjs'

const root = document.getElementById('app')
let page = null, stills = null, session = null, shown = null, going = Promise.resolve()

function signIn() {
  const field = h('input', { type: 'password', autocomplete: 'current-password', id: 'password', required: true }), note = h('p.problem', { role: 'alert' }), go = h('button.main', { type: 'submit' }, 'Sign in')
  root.replaceChildren(h('main.signin', h('form', { onsubmit: async e => {
    e.preventDefault()
    go.disabled = true
    note.textContent = ''
    try { await api.login(field.value); location.reload() } catch (e) { note.textContent = e.message; go.disabled = false; field.select() }
  } }, h('h1', 'Liquid Studio'), h('label', { for: 'password' }, 'Password'), field, go, note)))
  field.focus()
}
const message = (title, text) => root.replaceChildren(h('main.signin', h('div', h('h1', title), h('p', text), h('a.main', { href: '#/' }, 'Go to your films'))))

async function route() {
  const id = /^#\/film\/([\w-]{12})$/.exec(location.hash)?.[1] || null
  if (page && id === shown) return
  if (page && !(await page.close())) { history.replaceState(null, '', `#/film/${shown}`); return }
  page = null
  shown = id
  scrollTo(0, 0)
  if (!id) { document.title = 'Liquid Studio'; page = openHome(root, { session, stills, open: id => { location.hash = `#/film/${id}` }, signOut: async () => { await api.logout(); location.reload() } }); return }
  try {
    const { film, rev } = await api.film(id)
    document.title = `${film.title || 'Film'}, Liquid Studio`
    page = openEditor(root, { id, film, rev, stills, leave: () => { location.hash = '#/' } })
  } catch (e) {
    if (e.status === 401) return
    console.error(e)
    message(e.status === 404 ? 'There is no such film' : 'The film did not open', e.status === 404 ? 'It may have been deleted.' : e.message)
  }
}

try {
  session = await api.session()
  whenSignedOut(() => { if (page) toast('You have been signed out. Open the studio in another tab, sign in there, then come back: your film is still here.', { seconds: 30 }); else signIn() })
  if (!session.authed) signIn()
  else if (!hasWebGL()) message('This browser cannot draw the films', 'The studio needs WebGL2 and a graphics card. Use a recent Chrome, Edge, Firefox or Safari, and turn on hardware acceleration in its settings.')
  else {
    stills = createStills()
    addEventListener('hashchange', () => { going = going.then(route, route) })
    await route()
  }
} catch (e) { console.error(e); message('The studio did not start', e.message) }

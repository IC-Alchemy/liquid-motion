// Single source of truth for time. The picture (film.mjs) and the sound (music.py, through score.json) both read this.
export const FORMATS = ['wide', 'vertical']
export const FPS = 60, BPM = 120, BEAT = 0.5, DURATION = 47
export const GOAL = 'Build a pour-over timer'

export const AGENTS = [
  { id: 'lead', name: 'Lead', color: '#B48CFF', note: 0 },
  { id: 'res', name: 'Researcher', color: '#4FB3FF', note: 2, task: 'Find the brew ratio' },
  { id: 'des', name: 'Designer', color: '#FFC94D', note: 4, task: 'Draw the dial' },
  { id: 'bld', name: 'Builder', color: '#FF7B6B', note: 5, task: 'Code the timer' },
  { id: 'rev', name: 'Reviewer', color: '#4FE0EC', note: 7, task: 'Check every step' },
]

export const T = {
  pinch: 1.5, land: 2, words1: 2.5, lens: [3.2, 5.4], pill: 6, type: 6.5, send: 10, gather: 10.25, hush: 11.5,
  burst: 12, names: 14, split: 16, talk: 20, budget: 24, pause: 26, resume: 27.5, phone: 28, absorb: 29, open: 30,
  icons: 32, own: 36, inhale: 39, logo: 40, tag: 42, soon: 43, last: 45, out: 45.9,
}

// One key per 16th note, resting on the spaces.
export const KEYS = [...GOAL].map((ch, i) => ({ t: T.type + i * 0.125, ch }))

// The lead hands out four tasks, one per beat.
export const TASKS = [1, 2, 3, 4].map((to, i) => ({ from: 0, to, land: 17 + i * 0.5, dur: 0.9 }))

// Every message that lands plays its receiver's note. [from, to, land, words]
export const TALK = [
  [1, 2, 20.5, '18 g in, 300 g out'], [2, 3, 20.75], [3, 4, 21.0], [4, 1, 21.25],
  [2, 3, 21.5, 'Fill the ring as it pours'], [1, 0, 21.75], [0, 4, 22.0], [3, 2, 22.25],
  [4, 3, 22.5, 'Step 2 ends too early'], [2, 1, 22.75], [3, 0, 23.0], [1, 2, 23.25],
  [3, 4, 23.5, 'Fixed. Look again?'], [0, 1, 23.75], [4, 0, 24.0],
  [1, 3, 24.5], [2, 4, 24.75], [0, 2, 25.0], [3, 1, 25.25], [4, 2, 25.5], [1, 0, 25.75], [0, 3, 26.0],
  // in the air when everything stops (world time; heard 1.5 s later)
  [2, 1, 26.25], [3, 4, 26.5], [4, 0, 26.75], [1, 2, 27.0],
].map(([from, to, land, say]) => ({ from, to, land, dur: 0.95, say }))

// The pause stops world time and gives it back after T.resume.
export const HOLD = T.resume - T.pause
export function world(t) {
  if (t < T.pause) return t
  if (t < T.resume) return T.pause + 0.05 * (1 - Math.exp(-(t - T.pause) * 14))
  const u = t - T.resume
  return T.pause + 0.05 + u - 0.05 * (1 - Math.exp(-u * 3))
}
export const real = w => (w <= T.pause ? w : w + HOLD)

// Agents leave for the phone in this order; the lead closes.
export const ABSORB = [1, 2, 3, 4, 0].map((who, i) => ({ who, t: T.absorb + i * 0.25 }))

export const ICONS = [
  // symbol, word, stage, and the two tones of glass cast against it
  ['Chat', 'Chat', '#B48CFF', '#FFE08A', '#FF9A3D'], ['Search', 'Web search', '#4FB3FF', '#FFB0A3', '#FF5F7A'], ['Sandbox', 'Linux sandbox', '#64F5D4', '#8F7BFF', '#5C3BE0'], ['File', 'Your files', '#FFC94D', '#6FA8FF', '#5C5CFF'],
  ['Repository', 'GitHub', '#FF7B6B', '#7DF0F5', '#2FA8E8'], ['Conversation', 'Compare replies', '#4FE0EC', '#FF9AD0', '#E85BE0'], ['Mic', 'Voice', '#FF8AC4', '#8C9BFF', '#5C3BE0'], ['MiniApps', 'Mini apps', '#FF9A3D', '#C6A2FF', '#7B4DFF'],
].map(([icon, word, color, glass, glass2], i) => ({ icon, word, color, glass, glass2, t: T.icons + i * 0.5 }))

export const OWN = [
  { icon: 'Key', a: 'Your own key.', b: 'OpenRouter, OpenAI or both', t: 36, color: '#FFC94D', color2: '#FF9A3D' },
  { icon: 'Phone', a: 'Your own phone.', b: 'No swarm server in between', t: 37, color: '#65DBFF', color2: '#5C78FF' },
  { icon: 'Check', a: 'No subscription.', b: 'Free to start. Pro is one purchase.', t: 38, color: '#A8ECCF', color2: '#26D987' },
]

// what music.py needs beyond the exports above: when each message is heard, which the pause shifts
export const toJSON = () => ({ TALK: TALK.map(m => ({ ...m, heard: real(m.land) })) })

// Every time in the film, in one place. film.mjs (picture) and music.py (sound) both read it, so they cannot drift apart.
// Change a time here and both follow. Exports that are data reach music.py through score.json.

export const FPS = 60, BPM = 120, DURATION = 12
export const FORMATS = ['wide', 'vertical'] // also: square, feed

// At 120 BPM a beat is half a second and a bar is two. Put the big moments on bars.
export const T = { land: 2, title: 2.25, titleOut: 5.4, burst: 6, show: 7, name: 10, end: 11.6 }

// One icon a beat. icon is a name from SYMBOLS, and colour and colour2 are the two tones of its glass.
export const SHOW = [
  { icon: 'Chat', word: 'Say it', stage: '#B48CFF', color: '#FFE08A', color2: '#FF9A3D' },
  { icon: 'Search', word: 'Find it', stage: '#4FB3FF', color: '#FFB0A3', color2: '#FF5F7A' },
  { icon: 'Play', word: 'Play it', stage: '#64F5D4', color: '#8F7BFF', color2: '#5C3BE0' },
  { icon: 'Heart', word: 'Love it', stage: '#FFC94D', color: '#FF8AC4', color2: '#E8457A' },
].map((item, i) => ({ ...item, t: T.show + i * 0.75 }))

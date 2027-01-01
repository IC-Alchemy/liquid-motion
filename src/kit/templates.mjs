// Finished films to start from. Change the words and it is yours.
const shot = (type, beats, props = {}) => ({ type, beats, props })

export const TEMPLATES = [
  {
    id: 'app', name: 'App launch', about: 'A whole story: the idea, the team at work, the result in a phone, what it does, your name', still: 24.5,
    film: {
      title: 'App launch', bpm: 120, mood: 'bright', font: 'Rubik', formats: ['wide', 'vertical'],
      colors: { background: '#0B0D12', accents: ['#65DBFF', '#B48CFF', '#FFC94D', '#FF7B6B', '#4FE0AC'] },
      shots: [
        shot('drop', 12, { small: 'It starts with', headline: 'one goal.' }),
        shot('prompt', 12, { text: 'Build a pour-over timer', hint: 'Message the agent' }),
        shot('burst', 8, { headline: 'A whole swarm.', items: [{ name: 'Lead' }, { name: 'Researcher', color: '#4FB3FF' }, { name: 'Designer', color: '#FFC94D' }, { name: 'Builder', color: '#FF7B6B' }, { name: 'Reviewer', color: '#4FE0EC' }].map((x, i) => (i ? x : { ...x, color: '#B48CFF' })) }),
        shot('talk', 14, { headline: 'They talk\nit through.', items: [{ name: 'Lead', color: '#B48CFF' }, { name: 'Researcher', color: '#4FB3FF' }, { name: 'Designer', color: '#FFC94D' }, { name: 'Builder', color: '#FF7B6B' }, { name: 'Reviewer', color: '#4FE0EC' }], says: [{ who: 2, text: '18 g in, 300 g out' }, { who: 3, text: 'Fill the ring as it pours' }, { who: 5, text: 'Step 2 ends too early' }, { who: 4, text: 'Fixed. Look again?' }] }),
        shot('freeze', 10, { items: [{ color: '#B48CFF' }, { color: '#4FB3FF' }, { color: '#FFC94D' }, { color: '#FF7B6B' }, { color: '#4FE0EC' }] }),
        shot('phone', 8, { headline: 'One result.', headline2: 'Yours to open.' }),
        shot('icons', 10, { pace: '1', items: [['Chat', 'Chat', '#B48CFF'], ['Search', 'Web search', '#4FB3FF'], ['Terminal', 'Linux sandbox', '#64F5D4'], ['File', 'Your files', '#FFC94D'], ['Branch', 'GitHub', '#FF7B6B'], ['Replies', 'Compare replies', '#4FE0EC'], ['Mic', 'Voice', '#FF8AC4'], ['Apps', 'Mini apps', '#FF9A3D']].map(([icon, word, color]) => ({ icon, word, color })) }),
        shot('facts', 7, { items: [{ icon: 'Key', big: 'Your own key.', small: 'OpenRouter, OpenAI or both', color: '#FFC94D' }, { icon: 'Phone', big: 'Your own phone.', small: 'No server in between', color: '#65DBFF' }, { icon: 'Check', big: 'No subscription.', small: 'Free to start. Pro is one purchase.', color: '#A8ECCF' }] }),
        shot('logo', 14, { name: 'Your app', tagline: 'One goal. A whole swarm.', call: 'Coming soon to Android' }),
      ],
    },
  },
  {
    id: 'hardware', name: 'Hardware reveal', about: 'For a thing you can hold: numbers, parts and photos', still: 12.6,
    film: {
      title: 'Hardware reveal', bpm: 126, mood: 'drive', font: 'Space Grotesk', formats: ['wide', 'vertical'],
      colors: { background: '#140C0A', accents: ['#FF8A3D', '#FF5470', '#FFD166', '#F7A6C4', '#8FD6C8'] },
      shots: [
        shot('words', 8, { lines: 'Hands on.\nScreens off.\nTurn it up.', pace: '2' }),
        shot('burst', 8, { headline: 'Meet the\nlittle synth.', items: [{ name: 'Warm' }, { name: 'Small' }, { name: 'Loud' }, { name: 'Open' }, { name: 'Yours' }] }),
        shot('number', 8, { value: 16, after: '', label: 'voices, all at once' }),
        shot('picture', 8, { headline: 'Every knob does one thing.', small: 'No menus to dig through' }),
        shot('icons', 8, { pace: '1', items: [{ icon: 'Knob', word: 'Twelve knobs' }, { icon: 'Keyboard', word: 'MIDI in' }, { icon: 'Wave', word: 'Four engines' }, { icon: 'Battery', word: 'Runs all day' }, { icon: 'Plug', word: 'USB-C' }, { icon: 'Code', word: 'Hack the code' }] }),
        shot('facts', 7, { items: [{ icon: 'Tools', big: 'Build it yourself.', small: 'Or buy it ready to play' }, { icon: 'Chip', big: 'Open hardware.', small: 'Schematics included' }, { icon: 'Headphones', big: 'Plug in and play.', small: 'Headphone and line out' }] }),
        shot('logo', 14, { name: 'Your synth', tagline: 'Small box. Big weather.', call: 'First batch ships soon' }),
      ],
    },
  },
  {
    id: 'teaser', name: 'Ten-second teaser', about: 'One thought, one burst, your name', still: 7.4,
    film: {
      title: 'Ten-second teaser', bpm: 112, mood: 'deep', font: 'Unbounded', formats: ['vertical', 'wide', 'square'],
      colors: { background: '#0D0817', accents: ['#FF6AD5', '#8C7BFF', '#3CE0E6', '#FFB347', '#C4F54A'] },
      shots: [shot('words', 6, { lines: 'Not yet.\nAlmost.', pace: '2' }), shot('burst', 6, { headline: 'Now.', items: [{}, {}, {}, {}, {}] }), shot('logo', 10, { name: 'Your name', tagline: 'It was worth the wait', call: '' })],
    },
  },
  {
    id: 'feature', name: 'New feature', about: 'Bright and quick, for an update or a release', still: 15.75,
    film: {
      title: 'New feature', bpm: 120, mood: 'bright', font: 'Bricolage Grotesque', formats: ['wide', 'square', 'vertical'],
      colors: { background: '#D9CCFF', accents: ['#6A4DFF', '#FF6B8B', '#FF9F43', '#1FA8A0', '#3D7BFF'] },
      shots: [
        shot('drop', 10, { small: 'You asked for', headline: 'one thing.' }),
        shot('prompt', 10, { text: 'Shared folders, please', hint: 'What do you need?', headline: '', icon: 'Send' }),
        shot('phone', 8, { headline: 'So we made it.', headline2: 'Shared folders.', title: 'Shared', rows: 'Holiday photos\nBand practice\nRecipes\nThe big move' }),
        shot('facts', 8, { items: [{ icon: 'People', big: 'Share with anyone.', small: 'No account needed' }, { icon: 'Lock', big: 'Stay in charge.', small: 'Take it back any time' }, { icon: 'Bolt', big: 'Out today.', small: 'Update and it is there' }] }),
        shot('logo', 12, { name: 'Your app', tagline: 'Better together', call: 'Update now' }),
      ],
    },
  },
  {
    id: 'numbers', name: 'Year in numbers', about: 'Results people will remember, slow and warm', still: 10.3,
    film: {
      title: 'Year in numbers', bpm: 92, mood: 'dream', font: 'Fraunces', formats: ['wide', 'feed', 'vertical'],
      colors: { background: '#08120E', accents: ['#7BE495', '#D6F36B', '#3FB8AF', '#FFB86B', '#A0B4FF'] },
      shots: [
        shot('drop', 10, { small: 'It was quite', headline: 'a year.' }), shot('number', 8, { value: 48210, label: 'cups poured' }), shot('number', 8, { value: 96, after: '%', label: 'came back for another' }),
        shot('talk', 10, { headline: 'You told us\nwhat mattered.', items: [{}, {}, {}, {}, {}], says: [{ who: 2, text: 'Open earlier' }, { who: 4, text: 'More oat milk' }, { who: 3, text: 'Keep the cat' }] }), shot('logo', 12, { name: 'Your place', tagline: 'Thank you for all of it', call: 'See you next year' }),
      ],
    },
  },
]

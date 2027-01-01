/** Type for films. Each family has 400 and 700. Rubik is one file per weight; the others split off the accented letters. */
export const FONTS = {
  Rubik: { about: 'Soft and friendly' },
  'Bricolage Grotesque': { file: 'bricolage-grotesque', about: 'Lively, a little odd' },
  'Space Grotesk': { file: 'space-grotesk', about: 'Technical' },
  Unbounded: { file: 'unbounded', about: 'Wide and loud' },
  Fraunces: { file: 'fraunces', about: 'Warm serif' },
}
const LATIN = 'U+20-7E, U+A0-FF, U+131, U+152-153, U+1FA-1FB, U+22A-22D, U+2BC, U+2C6, U+2DA, U+2DC, U+300-304, U+308, U+327, U+1E08-1E09, U+1E2E-1E2F, U+1E4C-1E4F, U+1EA4-1EA7, U+1EAA-1EAB, U+1EBE-1EC1, U+1EC4-1EC5, U+1ED0-1ED3, U+1ED6-1ED7, U+2013-2014, U+2018-201A, U+201C-201E, U+2022, U+2026, U+2032-2033, U+2039-203A, U+2044, U+20AC, U+2122, U+2212, U+2215'
const EXTENDED = 'U+20, U+A0, U+100-130, U+132-148, U+14A-151, U+154-17E, U+18F, U+192, U+1A0-1A1, U+1AF-1B0, U+1C4-1CC, U+1D9-1DA, U+1E6-1E7, U+1EA-1EB, U+1FA-21B, U+22A-22D, U+230-233, U+237, U+259, U+2B9-2BA, U+2BC, U+2C7, U+2DD, U+300-301, U+303-304, U+306-308, U+30B-30C, U+30F, U+311, U+31B, U+326, U+328, U+32E, U+331, U+1E08-1E09, U+1E0C-1E0F, U+1E14-1E17, U+1E1C-1E1D, U+1E20-1E21, U+1E24-1E25, U+1E2A-1E2B, U+1E2E-1E2F, U+1E36-1E37, U+1E3A-1E3B, U+1E42-1E43, U+1E46-1E49, U+1E4C-1E53, U+1E5A-1E5B, U+1E5E-1E5F, U+1E62-1E65, U+1E6C-1E6F, U+1E78-1E7B, U+1E80-1E85, U+1E92-1E93, U+1E97, U+1E9E, U+1EF2-1EF9, U+2020, U+20A1, U+20A3-20A4, U+20A6-20A7, U+20A9, U+20AB, U+20AD, U+20B1-20B2, U+20B5, U+20B9-20BA, U+20BC-20BD'

/** Load a family into the page. Quick when it is there already. */
export async function loadFont(name, base = new URL('../../fonts/', import.meta.url)) {
  const faces = []
  for (const weight of [400, 700]) {
    const { file } = FONTS[name]
    if (!file) faces.push([weight, `Rubik-${weight === 400 ? 'Regular' : 'Bold'}.ttf`, 'U+0-10FFFF'])
    else faces.push([weight, `${file}-latin-${weight}-normal.woff2`, LATIN], [weight, `${file}-latin-ext-${weight}-normal.woff2`, EXTENDED])
  }
  const set = globalThis.document?.fonts ?? globalThis.fonts, have = new Set([...set].map(f => f.liquid))
  await Promise.all(faces.filter(f => !have.has(name + f[1])).map(async ([weight, file, unicodeRange]) => {
    const face = new FontFace(name, `url("${new URL(file, base)}")`, { weight: String(weight), unicodeRange })
    face.liquid = name + file
    set.add(await face.load())
  }))
}

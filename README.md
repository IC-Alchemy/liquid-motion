# liquid-motion

Make motion graphics films in code: ray-marched liquid glass, kinetic type, icons that melt into each other, a phone with a live screen, and a synthesised soundtrack. Picture and sound read one timeline, so they stay in sync. One film renders in several formats, each staged for its shape.

It started as the Swarmory launch film, which is included as the large example.

## Start a film

You need Node.js 22 or later, ffmpeg, Chrome, Edge or Chromium, and a GPU. The sound needs Python 3.11 or later.

```sh
npm link                                  # once, in this folder: adds the `liquid` command
pip install -r audio/requirements.txt     # once, for the sound
liquid new my-film
cd my-film
liquid dev                                # live preview; reloads when you save
liquid build                              # makes the sound, renders, encodes: out/my-film-wide.mp4, …
```

Without `npm link`, use `node path/to/liquid-motion/bin/liquid.mjs` in place of `liquid`.

| Command | What it does |
|---|---|
| `liquid new <folder>` | Copies the starter film. `--example` copies the Swarmory film instead. |
| `liquid dev` | Live preview with a scrubber. Space plays, arrow keys step a frame, Shift steps a second. |
| `liquid serve` | The same preview for a web host: open to the network, at `--port`, `PORT` or 3000, without live reload. |
| `liquid stills 1,2.5` | Draws single frames to `out/stills/`. |
| `liquid sheet` | Draws the whole film on one contact sheet. Give times to choose the frames. |
| `liquid audio` | Runs `music.py` and prints the loudness of each section. |
| `liquid render` | Renders and encodes, with the sound if `out/music.wav` exists. |
| `liquid clean` | Deletes the finished parts that let a render resume. |

`liquid render --mb 30` encodes to just under 30 MB. `--samples` sets smoothness against speed (8 by default). `liquid --help` lists every option.

Rendering is slow on purpose: each pixel is traced several times. Expect somewhere around half a second to a second per 1080p frame on integrated graphics. An interrupted render picks up where it stopped. A change to the film or the framework starts it afresh.

## Put a film online with Coolify

The `Dockerfile` serves the live preview of one film, sound included. The server needs no GPU because each visitor's browser draws the film, so visitors need WebGL2 and a reasonable GPU. It does not render videos.

1. Add this repository as an application and choose the **Dockerfile** build pack.
2. Set **Ports Exposes** to `3000`.
3. Turn the dashboard **Healthcheck** off to use the one in the `Dockerfile`, or point it at `/info`.
4. Add your domain and deploy.

It shows `examples/swarmory`. For your own film, commit its folder and add the variable `FILM`, such as `films/my-film`, available during build. Then deploy again.

Visitors can download everything in the film's folder except hidden files, so keep private files out of it.

To try it without Coolify: `docker build -t film . && docker run -p 3000:3000 film`

## A film is three files

**`score.mjs`** holds every time, word and colour. It exports `FPS`, `DURATION`, optionally `FORMATS`, and any data you like. Keep it free of imports.

**`film.mjs`** says what is on screen. `setup(stage)` runs once per format and returns two functions of time:

```js
import { defineFilm, hex, spring, ring } from 'liquid-motion'
import { FPS, DURATION, T } from './score.mjs'

function setup({ portrait, VW, VH, type }) {
  return {
    scene(t, s) {                                    // the 3D world
      s.drop([0, ring(t - T.land), 0], spring(t - T.land), hex('#65DBFF'))
      s.ripple(0, 0, T.land)
    },
    paint(t, s, layers) {                            // flat drawing
      type.line(layers.begin('type'), 'Hello.', 0, 0, { t, in: T.land, size: 300 })
    },
  }
}
export default defineFilm({ fps: FPS, duration: DURATION, setup })
```

**`music.py`** places sounds at the same times, with the toolkit in `audio/liquid_audio.py`.

Both functions must depend on `t` alone. Use `hash(i, seed)` instead of `Math.random()`, and keep nothing between frames.

### The scene

The stage is about 8 units across its short side, with `0, 0, 0` in the middle and +z towards you.

| Call | What you get |
|---|---|
| `s.drop(pos, radius, color, { tail, tailRadius, density })` | A drop. A tail makes it a teardrop, a thread or a trail. Near drops flow together. |
| `s.symbol(name, { from, morph, pos, scale, color, color2, rot })` | An icon cast in glass, or one melting into another. |
| `s.pill({ pos, width, height, color })` | A glass pill whose face is the `pill` layer. |
| `s.device({ pos, rot, scale })` | A phone whose screen is the `screen` layer. |
| `s.stage(from, to, { x, y, radius, dots })` | Backdrop colours and the wipe between them. Takes `linear(hex('#…'))`. |
| `s.ripple(x, y, at, strength)`, `s.flash(at, strength)` | Light on a hit. |
| `s.orbit({ yaw, pitch, distance, target, blur })` | The camera. `s.cam` has everything. |
| `s.project(pos)` | Where a point lands on the HUD, for labels. |

Set `s.k` (how readily drops merge), `s.wob` (wobble), `s.clear`, `s.lit`, `s.glow`, `s.env` and `s.fx` (bloom, vignette, colour fringing, fade) to change the look. `src/scene.mjs` explains each one.

Motion blur pairs drops by their order. Add the same drops in the same order on every frame of a shot, with radius 0 for one that is not there yet.

### The layers

`layers.begin(name)` returns a normal 2D canvas context:

- `type` is behind the liquid, which refracts it. `0, 0` is the centre.
- `hud` is in front of everything. `0, 0` is the top left.
- `pill` is 1920×280 and `screen` is 804×1824.

Sizes are in design pixels, with 1080 on the short side at every resolution. For a layer that rarely changes, pass a key: `layers.begin('hud', word)` returns `null` while the key stays the same, and the old drawing is kept.

### Icons and fonts

Built in: Drop, Check, Play, Heart, Chat, Search, Send, Mic, Key and Phone. Your own are SVG path data:

```js
symbols: { Drop: SYMBOLS.Drop, Logo: { fill: 'M3 4 …', box: [0, 0, 100] } }   // box is the square to use: x, y, size
```

Rubik is always loaded. Add others with `fonts: [{ family, weight, src: 'fonts/Mine.ttf' }]`, and use `stage.makeType('Mine')` for animated type in that font.

### Speed

- `uses: { pill: false, phone: false, symbol: false }` leaves out what the film never shows. Shaders compile and run faster.
- `samples: (t, n) => (t > 26 && t < 28 ? n * 2 : n)` spends more only on a shot that looks noisy. Shallow focus shows noise first.
- `--browsers 2` renders two parts at once. It helps only when the GPU has room.

## How it works

`liquid render` cuts the film into 4-second parts and hands them to a headless browser. For each frame the page builds the scene as the shutter opens and as it closes, and the shader spreads its samples across that time, the lens and the pixel. Motion blur, depth of field and smooth edges all come from the same samples. Frames go to ffmpeg as raw pixels. Each part is checked for its frame count before it is kept, and a browser that crashes or stalls is replaced.

```
bin/, cli/      the command line: local server, browser, render queue, ffmpeg
page/           the page that renders, and the live preview
src/            the framework that films import
audio/          the sound toolkit
templates/      what `liquid new` copies
examples/       the Swarmory film
test/           npm test, and npm run test:audio
```

Settings by environment variable: `LIQUID_CHROME` (browser program), `LIQUID_PYTHON`, `LIQUID_ANGLE` (graphics backend), `LUFS` (loudness, −14 by default).

Developed on Windows with an AMD Radeon 680M. macOS and Linux are supported in the code but have not been tried.

## Notes for coding agents

To make a film, run `liquid new`, then edit its three files. Do not edit `src/` for one film's sake.

- **Look at frames.** `liquid sheet` first, then `liquid stills` around every cut and in every format. Check for text over text, drops that merge by accident, and noise in soft edges.
- **You cannot hear the sound.** Check the loudness and the section levels that `liquid audio` prints, and say that it was measured, not listened to.
- **Keep every time in `score.mjs`.** Never type the same time into both `film.mjs` and `music.py`.
- **Pure functions of `t`.** No `Math.random`, `Date` or state between frames. Use `hash`.
- **Be honest on screen.** Simulated app activity has to be labelled as simulated. Claims need to be true of the product.
- A full render takes long. Run it in the background. It resumes if it is interrupted.
- The scene shader lives in `src/shaders.mjs`. After a change, compare stills of `examples/swarmory` from before and after.
- Run `npm test` and `npm run test:audio` after changing the framework.

## Fonts

Rubik is under the SIL Open Font License 1.1, as stated inside the font files. Roboto, used by the example, is under the Apache License 2.0.

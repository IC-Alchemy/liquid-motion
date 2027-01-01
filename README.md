# liquid-motion

Make motion graphics films out of liquid glass: drops that split, merge and carry icons, large type, a phone with your screenshot, and music composed from the cut. Picture and sound read one timeline, so they stay in sync. One film works wide, vertical, square and as a feed post, each staged for its shape.

There are two ways to make one:

- **Liquid Studio**, in your browser. Copy a finished film, or start blank. Change the words, shots, colours and music, and download an MP4.
- **Code**, for anything the studio cannot do. It started as the Swarmory launch film, which is included as the large example.

## Liquid Studio

```sh
npm install
node bin/liquid.mjs studio      # then open http://127.0.0.1:4400
```

You need Node.js 22 or later, and a browser with WebGL2 and a graphics card. Films are kept in `~/.liquid-motion`, or in the folder given with `--data`.

- **Shots.** There are twelve kinds. Drag them along the strip to reorder them, and pull an edge to change a length. Shots always last whole beats, and each pours into the next.
- **Whole film.** Colours, letters, mood and tempo belong to the film, and every shot follows them. Your logo goes in as an SVG and is cast in glass.
- **Music.** It is composed again whenever the shots change, in one of four moods.
- **Getting the video.** Your browser draws and encodes it, so nothing is uploaded, and the tab has to stay open. Use Chrome or Edge on Windows or a Mac: a browser without an AAC encoder (Chrome on Linux, for one) makes Opus sound, which QuickTime does not play. The page tells you when that happens.
- **Getting the code.** The zip is a liquid-motion project: `liquid dev` and `liquid render` work on it, and you can rewrite any part by hand.
- **First drafts by AI.** Set `OPENROUTER_API_KEY` or `ANTHROPIC_API_KEY` where the studio runs, and the first page takes a description and returns a complete film to edit. Each draft is a paid request, and the description is all it sends of yours. With OpenRouter, `OPENROUTER_MODEL` chooses the model by its ID there, and `anthropic/claude-opus-5.6` is used without it. If both keys are set, OpenRouter is used.

### Put the studio online with Coolify

1. Add this repository as an application and choose the **Dockerfile** build pack.
2. Set **Ports Exposes** to `3000`.
3. Under **Persistent Storage**, add a volume mounted at `/data`. Without it, every deploy deletes the films.
4. Add the variable `LIQUID_PASSWORD`. Without it the studio makes a password and prints it in the log.
5. To have films drafted by AI, add `OPENROUTER_API_KEY` or `ANTHROPIC_API_KEY`.
6. Turn the dashboard **Healthcheck** off to use the one in the `Dockerfile`, or point it at `/healthz`.
7. Add your domain **with https** and deploy. Browsers only encode video on https pages (and on localhost).

There is one password and one shared set of films, so give it only to people you would share all of them with. The server needs no GPU and little memory: everything is drawn by the visitor's browser.

To try it without Coolify: `docker build -t studio . && docker run -p 3000:3000 -v liquid:/data -e LIQUID_PASSWORD=secret studio`, then open `http://localhost:3000`.

## Start a film in code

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
| `liquid studio` | Opens Liquid Studio. `--public` is for a web host. |
| `liquid dev` | Live preview with a scrubber. Space plays, arrow keys step a frame, Shift steps a second. |
| `liquid serve` | The same preview for a web host: open to the network, at `--port`, `PORT` or 3000, without live reload. |
| `liquid stills 1,2.5` | Draws single frames to `out/stills/`. |
| `liquid sheet` | Draws the whole film on one contact sheet. Give times to choose the frames. |
| `liquid audio` | Runs `music.py` and prints the loudness of each section. |
| `liquid render` | Renders and encodes, with the sound if `out/music.wav` exists. |
| `liquid clean` | Deletes the finished parts that let a render resume. |

`liquid render --mb 30` encodes to just under 30 MB. `--samples` sets smoothness against speed (8 by default). `liquid --help` lists every option.

Rendering is slow on purpose: each pixel is traced several times. Expect somewhere around half a second to a second per 1080p frame on integrated graphics. An interrupted render picks up where it stopped. A change to the film or the framework starts it afresh.

## Put one film online

`Dockerfile.film` serves the live preview of a single film, sound included, to anyone with the address. In Coolify, set **Dockerfile Location** to `/Dockerfile.film` and **Ports Exposes** to `3000`, and point the healthcheck at `/info`. It shows `examples/swarmory`. For your own film, commit its folder and add the variable `FILM`, such as `films/my-film`, available during build.

Visitors can download everything in the film's folder except hidden files, so keep private files out of it.

## A film is three files

**`score.mjs`** holds every time, word and colour. It exports `FPS`, `DURATION`, optionally `FORMATS`, and any data you like. It may import only `liquid-motion`.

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
studio/         the page of Liquid Studio
src/            the framework that films import
src/kit/        the studio's shots, icons, palettes and finished films; `liquid-motion/kit` in code
src/sound/      the sound toolkit for the browser, and the composer
audio/          the sound toolkit for music.py
templates/      what `liquid new` copies
examples/       the Swarmory film
test/           npm test, and npm run test:audio
```

Settings by environment variable: `LIQUID_DATA`, `LIQUID_PASSWORD`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` and `ANTHROPIC_API_KEY` for the studio, `LIQUID_CHROME` (browser program), `LIQUID_PYTHON`, `LIQUID_ANGLE` (graphics backend), `LUFS` (loudness, −14 by default).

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
- To add a kind of shot to the studio, copy one in `src/kit/shots/` and list it in `index.mjs`, which explains each part. The form, the AI's instructions and the tests pick it up from there.
- Run `npm test` and `npm run test:audio` after changing the framework.

## Fonts

Rubik, Bricolage Grotesque, Space Grotesk, Unbounded, Fraunces and Instrument Sans are under the SIL Open Font License 1.1. The licences are in `fonts/` or inside the font files. Roboto, used by the example, is under the Apache License 2.0.

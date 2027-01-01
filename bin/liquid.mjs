#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { UserError } from '../cli/project.mjs'
import * as commands from '../cli/commands.mjs'

const HELP = `liquid: make motion graphics films in code

  liquid new <folder>        start a film (--example copies the Swarmory film instead)
  liquid dev                 live preview in your browser (--res 540, --port)
  liquid serve               the preview for a web host: open to the network, at --port, PORT or 3000
  liquid studio              build films in your browser (--port 4400, --data); --public for a web host, with a password
  liquid stills 1,2.5        draw single frames
  liquid sheet [times]       draw a contact sheet of the whole film, or of the given times (--count, --columns)
  liquid audio               make the sound: runs music.py
  liquid render              render and encode the video, with the sound if it exists
  liquid build               audio, then render
  liquid clean               delete the finished parts that let a render resume

  --project <folder>         the film (default: this folder)
  --format wide,vertical     wide, vertical, square or feed (default: every format in score.mjs)
  --res 1080                 pixels on the short side
  --samples 8                light samples per pixel: more is smoother and slower
  --mb 30                    encode to just under this size, instead of to a quality (--crf 17)
  --browsers 1               render this many parts at once, if the GPU has room`

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130)) // so the browsers are closed too

const option = type => ({ type })
try {
  const { values, positionals: [command, argument, ...extra] } = parseArgs({ allowPositionals: true, options: { project: option('string'), format: option('string'), res: option('string'), samples: option('string'), mb: option('string'), crf: option('string'), browsers: option('string'), count: option('string'), columns: option('string'), port: option('string'), data: option('string'), public: option('boolean'), example: option('boolean'), help: option('boolean') } })
  if (extra.length) throw new UserError(`Unexpected "${extra[0]}". Separate times with commas and no spaces.`)
  if (!command || values.help || command === 'help') console.log(HELP)
  else if (command === 'new') await commands.create(argument, values)
  else if (command === 'studio') await (await import('../cli/studio.mjs')).studio(values)
  else {
    const run = { dev: p => commands.dev(p, values), serve: p => commands.host(p, values), stills: p => commands.stills(p, argument, values), sheet: p => commands.contactSheet(p, argument, values), audio: commands.audio, render: p => commands.render(p, values), build: p => commands.build(p, values), clean: commands.clean }[command]
    if (!run) throw new UserError(`There is no command "${command}".\n\n${HELP}`)
    await run(await commands.loadProject(values.project || '.'))
  }
} catch (e) {
  console.error(e instanceof UserError || e.code?.startsWith?.('ERR_PARSE_ARGS') ? e.message : e.stack || e)
  process.exitCode = 1
}

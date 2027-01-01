// Everything that is handed to ffmpeg and ffprobe.
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { UserError } from './project.mjs'
const exec = promisify(execFile)

const BT709 = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']

export async function run(tool, args) {
  try { return (await exec(tool, args, { maxBuffer: 1 << 26 })).stdout } catch (e) {
    if (e.code === 'ENOENT') throw new UserError(`${tool} was not found. Install ffmpeg and put it on the PATH.`)
    throw new Error(`${tool} failed: ${(e.stderr || e.message).trim().split('\n').slice(-6).join('\n')}`)
  }
}

/** Takes raw frames and writes one near-lossless part. */
export function partEncoder(file, W, H, fps) {
  const child = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-', '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '9', '-pix_fmt', 'yuv444p', ...BT709, '-f', 'mp4', file], { stdio: ['pipe', 'ignore', 'pipe'] })
  let errors = ''
  child.stderr.on('data', d => { errors += d })
  child.stdin.on('error', () => {}) // the exit code below says what happened
  const closed = new Promise((done, fail) => { child.on('error', fail); child.on('close', code => (code ? fail(new Error(`ffmpeg failed: ${errors.trim()}`)) : done())) })
  closed.catch(() => {})
  return {
    write: frame => (child.stdin.write(frame) ? undefined : Promise.race([new Promise(r => child.stdin.once('drain', r)), closed])),
    finish: () => { child.stdin.end(); return closed },
    abort: () => child.kill(),
  }
}

export async function probe(file) {
  const { streams, format } = JSON.parse(await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,nb_frames,duration:format=size,duration', '-of', 'json', file]))
  const video = streams.find(s => s.codec_type === 'video'), audio = streams.find(s => s.codec_type === 'audio')
  return { width: video?.width, height: video?.height, frames: +video?.nb_frames, seconds: +format.duration, bytes: +format.size, hasSound: !!audio }
}

/** Video bitrate in kbit/s that puts a film of this length under a size, sound included. */
export const bitrateFor = (megabytes, seconds, soundKbps = 0) => Math.floor((megabytes * 8000 * 0.97) / seconds - soundKbps)

/** The ffmpeg runs that turn finished parts into the file to publish: one pass at a quality, or two passes at a size. */
export function finalPasses({ list, sound, output, seconds, crf = 17, megabytes = 0, passlog }) {
  const inputs = ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, ...(sound ? ['-i', sound] : [])]
  const video = ['-map', '0:v', '-vf', 'scale=in_color_matrix=bt709:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', ...BT709]
  const soundKbps = sound ? 192 : 0
  const end = [...(sound ? ['-map', '1:a', '-c:a', 'aac', '-b:a', megabytes ? '192k' : '320k'] : []), '-t', String(seconds), '-movflags', '+faststart', output]
  if (!megabytes) return [[...inputs, ...video, '-crf', String(crf), ...end]]
  const k = bitrateFor(megabytes, seconds, soundKbps)
  if (k < 300) throw new UserError(`${megabytes} MB is too small for ${seconds} s of video. Allow more, or render at a lower --res.`)
  const rate = ['-b:v', `${k}k`, '-maxrate', `${Math.round(k * 2.6)}k`, '-bufsize', `${k * 4}k`, '-passlogfile', passlog]
  return [[...inputs, ...video, ...rate, '-pass', '1', '-an', '-f', 'null', '-'], [...inputs, ...video, ...rate, '-pass', '2', ...end]]
}

/** Put stills on one sheet, in rows. */
export async function sheet(files, output, { columns, cellWidth, cellHeight }) {
  const scale = files.map((_, i) => `[${i}]scale=${cellWidth}:${cellHeight}[c${i}]`).join(';')
  const layout = files.map((_, i) => `${(i % columns) * cellWidth}_${Math.floor(i / columns) * cellHeight}`).join('|')
  const stack = files.length > 1 ? `;${files.map((_, i) => `[c${i}]`).join('')}xstack=inputs=${files.length}:fill=black:layout=${layout}[out]` : ';[c0]null[out]'
  await run('ffmpeg', ['-y', '-v', 'error', ...files.flatMap(f => ['-i', f]), '-filter_complex', scale + stack, '-map', '[out]', '-frames:v', '1', '-update', '1', output])
}

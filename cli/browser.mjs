// Finds a Chromium browser and starts it without a window.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { UserError } from './project.mjs'

export function findBrowser() {
  if (process.env.LIQUID_CHROME) {
    if (!fs.existsSync(process.env.LIQUID_CHROME)) throw new UserError(`LIQUID_CHROME points to ${process.env.LIQUID_CHROME}, which does not exist.`)
    return process.env.LIQUID_CHROME
  }
  const home = os.homedir(), env = process.env
  const playwright = (dir, tail) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => b.slice(9) - a.slice(9)).flatMap(d => tail.map(t => path.join(dir, d, t))) : [])
  const places = {
    win32: [...playwright(path.join(env.LOCALAPPDATA || '', 'ms-playwright'), ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe']), ...[env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean).flatMap(d => [path.join(d, 'Google/Chrome/Application/chrome.exe'), path.join(d, 'Microsoft/Edge/Application/msedge.exe')])],
    darwin: [...playwright(path.join(home, 'Library/Caches/ms-playwright'), ['chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing']), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
    linux: [...playwright(path.join(home, '.cache/ms-playwright'), ['chrome-linux64/chrome', 'chrome-linux/chrome']), '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'],
  }[process.platform] || []
  const found = places.find(p => fs.existsSync(p))
  if (!found) throw new UserError('No Chrome, Edge or Chromium found. Install one, or set LIQUID_CHROME to its program file.')
  return found
}

const alive = pid => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
/** A browser profile of our own. It is kept between runs because it holds the compiled shaders; two runs never share one. */
function claimProfile() {
  for (let i = 0; ; i++) {
    const dir = path.join(os.tmpdir(), `liquid-motion-${i}`), lock = dir + '.lock'
    try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); return { dir, release: () => fs.rmSync(lock, { force: true }) } } catch (e) {
      if (e.code !== 'EEXIST') throw e
      let owner = 0
      try { owner = +fs.readFileSync(lock, 'utf8') } catch {}
      if (owner && alive(owner)) continue
      fs.rmSync(lock, { force: true })
      i--
    }
  }
}

export function openBrowser(url, W, H) {
  const profile = claimProfile(), angle = process.env.LIQUID_ANGLE || { win32: 'd3d11', darwin: 'metal' }[process.platform]
  const child = spawn(findBrowser(), [
    '--headless=new', ...(angle ? [`--use-angle=${angle}`] : []), '--enable-gpu', '--ignore-gpu-blocklist', '--no-first-run',
    '--disable-features=NetworkServiceSandbox', // on some Windows machines the network process crashes without this, and the page never loads
    '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    `--user-data-dir=${profile.dir}`, `--window-size=${W},${H}`, url,
  ], { stdio: 'ignore' })
  let closed = false
  const close = () => { if (closed) return; closed = true; process.off('exit', close); child.kill(); profile.release() }
  process.on('exit', close)
  return { child, close }
}

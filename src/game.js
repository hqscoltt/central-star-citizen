// Tudo que encosta na pasta do jogo.
const fs = require('fs')
const path = require('path')
const os = require('os')
const { execFile } = require('child_process')
const { PT, setCfg, getCfg } = require('./core')

const CHANNELS = ['LIVE', 'HOTFIX', 'PTU', 'EPTU']
const read = (f) => { try { return fs.readFileSync(f, 'utf8') } catch { return '' } }
const iniPath = (dir) => path.join(dir, 'data', 'Localization', PT, 'global.ini')

function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = file + '.tmp'
  fs.writeFileSync(tmp, data)
  fs.renameSync(tmp, file)
}

function findRoot() {
  // O launcher anota no log de onde abriu o jogo; é o jeito mais certeiro.
  for (const name of ['log.log', 'log.old.log']) {
    const text = read(path.join(os.homedir(), 'AppData', 'Roaming', 'rsilauncher', 'logs', name))
    for (const m of [...text.matchAll(/Launching Star Citizen \w+ from \(([^)]+)\)/g)].reverse()) {
      const root = path.dirname(m[1].replace(/\\\\/g, '\\').replace(/\\$/, ''))
      if (isRoot(root)) return root
    }
  }
  for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    for (const p of ['Program Files\\Roberts Space Industries\\StarCitizen', 'Roberts Space Industries\\StarCitizen', 'Games\\Roberts Space Industries\\StarCitizen', 'Games\\StarCitizen', 'StarCitizen']) {
      if (isRoot(`${letter}:\\${p}`)) return `${letter}:\\${p}`
    }
  }
  return ''
}

const isRoot = (root) => CHANNELS.some((c) => fs.existsSync(path.join(root, c, 'Bin64')) || fs.existsSync(path.join(root, c, 'Data.p4k')))

/** O Windows sabe onde o launcher foi instalado, seja qual for a pasta. */
async function launcherFromWindows() {
  for (const hive of ['HKLM', 'HKCU']) {
    const out = await new Promise((ok) => execFile('reg', ['query', `${hive}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall`, '/s', '/f', 'Uninstall RSI Launcher.exe', '/d'], { windowsHide: true, timeout: 15000 }, (_e, stdout) => ok(stdout || '')))
    for (const m of out.matchAll(/([A-Z]:\\[^"\r\n]*?)\\Uninstall RSI Launcher\.exe/gi)) {
      const exe = path.join(m[1], 'RSI Launcher.exe')
      if (fs.existsSync(exe)) return exe
    }
  }
  return ''
}

const SKIP = /^(windows|\$.*|system volume information|programdata|appdata|node_modules|recovery|perflogs|\..*)$/i
/** Procura jogo e launcher em todos os discos, para quem instalou numa pasta diferente. */
async function searchDisks(starts, ms = 25000) {
  const until = Date.now() + ms, found = { root: '', launcher: '' }
  starts ??= [...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => `${l}:\\`).filter((d) => fs.existsSync(d))
  await Promise.all(starts.map(async (start) => {
    let level = [start]
    for (let depth = 0; depth < 6 && level.length; depth++) {
      const next = []
      for (const dir of level) {
        if (Date.now() > until || (found.root && found.launcher)) return
        let list
        try { list = await fs.promises.readdir(dir, { withFileTypes: true }) } catch { continue }
        if (!found.root && list.some((d) => CHANNELS.includes(d.name)) && isRoot(dir)) { found.root = dir; continue }
        const exe = path.join(dir, 'RSI Launcher.exe')
        if (!found.launcher && list.some((d) => d.name === 'RSI Launcher.exe') && fs.existsSync(exe)) { found.launcher = exe; continue }
        for (const d of list) if (d.isDirectory() && !SKIP.test(d.name)) next.push(path.join(dir, d.name))
      }
      level = next
    }
  }))
  return found
}

function findLauncher(root) {
  const list = []
  if (root) list.push(path.join(path.dirname(root), 'RSI Launcher', 'RSI Launcher.exe'))
  for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']]) {
    if (base) list.push(path.join(base, 'Roberts Space Industries', 'RSI Launcher', 'RSI Launcher.exe'))
  }
  return list.find((p) => fs.existsSync(p)) || ''
}

function channels(root) {
  if (!root) return []
  return CHANNELS.filter((c) => fs.existsSync(path.join(root, c))).map((name) => {
    const dir = path.join(root, name)
    let version = ''
    try { version = JSON.parse(read(path.join(dir, 'build_manifest.id'))).Data.Version } catch {}
    const installed = fs.existsSync(iniPath(dir))
    return { name, dir, version, installed, active: installed && getCfg(read(path.join(dir, 'user.cfg')), 'g_language') === PT }
  })
}

function install(dir, text) {
  writeAtomic(iniPath(dir), text)
  setLanguage(dir, true)
}

function changeCfg(dir, values) {
  const cfg = path.join(dir, 'user.cfg')
  const old = read(cfg)
  // Guarda uma cópia do user.cfg original antes da primeira mudança.
  if (old && !fs.existsSync(cfg + '.backup-central')) fs.copyFileSync(cfg, cfg + '.backup-central')
  const next = setCfg(old, values)
  if (next !== old) writeAtomic(cfg, next)
}
function setLanguage(dir, portuguese) { changeCfg(dir, { g_language: portuguese ? PT : 'english', g_languageAudio: 'english' }) }

/** Opção oficial "Game Telemetry". Não liga a parte que deixa programas acionarem comandos no jogo. */
const TELEMETRY = 'server.game.telemetry.'
const telemetryPass = (dir) => getCfg(read(path.join(dir, 'user.cfg')), `${TELEMETRY}passphrase`) || ''
function setTelemetry(dir, pass) { changeCfg(dir, { [`${TELEMETRY}enabled`]: pass ? 1 : null, [`${TELEMETRY}passphrase`]: pass || null }) }

function uninstall(dir) {
  fs.rmSync(path.dirname(iniPath(dir)), { recursive: true, force: true })
  const cfg = path.join(dir, 'user.cfg')
  const old = read(cfg)
  if (old) writeAtomic(cfg, setCfg(old, { g_language: null, g_languageAudio: null }))
}

/** Só pergunta ao Windows quais programas estão abertos; não toca no processo do jogo. */
function isRunning() {
  return new Promise((resolve) => execFile('tasklist', ['/FI', 'IMAGENAME eq StarCitizen.exe', '/FO', 'CSV', '/NH'], { windowsHide: true },
    // Se não der para saber, considera aberto: na dúvida, não mexe em nada.
    (err, out) => resolve(err ? true : /starcitizen\.exe/i.test(out))))
}

module.exports = { searchDisks, launcherFromWindows, isRunning, CHANNELS, findRoot, isRoot, findLauncher, channels, install, setLanguage, telemetryPass, setTelemetry, uninstall, iniPath, writeAtomic }

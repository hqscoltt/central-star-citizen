const { app, Notification, BrowserWindow, ipcMain, shell, dialog, clipboard, safeStorage } = require('electron')
const fs = require('fs')
const path = require('path')
const { pathToFileURL } = require('url')
const core = require('./core')
const game = require('./game')
const missions = require('./missions')
const { News, safeUrl } = require('./news')
const { Bell } = require('./bell')
const { createUpdater } = require('./updater')

// Permite testar sem tocar nos dados nem no jogo de verdade.
// O caminho fixo também é lido pelo plugin do Star Translator.
app.setPath('userData', process.env.CENTRAL_SC_DATA || path.join(app.getPath('appData'), 'central-star-citizen'))

const NX = ['https://nxzzin.github.io/Star-Translator', 'https://raw.githubusercontent.com/Nxzzin/Star-Translator/main']
const EN_URL = 'https://raw.githubusercontent.com/Dymerz/StarCitizen-Localization/main/data/Localization/english/global.ini'
const SCMDB_JSON = 'https://raw.githubusercontent.com/Nxzzin/Star-Translator/refs/heads/main/SCMDB/NovaFronteira/NovaFronteira.json'
const ISSUES_API = 'https://support.robertsspaceindustries.com/api/v2/help_center/en-us/articles/360056254754.json'
const LINKS = {
  bugs: 'https://support.robertsspaceindustries.com/hc/en-us/articles/360056254754',
  issueCouncil: 'https://issue-council.robertsspaceindustries.com/',
  jogo: 'https://robertsspaceindustries.com/download',
  ajuda: 'https://support.robertsspaceindustries.com/',
  descobrir: 'https://robertsspaceindustries.com/en/star-citizen',
  spectrum: 'https://robertsspaceindustries.com/spectrum/community/SC',
  scmdb: 'https://scmdb.net/',
  nx: 'https://rentry.org/star-translator',
  apoiar: 'https://livepix.gg/nxzzin',
  chave: 'https://platform.claude.com/settings/keys'
}
const VARIANTS = { PTBR: 'Padrão', FUNBR: 'Com humor' }

let win
const file = (name) => path.join(app.getPath('userData'), name)
const loadJson = (name, fallback) => { try { return { ...fallback, ...JSON.parse(fs.readFileSync(file(name), 'utf8')) } } catch { return fallback } }
const saveJson = (name, data) => game.writeAtomic(file(name), JSON.stringify(data, null, 1))

let settings, revisions, etags, reports, news, bell, updater
const tell = (what) => { if (win && !win.isDestroyed()) win.webContents.send('central', what) }

function toast(title, body) {
  if (!Notification.isSupported()) return
  const n = new Notification({ title, body })
  n.on('click', () => { win.restore(); win.focus(); tell('abrir-sino') })
  n.show()
}

/** Acha jogo e launcher de novo se ainda não achou: a pessoa pode instalar com a Central aberta. */
let looked = 0
async function locate() {
  if (Date.now() - looked < 15000) return
  looked = Date.now()
  if (!game.isRoot(settings.root)) settings.root = game.findRoot()
  if (!settings.launcher || !fs.existsSync(settings.launcher)) settings.launcher = game.findLauncher(settings.root) || await game.launcherFromWindows()
  if (!settings.root && settings.launcher) {
    const near = path.join(path.dirname(path.dirname(settings.launcher)), 'StarCitizen')
    if (game.isRoot(near)) settings.root = near
  }
  // Não achou nos lugares de costume: olha os discos inteiros uma vez, sem travar a tela.
  if (!settings.root && !searched) { searched = true; deepSearch().then((ok) => ok && tell('jogo')) }
}
let searched = false, searching
function deepSearch() {
  return searching ??= game.searchDisks().then((f) => {
    if (f.root) settings.root = f.root
    if (f.launcher && !settings.launcher) settings.launcher = f.launcher
    if (f.root) saveJson('settings.json', settings)
    return !!f.root
  }).finally(() => { searching = null })
}
const texts = new Map() // pasta remota -> { text, map }

function remoteFolder(channel) {
  if (channel === 'PTU' || channel === 'EPTU') return channel
  return VARIANTS[settings.variant] ? settings.variant : 'PTBR'
}

/** Baixa só quando mudou no servidor (ETag). Sem internet, usa a cópia guardada. */
async function fetchIni(id, urls, force) {
  const cache = file(`cache/${id}.ini`)
  const hasCache = fs.existsSync(cache)
  let error
  for (const url of urls) {
    try {
      const headers = hasCache && !force && etags[id]?.url === url ? { 'If-None-Match': etags[id].etag } : {}
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(90000) })
      if (res.status === 304) return { ...open(id, cache), changed: false }
      if (!res.ok) throw new Error(`o servidor respondeu ${res.status}`)
      const buf = Buffer.from(await res.arrayBuffer())
      if (!core.looksLikeTranslation(buf.toString('utf8'))) throw new Error('o arquivo veio incompleto')
      const changed = !hasCache || !buf.equals(fs.readFileSync(cache))
      game.writeAtomic(cache, buf)
      etags[id] = { url, etag: res.headers.get('etag') || '', date: res.headers.get('last-modified') || '' }
      saveJson('etags.json', etags)
      texts.delete(id)
      return { ...open(id, cache), changed }
    } catch (e) { error = e }
  }
  if (hasCache) return { ...open(id, cache), changed: false, offline: true }
  throw new Error(`Não consegui baixar a tradução: ${error.message}`)
}

function open(id, cache = file(`cache/${id}.ini`)) {
  if (!texts.has(id)) {
    const text = fs.readFileSync(cache, 'utf8')
    texts.set(id, { text, map: core.parseIni(text) })
  }
  return texts.get(id)
}

const getPt = (force) => fetchIni(remoteFolder('LIVE'), NX.map((b) => `${b}/Versions/${remoteFolder('LIVE')}/global.ini`), force)
const getEn = (force) => fetchIni('english', [EN_URL], force)

/** Uma revisão só vale enquanto o texto em inglês for o mesmo de quando ela foi feita. */
function validRevisions(en) {
  return Object.fromEntries(Object.entries(revisions).filter(([k, r]) => en.get(k) === r.en))
}

const channelOf = (name) => {
  const c = game.channels(settings.root).find((x) => x.name === name)
  if (!c) throw new Error('Pasta do jogo não encontrada.')
  return c
}

async function mustBeClosed() {
  if (await game.isRunning()) throw new Error('O Star Citizen está aberto (ou preparando os shaders). Feche o jogo primeiro: a Central não muda nada com ele rodando.')
}

// ---------- missões ----------
let reader, titles, titleMaps, issues = { list: [], at: 0 }

async function loadTitles() {
  const [pt, en] = await Promise.all([getPt(), getEn()])
  if (titleMaps?.pt === pt.map && titleMaps?.en === en.map) return
  titleMaps = { pt: pt.map, en: en.map }
  titles = new missions.TitleIndex(pt.map, en.map)
  reader = new missions.LogReader(new missions.MissionLog(missions.buildLabels(pt.map, en.map)))
}

async function loadIssues() {
  if (Date.now() - issues.at < 30 * 60000) return
  issues.at = Date.now()
  try {
    const res = await fetch(ISSUES_API, { signal: AbortSignal.timeout(20000) })
    if (!res.ok) throw new Error(String(res.status))
    const { article } = await res.json()
    const pt = require('./bugs-pt.json')
    issues = { at: Date.now(), updated: article.updated_at, list: missions.parseKnownIssues(article.body).map((i) => ({ ...i, pt: pt[i.hash] || null })) }
  } catch { issues.failed = true }
}

function describe(title) {
  const { pt, en } = titleMaps
  const keys = titles.find(title)
  const descKey = keys.map((k) => missions.descriptionKey(k, pt)).find(Boolean)
  const id = keys.length ? missions.strip(en.get(keys[0]) || title) : title
  const english = [...new Set(keys.map((k) => en.get(k) || ''))].map(missions.strip)
  let text = descKey ? pt.get(descKey) : ''
  const cut = text.search(/<EM3>POTENCIAIS BLUEPRINTS<\/EM3>/i)
  const bp = cut >= 0 ? core.extractBlueprints(new Map([[descKey, text]])) : null
  if (cut >= 0) text = text.slice(0, cut)
  return {
    id,
    text: text.replace(/<\/?\w+>/g, '').replace(/~\w+\(([^)|]*)[^)]*\)/g, '[$1]').replace(/\\n/g, '\n').trim(),
    info: bp ? bp.missions[0] : null,
    blueprints: bp ? bp.items.map((i) => i.name) : [],
    issues: missions.matchIssues(issues.list, english),
    reports: Object.hasOwn(reports, id) ? reports[id] : []
  }
}

async function installOne(name, force) {
  await mustBeClosed()
  const c = channelOf(name)
  const folder = remoteFolder(name)
  const before = etags[folder]?.etag
  const base = await fetchIni(folder, NX.map((b) => `${b}/Versions/${folder}/global.ini`), force)
  let text = base.text
  let applied = 0
  if (Object.keys(revisions).length) {
    const en = await getEn()
    ;({ text, applied } = core.applyRevisions(text, validRevisions(en.map)))
  }
  game.install(c.dir, text)
  if (before && etags[folder].etag !== before && c.active) bell.push('traducao', etags[folder].etag, `Tradução nova no ${name}`, 'O Nxzzin atualizou os textos e a Central já colocou no jogo.')
  return { name, applied, lines: base.map.size, offline: !!base.offline }
}

/** Vídeo e sons vêm do RSI Launcher instalado no PC: só são tocados, nunca copiados. */
function launcherMedia() {
  const out = {}
  if (!settings.launcher) return out
  const base = path.join(path.dirname(settings.launcher), 'resources', 'app.asar', 'app', 'assets')
  const files = { video: 'videos/sc_bg_video.webm', click: 'sounds/effects/default_click.wav', hover: 'sounds/effects/default_rollover.wav' }
  for (const [id, f] of Object.entries(files)) try { if (fs.existsSync(path.join(base, f))) out[id] = pathToFileURL(path.join(base, f)).href } catch {}
  try {
    const dir = path.join(base, 'sounds', 'music', 'SC')
    out.music = fs.readdirSync(dir).filter((f) => f.endsWith('.ogg')).sort((a, b) => /Main_Theme/.test(b) - /Main_Theme/.test(a)).map((f) => pathToFileURL(path.join(dir, f)).href)
  } catch {}
  return out
}

async function state() {
  await locate()
  return {
    root: settings.root,
    launcher: settings.launcher,
    channels: game.channels(settings.root).map((c) => {
      const f = remoteFolder(c.name)
      return { ...c, translationDate: etags[f]?.date || '' }
    }),
    variants: VARIANTS,
    variant: settings.variant,
    autoUpdate: settings.autoUpdate,
    sounds: settings.sounds,
    music: settings.music,
    volume: settings.volume,
    media: launcherMedia(),
    model: settings.model,
    models: require('./ai').MODELS,
    hasKey: !!settings.key,
    want: settings.want,
    own: settings.own,
    revisionCount: Object.keys(revisions).length,
    version: app.getVersion()
  }
}

function apiKey() {
  if (!settings.key) throw new Error('Coloque sua chave da API da Claude em Ajustes para usar a IA.')
  try { return safeStorage.decryptString(Buffer.from(settings.key, 'base64')) } catch { throw new Error('Não consegui ler a chave guardada. Coloque de novo em Ajustes.') }
}

const api = {
  state,
  async install({ channel, force }) { return installOne(channel, force) },
  async updateActive() {
    const out = []
    await mustBeClosed()
    for (const c of game.channels(settings.root).filter((x) => x.active)) out.push(await installOne(c.name))
    return out
  },
  async setLanguage({ channel, on }) { await mustBeClosed(); game.setLanguage(channelOf(channel).dir, !!on) },
  async uninstall({ channel }) {
    await mustBeClosed()
    const c = channelOf(channel)
    const r = await dialog.showMessageBox(win, { type: 'question', buttons: ['Remover', 'Cancelar'], defaultId: 1, cancelId: 1, message: `Remover a tradução do ${c.name}?`, detail: 'O jogo volta para o inglês. Suas revisões continuam guardadas.' })
    if (r.response) return false
    game.uninstall(c.dir)
    return true
  },
  async play() {
    if (!settings.launcher || !fs.existsSync(settings.launcher)) throw new Error('Não achei o RSI Launcher neste PC. Instale pelo site oficial e tente de novo.')
    const err = await shell.openPath(settings.launcher)
    if (err) throw new Error(err)
  },
  async pickRoot() {
    const r = await dialog.showOpenDialog(win, { title: 'Escolha a pasta StarCitizen (a que tem a LIVE dentro)', properties: ['openDirectory'] })
    if (r.canceled) return false
    let root = r.filePaths[0]
    if (!game.isRoot(root) && game.isRoot(path.dirname(root))) root = path.dirname(root)
    if (!game.isRoot(root)) throw new Error('Essa pasta não tem o Star Citizen. Escolha a pasta que contém a LIVE.')
    settings.root = root
    settings.launcher = game.findLauncher(root) || settings.launcher
    saveJson('settings.json', settings)
    return true
  },
  async findGame() {
    looked = 0
    settings.root = game.findRoot()
    await locate()
    if (!settings.root) await deepSearch()
    saveJson('settings.json', settings)
    return settings.root
  },
  saveSettings(patch) {
    for (const k of ['autoUpdate', 'sounds', 'music']) if (typeof patch[k] === 'boolean') settings[k] = patch[k]
    if (Number.isFinite(patch.volume)) settings.volume = Math.min(100, Math.max(0, Math.round(patch.volume)))
    if (VARIANTS[patch.variant]) settings.variant = patch.variant
    if (require('./ai').MODELS[patch.model]) settings.model = patch.model
    for (const k of ['want', 'own']) if (Array.isArray(patch[k])) settings[k] = patch[k].filter((x) => typeof x === 'string')
    if (typeof patch.key === 'string') {
      const key = patch.key.trim()
      if (key && !safeStorage.isEncryptionAvailable()) throw new Error('O Windows não liberou a proteção de senhas, então não vou guardar a chave.')
      settings.key = key ? safeStorage.encryptString(key).toString('base64') : ''
    }
    saveJson('settings.json', settings)
  },
  async clearShaders() {
    await mustBeClosed()
    const base = path.join(process.env.LOCALAPPDATA || '', 'Star Citizen')
    const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter((d) => /^starcitizen_/i.test(d)) : []
    if (!dirs.length) return { removed: 0 }
    const r = await dialog.showMessageBox(win, { type: 'question', buttons: ['Limpar', 'Cancelar'], defaultId: 1, cancelId: 1, message: 'Limpar os shaders do Star Citizen?', detail: `Pastas que serão apagadas:\n${dirs.join('\n')}\n\nO jogo cria tudo de novo. A primeira abertura fica mais lenta.` })
    if (r.response) return { canceled: true }
    let failed = 0
    for (const d of dirs) try { fs.rmSync(path.join(base, d), { recursive: true }) } catch { failed++ }
    return { removed: dirs.length - failed, failed }
  },
  async blueprints() {
    const pt = await getPt()
    return core.extractBlueprints(pt.map)
  },
  async missions() {
    await Promise.all([loadTitles(), loadIssues()])
    // Com mais de um canal, vale o log mexido por último.
    const logs = game.channels(settings.root).map((c) => ({ c, file: path.join(c.dir, 'Game.log') }))
      .map((x) => { try { return { ...x, time: fs.statSync(x.file).mtimeMs } } catch { return null } }).filter(Boolean).sort((a, b) => b.time - a.time)
    const found = !!logs.length && reader.read(logs[0].file)
    return {
      found,
      channel: logs[0]?.c.name || '',
      shard: found ? reader.log.shard : '',
      missions: found ? reader.log.list().slice(0, 60).map((m) => ({ ...m, ...(m.title ? describe(m.title) : { id: '', text: '', info: null, blueprints: [], issues: [], reports: [] }), logId: m.id })) : [],
      issues: issues.list, issuesUpdated: issues.updated || '', issuesFailed: !!issues.failed
    }
  },
  addReport({ id, problem, fix }) {
    if (typeof id !== 'string' || !id || !String(problem || '').trim()) throw new Error('Escreva o que aconteceu na missão.')
    const r = { problem: String(problem).trim().slice(0, 1000), fix: String(fix || '').trim().slice(0, 1000), date: new Date().toLocaleDateString('sv-SE') }
    reports[id] = [...(Object.hasOwn(reports, id) ? reports[id] : []), r]
    saveJson('relatos.json', reports)
  },
  deleteReport({ id, index }) {
    if (!Object.hasOwn(reports, id)) return
    reports[id].splice(index, 1)
    if (!reports[id].length) delete reports[id]
    saveJson('relatos.json', reports)
  },
  async search({ query, filter }) {
    const [pt, en] = await Promise.all([getPt(), getEn()])
    const q = (query || '').trim().toLowerCase()
    const rows = []
    let total = 0
    for (const [key, source] of en.map) {
      const rev = Object.hasOwn(revisions, key) ? revisions[key] : null
      const base = pt.map.get(key) ?? ''
      if (filter === 'pendentes' && (rev || !core.isUntranslated(source, base))) continue
      if (filter === 'revisadas' && !rev) continue
      if (q && !key.toLowerCase().includes(q) && !source.toLowerCase().includes(q) && !(rev?.pt || base).toLowerCase().includes(q)) continue
      total++
      if (rows.length < 100) rows.push({ key, en: source, base, pt: rev ? rev.pt : base, by: rev?.by || '', stale: !!rev && rev.en !== source })
    }
    return { rows, total }
  },
  async saveRevision({ key, pt }) {
    const en = (await getEn()).map.get(key)
    if (en === undefined) throw new Error('Esse texto não existe mais no jogo.')
    if (pt === null) delete revisions[key]
    else {
      if (!pt.trim()) throw new Error('A tradução está vazia.')
      const missing = core.missingTokens(en, pt)
      if (missing.length) throw new Error(`Faltam códigos que o jogo usa: ${missing.join('  ')}`)
      revisions[key] = { en, pt: core.oneLine(pt), by: 'você' }
    }
    saveJson('revisoes.json', revisions)
  },
  async translate({ keys }) {
    const en = (await getEn()).map
    const items = keys.slice(0, 100).filter((k) => en.has(k)).map((key) => ({ key, en: en.get(key) }))
    if (!items.length) throw new Error('Nenhum texto para traduzir.')
    const r = await require('./ai').translate(apiKey(), settings.model, items)
    for (const [key, pt] of Object.entries(r.ok)) revisions[key] = { en: en.get(key), pt, by: 'IA' }
    saveJson('revisoes.json', revisions)
    return { done: Object.keys(r.ok).length, rejected: r.rejected.length, usage: r.usage }
  },
  async exportRevisions() {
    const r = await dialog.showSaveDialog(win, { defaultPath: 'central-star-citizen-org.json', filters: [{ name: 'Revisões e relatos', extensions: ['json'] }] })
    if (r.canceled) return false
    fs.writeFileSync(r.filePath, JSON.stringify({ revisoes: revisions, relatos: reports }, null, 1))
    return true
  },
  async importRevisions() {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Revisões', extensions: ['json'] }] })
    if (r.canceled) return null
    let data
    try { data = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')) } catch { throw new Error('Esse arquivo não é uma lista de revisões.') }
    const en = (await getEn()).map
    let added = 0, skipped = 0
    for (const [key, v] of Object.entries(data?.revisoes || {})) {
      const good = v && typeof v.pt === 'string' && v.pt.trim() && en.get(key) === v.en && !core.missingTokens(v.en, v.pt).length
      if (!good || Object.hasOwn(revisions, key)) { skipped++; continue }
      revisions[key] = { en: v.en, pt: core.oneLine(v.pt), by: 'importada' }
      added++
    }
    saveJson('revisoes.json', revisions)
    let addedReports = 0
    for (const [id, list] of Object.entries(data?.relatos || {})) for (const r of Array.isArray(list) ? list : []) {
      if (typeof r?.problem !== 'string' || !r.problem.trim()) continue
      const mine = Object.hasOwn(reports, id) ? reports[id] : []
      if (mine.some((x) => x.problem === r.problem && x.fix === r.fix)) continue
      reports[id] = [...mine, { problem: r.problem.slice(0, 1000), fix: String(r.fix || '').slice(0, 1000), date: String(r.date || '').slice(0, 10) }]
      addedReports++
    }
    saveJson('relatos.json', reports)
    return { added, skipped, addedReports }
  },
  news() { return news.data },
  bell() { return { ...bell.state, update: updater.info, version: app.getVersion() } },
  readBell() { bell.readAll() },
  clearBell() { bell.clear() },
  bellWindows({ on }) { bell.setWindows(on) },
  async checkUpdate() { news.next = {}; await Promise.all([updater.check(), news.refresh().then((c) => c && tell('noticias'))]) },
  quit() { app.quit() },
  installUpdate() { updater.install() },
  openUrl({ url }) { const u = safeUrl(url); if (!u) throw new Error('Link não permitido.'); return shell.openExternal(u) },
  openLink({ id }) { if (Object.hasOwn(LINKS, id)) return shell.openExternal(LINKS[id]) },
  copyScmdb() { clipboard.writeText(SCMDB_JSON) },
  openFolder({ channel }) { return shell.openPath(channelOf(channel).dir) }
}

ipcMain.handle('api', async (e, name, args) => {
  if (e.sender !== win?.webContents || !Object.hasOwn(api, name)) return { error: 'Pedido inválido.' }
  try { return { ok: await api[name](args || {}) } } catch (err) {
    const busy = ['EPERM', 'EBUSY', 'EACCES'].includes(err.code)
    return { error: busy ? 'O Windows não deixou mexer no arquivo. Feche o jogo e tente de novo.' : err.message }
  }
})

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win) { win.restore(); win.focus() } })
  app.whenReady().then(() => {
    settings = loadJson('settings.json', { root: '', launcher: '', variant: 'PTBR', autoUpdate: true, sounds: true, music: true, volume: 20, model: 'claude-opus-5-6', key: '', want: [], own: [] })
    revisions = loadJson('revisoes.json', {})
    reports = loadJson('relatos.json', {})
    etags = loadJson('etags.json', {})
    if (process.env.CENTRAL_SC_ROOT) settings.root = process.env.CENTRAL_SC_ROOT
    app.setAppUserModelId('local.central-star-citizen')
    bell = new Bell(loadJson('avisos.json', {}), { save: (d) => saveJson('avisos.json', d), toast, changed: () => tell('sino') })
    news = new News(loadJson('noticias.json', {}), { save: (d) => saveJson('noticias.json', d), onItems: (kind, list) => bell.feed(kind, list) })
    updater = createUpdater(() => tell('sino'))
    const refresh = async () => { if (await news.refresh()) tell('noticias') }
    // Mesmo ritmo do launcher: cerca de 10 minutos.
    setTimeout(refresh, 1500)
    setInterval(refresh, 10 * 6e4 + 5000)
    setTimeout(() => updater.check(), 5000)
    win = new BrowserWindow({
      width: 1280, height: 800, minWidth: 900, minHeight: 600, backgroundColor: '#0a1d29', autoHideMenuBar: true,
      titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#54adf7', height: 55 }, title: 'Central Star Citizen',
      icon: path.join(__dirname, '..', 'ui', 'icon.png'),
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false }
    })
    win.removeMenu()
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (ev) => ev.preventDefault())
    win.loadFile(path.join(__dirname, '..', 'ui', 'index.html'))
  })
  app.on('window-all-closed', () => app.quit())
}

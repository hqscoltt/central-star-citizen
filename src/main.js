const { app, Notification, BrowserWindow, ipcMain, shell, dialog, clipboard, safeStorage } = require('electron')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { pathToFileURL } = require('url')
const core = require('./core')
const game = require('./game')
const missions = require('./missions')
const { News, safeUrl } = require('./news')
const { Bell } = require('./bell')
const { createUpdater } = require('./updater')
const { readTexts } = require('./p4k')
const { fillMissing } = require('./patch')
const { Panel, keyName, SHORTCUT, CONFIG } = require('./panel')
const { Telemetry } = require('./telemetry')
const { Translator } = require('./translate')
const extras = require('./extras.json') // textos traduzidos por nós, por cima da base do Nxzzin (tools/textos.js)

// Permite testar sem tocar nos dados nem no jogo de verdade.
// O caminho fixo também é lido pelo plugin do Star Translator.
app.setPath('userData', process.env.CENTRAL_SC_DATA || path.join(app.getPath('appData'), 'central-star-citizen'))

const telemetry = new Telemetry({ port: Number(process.env.CENTRAL_SC_TELEMETRY) || 2942 })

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
}
const VARIANTS = { PTBR: 'Padrão', FUNBR: 'Com humor' }

let win
const file = (name) => path.join(app.getPath('userData'), name)
const loadJson = (name, fallback) => { try { return { ...fallback, ...JSON.parse(fs.readFileSync(file(name), 'utf8')) } } catch { return fallback } }
const saveJson = (name, data) => game.writeAtomic(file(name), JSON.stringify(data, null, 1))

let settings, etags, reports, news, bell, updater, panel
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
/** Inglês direto do jogo instalado; sem o jogo, a cópia pública. */
async function getEn(force) {
  await syncGame().catch(() => {})
  return gameTexts.stamp && fs.existsSync(file('cache/jogo-en.ini')) ? open('jogo-en') : fetchIni('english', [EN_URL], force)
}
const getRsi = () => fs.existsSync(file('cache/jogo-pt.ini')) ? open('jogo-pt').map : new Map()

let gameTexts = { stamp: '' }, syncing
/** Lê os textos do Data.p4k quando o jogo mudou de versão. Só leitura, e nunca com o jogo aberto. */
function syncGame() {
  return syncing ??= (async () => {
    const p4k = settings.root && path.join(settings.root, 'LIVE', 'Data.p4k')
    if (!p4k || !fs.existsSync(p4k)) return
    const s = fs.statSync(p4k), stamp = `${s.size}:${Math.round(s.mtimeMs)}`
    if (stamp === gameTexts.stamp || await game.isRunning()) return
    const L = 'Data\\Localization\\', EN = `${L}english\\global.ini`, PT = `${L}portuguese_(brazil)\\global.ini`
    const r = await readTexts(p4k, [EN, PT])
    if (!r[EN] || !core.looksLikeTranslation(r[EN])) return
    for (const [id, text] of [['jogo-en', r[EN]], ['jogo-pt', r[PT] || '']]) { game.writeAtomic(file(`cache/${id}.ini`), text); texts.delete(id) }
    gameTexts = { stamp }
    saveJson('textos-do-jogo.json', gameTexts)
  })().finally(() => { syncing = null })
}

/** Um texto nosso só vale enquanto o inglês for o mesmo de quando ele foi traduzido. */
function validExtras(en) {
  return Object.fromEntries(Object.entries(extras).filter(([k, r]) => en.get(k) === r.en))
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
let reader, titles, titleMaps, translator, titlesAt = 0, issues = { list: [], at: 0 }

async function loadTitles() {
  // A tela e o painel pedem a cada 3 segundos: só confere no servidor de 10 em 10 minutos.
  if (titleMaps && Date.now() - titlesAt < 10 * 60000) return
  const [pt, en] = await Promise.all([getPt(), getEn()])
  titlesAt = Date.now()
  if (titleMaps?.pt === pt.map && titleMaps?.en === en.map) return
  titleMaps = { pt: pt.map, en: en.map }
  // O português da própria RSI também conta: a pessoa pode jogar com ele.
  const rsi = getRsi()
  titles = new missions.TitleIndex(pt.map, en.map, rsi)
  translator = null
  reader = new missions.LogReader(new missions.MissionLog(missions.buildLabels(pt.map, en.map, rsi)))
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

/** Quem joga em inglês vê a missão em português aqui e na sobreposição. */
function inPortuguese(m) {
  if (!m.en && !m.objectives.some((o) => o.en)) return m
  translator ??= new Translator(titleMaps.pt, titleMaps.en)
  return { ...m, title: m.en ? translator.text(m.title) : m.title, objectives: m.objectives.map((o) => o.en ? { ...o, text: translator.text(o.text) } : o) }
}

function describe(title) {
  const { pt, en } = titleMaps
  const keys = titles.find(title)
  const descKey = keys.map((k) => missions.descriptionKey(k, pt)).find(Boolean)
  const id = keys.length ? missions.strip(en.get(keys[0]) || title) : title
  const english = [...new Set(keys.map((k) => en.get(k) || ''))].map(missions.strip)
  const text = descKey ? pt.get(descKey) : ''
  const facts = missions.missionFacts(text)
  const cut = text.search(/<EM3>POTENCIAIS BLUEPRINTS<\/EM3>/i)
  const bp = cut >= 0 ? core.extractBlueprints(new Map([[descKey, text]])) : null
  return {
    id,
    ...facts,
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
  if (name === 'LIVE') {
    const en = await getEn()
    // Só completa com os textos do próprio jogo: linha faltando aparece como código na tela.
    if (gameTexts.stamp) text = fillMissing(text, base.map, en.map, getRsi()).text
  }
  if (Object.keys(extras).length) {
    const en = await getEn()
    ;({ text, applied } = core.applyRevisions(text, validExtras(en.map)))
  }
  game.install(c.dir, text)
  titlesAt = 0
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
    panel: settings.panel,
    panelOpacity: settings.panelOpacity,
    panelKey: keyName(panel.keys.show),
    panelConfigKey: keyName(panel.keys.config),
    tracking: telemetry.state,
    media: launcherMedia(),
    want: settings.want,
    own: settings.own,
    version: app.getVersion()
  }
}

/** A senha fica cifrada pelo Windows e só vale para falar com o jogo neste PC. */
function trackingPass() { try { return settings.trackingPass ? safeStorage.decryptString(Buffer.from(settings.trackingPass, 'base64')) : '' } catch { return '' } }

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
    const r = await dialog.showMessageBox(win, { type: 'question', buttons: ['Remover', 'Cancelar'], defaultId: 1, cancelId: 1, message: `Remover a tradução do ${c.name}?`, detail: 'O jogo volta para o inglês.' })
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
    if (VARIANTS[patch.variant]) { settings.variant = patch.variant; titlesAt = 0 }
    for (const k of ['want', 'own']) if (Array.isArray(patch[k])) settings[k] = patch[k].filter((x) => typeof x === 'string')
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
    const t = telemetry.tracked, tracked = found ? reader.log.find(t) : ''
    const list = found ? reader.log.list().slice(0, 60) : []
    // Rastreada que o log não mostrou: vale o que a telemetria contou.
    if (t?.title && !tracked) list.unshift({ id: 'telemetria', title: t.title, state: 'active', objectives: t.objective ? [{ text: t.objective, state: 'new' }] : [] })
    const order = (m) => m.id === (tracked || 'telemetria') ? 0 : m.state === 'active' ? 1 : 2
    list.sort((a, b) => order(a) - order(b))
    return {
      found,
      channel: logs[0]?.c.name || '',
      live: !!logs.length && Date.now() - logs[0].time < 60000,
      shard: found ? reader.log.shard : '',
      tracking: telemetry.state,
      missions: list.map((m) => ({ ...inPortuguese(m), ...(m.title ? describe(m.title) : { id: '', brief: [], levels: [], type: '', hostiles: '', allies: '', info: null, blueprints: [], issues: [], reports: [] }), logId: m.id, tracked: order(m) === 0 })),
      issues: issues.list, issuesUpdated: issues.updated || '', issuesFailed: !!issues.failed
    }
  },
  /** Liga, desliga e ajusta a sobreposição. */
  panel({ on, opacity, edit, reset, show, config }) {
    for (const [name, key, next] of [['show', 'panelKey', show], ['config', 'panelConfigKey', config]]) if (typeof next === 'string') {
      const problem = panel.setKey(name, next)
      if (problem) throw new Error(`${problem} Continua ${keyName(panel.keys[name])}.`)
      settings[key] = next
    }
    if (typeof on === 'boolean') settings.panel = on
    if (Number.isFinite(opacity)) settings.panelOpacity = Math.min(100, Math.max(0, Math.round(opacity)))
    if (reset) Object.assign(settings, { panelBox: null, panelOpacity: 82, panelZoom: 100 })
    saveJson('settings.json', settings)
    panel.set({ on: settings.panel, opacity: settings.panelOpacity, zoom: settings.panelZoom, box: settings.panelBox, edit })
  },
  /** Missão rastreada: liga a telemetria oficial no user.cfg, ou usa a senha que o jogador já tem no jogo. */
  async tracking({ on, pass }) {
    const mine = settings.trackingDirs || []
    if (on) {
      const own = typeof pass === 'string' && pass.trim()
      if (own && !/^[\x20-\x7e]{1,128}$/.test(own)) throw new Error('Essa senha não parece certa. Copie de novo nas opções do jogo.')
      let word = own
      if (!own) {
        await mustBeClosed()
        const dirs = game.channels(settings.root).map((c) => c.dir)
        if (!dirs.length) throw new Error('Não achei o Star Citizen neste PC.')
        word = dirs.map(game.telemetryPass).find(Boolean) || crypto.randomBytes(12).toString('hex')
        for (const dir of dirs) if (!game.telemetryPass(dir)) { game.setTelemetry(dir, word); if (!mine.includes(dir)) mine.push(dir) }
      }
      settings.trackingPass = safeStorage.encryptString(word).toString('base64')
    } else {
      // Só desfaz o que a própria Central escreveu.
      if (mine.length) { await mustBeClosed(); for (const dir of mine) game.setTelemetry(dir, ''); mine.length = 0 }
      settings.trackingPass = ''
    }
    settings.trackingDirs = mine
    saveJson('settings.json', settings)
    telemetry.set(trackingPass())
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
  async exportReports() {
    const r = await dialog.showSaveDialog(win, { defaultPath: 'relatos-de-missao.json', filters: [{ name: 'Relatos de missão', extensions: ['json'] }] })
    if (r.canceled) return false
    fs.writeFileSync(r.filePath, JSON.stringify({ relatos: reports }, null, 1))
    return true
  },
  async importReports() {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Relatos de missão', extensions: ['json'] }] })
    if (r.canceled) return null
    let data
    try { data = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')) } catch { throw new Error('Esse arquivo não é uma lista de relatos.') }
    let addedReports = 0
    for (const [id, list] of Object.entries(data?.relatos || {})) for (const r of Array.isArray(list) ? list : []) {
      if (typeof r?.problem !== 'string' || !r.problem.trim()) continue
      const mine = Object.hasOwn(reports, id) ? reports[id] : []
      if (mine.some((x) => x.problem === r.problem && x.fix === r.fix)) continue
      reports[id] = [...mine, { problem: r.problem.slice(0, 1000), fix: String(r.fix || '').slice(0, 1000), date: String(r.date || '').slice(0, 10) }]
      addedReports++
    }
    saveJson('relatos.json', reports)
    return { added: addedReports }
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
    settings = loadJson('settings.json', { root: '', launcher: '', variant: 'PTBR', autoUpdate: true, sounds: true, music: true, volume: 20, want: [], own: [], panel: false, panelOpacity: 82, panelBox: null, panelZoom: 100, panelKey: SHORTCUT, panelConfigKey: CONFIG })
    reports = loadJson('relatos.json', {})
    etags = loadJson('etags.json', {})
    if (process.env.CENTRAL_SC_ROOT) settings.root = process.env.CENTRAL_SC_ROOT
    app.setAppUserModelId('local.central-star-citizen')
    bell = new Bell(loadJson('avisos.json', {}), { save: (d) => saveJson('avisos.json', d), toast, changed: () => tell('sino') })
    news = new News(loadJson('noticias.json', {}), { save: (d) => saveJson('noticias.json', d), onItems: (kind, list) => { if (kind !== 'comunidade') bell.feed(kind === 'links' ? 'comunidade' : kind, list) } })
    gameTexts = loadJson('textos-do-jogo.json', gameTexts)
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
    // Registro curto do que a sobreposição fez, para descobrir problemas dentro do jogo. Recomeça a cada abertura.
    const diary = path.join(app.getPath('userData'), 'sobreposicao.log')
    let lines = 0
    try { fs.writeFileSync(diary, '') } catch { /* sem registro */ }
    panel = new Panel({
      read: () => api.missions(),
      save({ on, box, opacity, zoom }) { Object.assign(settings, { panel: on, panelBox: box, panelOpacity: opacity, panelZoom: zoom }); saveJson('settings.json', settings) },
      changed: () => tell('jogo'),
      note(text) { if (lines++ < 500) fs.appendFile(diary, `${new Date().toLocaleTimeString('pt-BR')} ${text}\n`, () => {}) }
    })
    // Fechar a Central fecha o painel junto.
    win.on('closed', () => { telemetry.changed = () => {}; telemetry.set(''); panel.close() })
    telemetry.changed = () => { tell('missoes'); panel.tick() }
    telemetry.set(trackingPass())
    panel.setKey('show', settings.panelKey)
    panel.setKey('config', settings.panelConfigKey)
    try { panel.start(); panel.set({ on: settings.panel, opacity: settings.panelOpacity, zoom: settings.panelZoom, box: settings.panelBox }) } catch (e) { console.error('sobreposição', e) }
  })
  app.on('window-all-closed', () => app.quit())
}

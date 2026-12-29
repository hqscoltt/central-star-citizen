// Painel de missão por cima do jogo: uma janela comum do Windows, transparente, que só mostra texto.
// Não entra no processo do jogo, não lê a memória, não captura a tela e não aperta teclas. Os cliques passam direto,
// menos no modo de ajuste, que a pessoa abre com um atalho.
const path = require('path')

const SHORTCUT = 'Control+F10', CONFIG = 'Control+F9'
// Letra ou número sozinho não vale: dispararia no meio do jogo e do chat.
const VALID = /^(?:(?:Control\+)?(?:Alt\+)?(?:Shift\+)?(?:F(?:[1-9]|1\d|2[0-4])|Insert|Home|End|PageUp|PageDown)|(?=Control|Alt)(?:Control\+)?(?:Alt\+)?(?:Shift\+)?(?:[A-Z0-9]|num\d))$/
const keyName = (s) => s.replace('Control', 'Ctrl').replace('PageUp', 'Page Up').replace('PageDown', 'Page Down').replace(/num(\d)/, 'Num $1').replaceAll('+', ' + ')
const DEFAULT = { width: 360, height: 420 }, MIN = { width: 220, height: 110 }, MARGIN = 24
const SAMPLE = { title: 'Exemplo: ENTREGADOR NECESSÁRIO', rewards: ['150 XP', 'Blueprint'], objectives: [{ text: 'Colete suprimentos no canteiro de obras', done: true }, { text: 'Entregue os suprimentos na comuna', done: false }], bugs: [], tips: [], others: [], more: 0 }
const TAG = /\s*\[([^\]]*\b(?:XP|BP)\b[^\]]*)\]/g

/** Resume a leitura do log no que cabe num canto da tela. A recompensa em aUEC não sai no log: só XP e blueprint. */
function panelView(r) {
  const active = (r.missions || []).filter((m) => m.state === 'active').sort((a, b) => !!b.tracked - !!a.tracked || (b.touched || 0) - (a.touched || 0))
  const name = (m) => m.title.replace(TAG, '').trim() || 'Missão sem nome no log'
  const m = active[0]
  if (!m) return { title: '' }
  const rewards = [...m.title.matchAll(TAG)].map(([, t]) => /^BP\?$/.test(t) ? 'Talvez blueprint' : t === 'BP' ? 'Blueprint' : t)
  if (m.blueprints.length && !rewards.some((t) => /blueprint/i.test(t))) rewards.push('Blueprint')
  const todo = m.objectives.filter((o) => o.state === 'new'), done = m.objectives.filter((o) => o.state === 'complete')
  return {
    title: name(m), rewards, tracked: !!m.tracked,
    objectives: [...(todo.length < 5 ? done.slice(todo.length - 5) : []), ...todo.slice(0, 8)].map((o) => ({ text: o.text, done: o.state === 'complete' })),
    left: Math.max(0, todo.length - 8),
    bugs: m.issues.slice(0, 2).map((i) => i.pt ? i.pt.title : i.title),
    tips: m.reports.slice(-2).map((x) => ({ problem: x.problem, fix: x.fix })),
    others: active.slice(1, 4).map(name), more: Math.max(0, active.length - 4)
  }
}

const clamp = (n, min, max) => Math.round(Math.min(Math.max(n, min), Math.max(min, max)))
/** Sem posição salva, em cima à direita. Com posição, garante que ela cabe na tela (o monitor pode ter mudado). */
function place(box, area) {
  const b = box || { ...DEFAULT, x: area.x + area.width - DEFAULT.width - MARGIN, y: area.y + MARGIN }
  const width = clamp(b.width, MIN.width, area.width), height = clamp(b.height, MIN.height, area.height)
  return { width, height, x: clamp(b.x, area.x, area.x + area.width - width), y: clamp(b.y, area.y, area.y + area.height - height) }
}

const CODES = { Insert: 0x2d, Home: 0x24, End: 0x23, PageUp: 0x21, PageDown: 0x22 }
const MODS = { Control: 0x11, Alt: 0x12, Shift: 0x10 }, ESC = 0x1b
/** Código do Windows da tecla principal do atalho. */
function keyCode(name) {
  if (CODES[name]) return CODES[name]
  if (/^F\d+$/.test(name)) return 0x6f + Number(name.slice(1))
  return /^num\d$/.test(name) ? 0x60 + Number(name[3]) : name.charCodeAt(0)
}
/** Exige os modificadores exatos: Ctrl + Shift + F10 não dispara Ctrl + F10. */
function pressed(shortcut, down) {
  const parts = shortcut.split('+'), key = parts.pop()
  return down(keyCode(key)) && Object.entries(MODS).every(([m, code]) => down(code) === parts.includes(m))
}

const limit = (n, min, max) => Math.min(max, Math.max(min, Math.round(n)))

/**
 * A caixa só aparece com o jogo na frente. O atalho e o botão da Central ligam e desligam a mesma coisa (on),
 * por isso os atalhos são lidos mesmo com a sobreposição desligada. O modo de ajuste cobre a tela, recebe o mouse e mostra as opções.
 * read() devolve { missions }; eyes são as perguntas ao Windows (game-window.js).
 */
class Panel {
  constructor({ read, save = () => {}, changed = () => {}, note = () => {}, electron = require('electron'), eyes = null }) {
    Object.assign(this, {
      read, save, changed, note, e: electron, eyes, on: false, box: null, opacity: 82, zoom: 100, edit: false, game: false, last: '',
      keys: { show: SHORTCUT, config: CONFIG }, held: {}, fired: {}
    })
    electron.ipcMain?.on('painel', (ev, m) => { if (this.alive() && ev.sender === this.win.webContents && this.edit) this.command(m || {}) })
  }

  alive() { return !!this.win && !this.win.isDestroyed() }

  /** Troca um dos atalhos. Devolve o motivo quando não dá. */
  setKey(name, next) {
    if (!VALID.test(next)) return 'Use uma tecla F, ou Ctrl ou Alt com outra tecla.'
    if (Object.entries(this.keys).some(([k, v]) => k !== name && v === next)) return 'Os dois atalhos da sobreposição não podem ser iguais.'
    const was = this.game
    if (was) this.bind(false)
    this.keys[name] = next
    if (was) this.bind(true)
    this.tick()
    return ''
  }

  set({ on, opacity, zoom, box, edit }) {
    if (Number.isFinite(opacity)) this.opacity = limit(opacity, 0, 100)
    if (Number.isFinite(zoom)) this.zoom = limit(zoom, 80, 160)
    if (box !== undefined) this.box = box
    if (typeof on === 'boolean') this.on = on
    if (typeof edit === 'boolean' && edit !== this.edit) this.setEdit(edit)
    else this.sync()
    this.tick()
  }

  /** Começa a escutar os atalhos. Roda enquanto a Central estiver aberta. */
  start() {
    this.eyes ||= require('./game-window')
    this.watch = setInterval(() => this.look(), 30)
  }

  /** Liga ou desliga de dentro do jogo e avisa a Central, para o botão acompanhar. */
  turn(on) { this.on = on; this.store(); this.sync(); this.tick(); this.changed() }

  store() { this.save({ on: this.on, box: this.box, opacity: this.opacity, zoom: this.zoom }) }

  /** Roda 33 vezes por segundo: vê se o jogo está na frente e se um atalho foi apertado. */
  look() {
    const f = this.eyes.look()
    if (f.game) this.gameWindow = f.hwnd
    if (f.game !== this.game) {
      this.game = f.game
      this.note(f.game ? 'jogo na frente' : 'jogo saiu da frente')
      this.bind(f.game)
      this.sync()
      this.tick()
    }
    if (this.edit) {
      if (f.own) this.focused = true
      // Foi para outra janela (ou voltou ao jogo) com Alt + Tab: fecha o ajuste.
      else if (this.focused) { this.setEdit(false, false); return }
    }
    for (const name of Object.keys(this.keys)) this.edge(name, pressed(this.keys[name], this.eyes.down))
    this.edge('esc', this.edit && this.eyes.down(ESC))
  }

  edge(name, now) {
    const rising = now && !this.held[name]
    this.held[name] = now
    if (rising && (this.game || this.edit)) this.fire(name, 'leitura')
  }

  /** O mesmo aperto pode chegar pelos dois caminhos (leitura e Windows): vale uma vez. */
  fire(name, from) {
    if (Date.now() - (this.fired[name] || 0) < 350) return
    this.fired[name] = Date.now()
    this.note(`atalho ${name} (${from})`)
    if (name === 'show') this.turn(!this.on)
    if (name === 'config') {
      if (!this.edit && !this.on) this.turn(true)
      this.setEdit(!this.edit)
    }
    if (name === 'esc' && this.edit) this.setEdit(false)
  }

  /** Atalho comum do Windows, só com o jogo na frente: fora dele as teclas ficam livres para os outros programas. */
  bind(on) {
    for (const [name, key] of Object.entries(this.keys)) {
      if (on) this.e.globalShortcut.register(key, () => this.fire(name, 'windows'))
      else this.e.globalShortcut.unregister(key)
    }
  }

  /** Tela onde o jogo está; sem jogo, a tela da caixa ou a principal. */
  area() {
    const s = this.e.screen, r = this.gameWindow && this.eyes.rect(this.gameWindow)
    const d = r && r.width > 200 ? s.getDisplayMatching(s.screenToDipRect(null, r)) : this.box ? s.getDisplayMatching(this.box) : s.getPrimaryDisplay()
    return d.bounds
  }

  setEdit(on, back = true) {
    if (on === this.edit) return
    if (on && !this.alive()) this.open()
    const w = this.win
    this.edit = on
    this.focused = false
    if (on) this.fromGame = this.game
    // Some por um instante enquanto a janela troca de tamanho, para não piscar no lugar errado.
    w.setOpacity(0)
    w.setIgnoreMouseEvents(!on)
    w.setFocusable(on)
    w.setSkipTaskbar(true)
    this.sync()
    this.tick()
    setTimeout(() => { if (!w.isDestroyed()) w.setOpacity(1) }, 70)
    if (on) {
      w.show()
      w.focus()
      // O Windows pode negar o foco a quem não está na frente: pede do jeito do Alt + Tab. Se negar de novo, a tela pede um clique.
      if (!this.eyes.look().own) this.eyes.switchTo(Number(w.getNativeWindowHandle().readBigInt64LE()))
      setTimeout(() => this.edit && this.note(this.eyes.look().own ? 'ajuste aberto com o mouse' : 'ajuste aberto, mouse ainda no jogo'), 500)
    } else {
      if (back && this.fromGame) this.eyes.focus(this.gameWindow)
      this.changed()
    }
  }

  /** Pedidos do modo de ajuste. A caixa chega em posição relativa à tela. */
  command({ kind, value }) {
    if (kind === 'fim') { this.setEdit(false); return }
    if (kind === 'caixa' && value && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(value[k]))) {
      const a = this.area()
      this.box = place({ ...value, x: value.x + a.x, y: value.y + a.y }, a)
    }
    if (kind === 'opacidade' && Number.isFinite(value)) this.opacity = limit(value, 0, 100)
    if (kind === 'texto' && Number.isFinite(value)) this.zoom = limit(value, 80, 160)
    if (kind === 'mostrar') this.on = !!value
    if (kind === 'padrao') Object.assign(this, { box: null, opacity: 82, zoom: 100 })
    this.store()
    this.tick()
  }

  /** Mostra, esconde e posiciona na hora, sem esperar a leitura do log. */
  sync() {
    if (!this.on && !this.edit) { this.shut(); return }
    if (!this.alive()) this.open()
    const w = this.win, show = this.edit || this.game
    if (show) w.setBounds(this.edit ? this.area() : place(this.box, this.area()))
    if (show !== w.isVisible()) show ? w.showInactive() : w.hide()
    if (show) this.raise()
  }

  /** O jogo em janela sem bordas às vezes toma o topo ao ganhar o foco. */
  raise() { this.win.setAlwaysOnTop(true, 'screen-saver'); this.win.moveTop() }

  open() {
    this.win = new this.e.BrowserWindow({
      ...DEFAULT, show: false, frame: false, transparent: true, hasShadow: false, resizable: false, movable: false, focusable: false, skipTaskbar: true, title: 'Central: sobreposição',
      webPreferences: { preload: path.join(__dirname, 'panel-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false }
    })
    this.win.setIgnoreMouseEvents(true)
    this.win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    this.win.webContents.on('will-navigate', (ev) => ev.preventDefault())
    this.win.webContents.on('did-finish-load', () => { this.last = ''; this.tick() })
    this.win.loadFile(path.join(__dirname, '..', 'ui', 'painel.html'))
    this.timer = setInterval(() => { if (this.alive() && this.win.isVisible() && !this.edit) this.raise(); this.tick() }, 3000)
  }

  /** Atualiza o texto. O log só é lido quando a caixa está na tela. */
  async tick() {
    if (!this.alive() || !(this.edit || (this.game && this.on))) return
    this.draw()
    if (this.busy) { this.again = true; return }
    this.busy = true
    try {
      this.missions = (await this.read().catch(() => ({ missions: this.missions || [] }))).missions
      this.draw()
    } finally {
      this.busy = false
      if (this.again) { this.again = false; this.tick() }
    }
  }

  draw() {
    if (!this.alive() || !this.missions && !this.edit) return
    const a = this.area(), b = place(this.box, a), real = panelView({ missions: this.missions || [] })
    const view = {
      ...(!real.title && this.edit ? SAMPLE : real), edit: this.edit, on: this.on, opacity: this.opacity, zoom: this.zoom,
      low: b.y + b.height / 2 > a.y + a.height / 2, box: { ...b, x: b.x - a.x, y: b.y - a.y }, min: MIN,
      keys: { show: keyName(this.keys.show), config: keyName(this.keys.config) }
    }
    const json = JSON.stringify(view)
    if (json !== this.last) { this.last = json; this.win.webContents.send('painel', view) }
  }

  /** Fecha só a janela: desligada, ela não ocupa memória. */
  shut() {
    clearInterval(this.timer)
    if (this.alive()) this.win.destroy()
    this.win = null
    this.last = ''
  }

  close() {
    if (this.game) this.bind(false)
    clearInterval(this.watch)
    this.shut()
    Object.assign(this, { on: false, edit: false, game: false, held: {} })
  }
}

module.exports = { Panel, panelView, place, keyName, pressed, SHORTCUT, CONFIG }

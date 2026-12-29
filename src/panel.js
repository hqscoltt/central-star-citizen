// Painel de missão por cima do jogo: uma janela comum do Windows, transparente, que só mostra texto.
// Não entra no processo do jogo, não lê a memória, não captura a tela e não aperta teclas. Os cliques passam direto.
const path = require('path')

const SHORTCUT = 'Control+F10'
// Letra ou número sozinho não vale: o atalho tomaria a tecla do jogo e do resto do Windows.
const VALID = /^(?:(?:Control\+)?(?:Alt\+)?(?:Shift\+)?(?:F(?:[1-9]|1\d|2[0-4])|Insert|Home|End|PageUp|PageDown)|(?=Control|Alt)(?:Control\+)?(?:Alt\+)?(?:Shift\+)?(?:[A-Z0-9]|num\d))$/
const keyName = (s) => s.replace('Control', 'Ctrl').replace('PageUp', 'Page Up').replace('PageDown', 'Page Down').replace(/num(\d)/, 'Num $1').replaceAll('+', ' + ')
const DEFAULT = { width: 360, height: 420 }, MIN = { width: 220, height: 110 }, MARGIN = 24
const SAMPLE = { title: 'Exemplo: ENTREGADOR NECESSÁRIO', rewards: ['150 XP', 'Blueprint'], objectives: [{ text: 'Colete suprimentos no canteiro de obras', done: true }, { text: 'Entregue os suprimentos na comuna', done: false }], bugs: [], tips: [], others: [], more: 0 }
const TAG = /\s*\[([^\]]*\b(?:XP|BP)\b[^\]]*)\]/g

/** Resume a leitura do log no que cabe num canto da tela. A recompensa em aUEC não sai no log: só XP e blueprint. */
function panelView(r) {
  const active = (r.missions || []).filter((m) => m.state === 'active').sort((a, b) => (b.touched || 0) - (a.touched || 0))
  const name = (m) => m.title.replace(TAG, '').trim() || 'Missão sem nome no log'
  const m = active[0]
  if (!m) return { title: '' }
  const rewards = [...m.title.matchAll(TAG)].map(([, t]) => /^BP\?$/.test(t) ? 'Talvez blueprint' : t === 'BP' ? 'Blueprint' : t)
  if (m.blueprints.length && !rewards.some((t) => /blueprint/i.test(t))) rewards.push('Blueprint')
  const todo = m.objectives.filter((o) => o.state === 'new'), done = m.objectives.filter((o) => o.state === 'complete')
  return {
    title: name(m), rewards,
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

/** read() devolve { missions, live }; live diz se o jogo está escrevendo no log agora. */
class Panel {
  constructor({ read, saveBox = () => {}, changed = () => {}, electron = require('electron') }) {
    Object.assign(this, { read, saveBox, changed, e: electron, on: false, shortcut: SHORTCUT, box: null, opacity: 82, edit: false, hidden: false, preview: 0, last: '' })
    electron.ipcMain?.on('painel', (ev, m) => { if (this.win && !this.win.isDestroyed() && ev.sender === this.win.webContents && this.edit) this.drag(m || {}) })
  }

  toggle = () => { this.hidden = !this.hidden; this.preview = 0; this.tick() }

  /** Troca o atalho. Se outro programa já usa o novo, fica o antigo. */
  setShortcut(next) {
    if (!VALID.test(next)) return false
    if (next === this.shortcut) return true
    if (this.on) {
      if (!this.e.globalShortcut.register(next, this.toggle)) return false
      this.e.globalShortcut.unregister(this.shortcut)
      this.free = true
    }
    this.shortcut = next
    this.tick()
    return true
  }

  set({ on, opacity, box, edit }) {
    if (Number.isFinite(opacity)) this.opacity = opacity
    if (box !== undefined) this.box = box
    if (typeof on === 'boolean' && on !== this.on) {
      this.on = on
      this.hidden = false
      this.free = on ? this.e.globalShortcut.register(this.shortcut, this.toggle) : (this.e.globalShortcut.unregister(this.shortcut), true)
    }
    if (!this.on) { this.edit = false; this.close(); return }
    if (!this.win) this.open()
    if (typeof edit === 'boolean') this.setEdit(edit)
    if (!this.edit) this.win.setBounds(this.bounds())
    this.tick()
  }

  bounds() {
    const s = this.e.screen
    return place(this.box, (this.box ? s.getDisplayMatching(this.box) : s.getPrimaryDisplay()).bounds)
  }

  /** Só no modo de ajuste a janela recebe o mouse. No jogo, os cliques passam direto. */
  setEdit(on) {
    if (on === this.edit) return
    this.edit = on
    if (on) this.hidden = false
    this.win.setIgnoreMouseEvents(!on)
  }

  drag({ kind, dx, dy }) {
    if (kind === 'fim') { this.setEdit(false); this.preview = Date.now() + 4000; setTimeout(() => this.tick(), 4100); this.tick(); this.changed(); return }
    if (kind === 'inicio') { this.from = this.win.getBounds(); return }
    if (kind === 'solta') { this.from = null; this.box = this.win.getBounds(); this.saveBox(this.box); this.tick(); return }
    if (!this.from || !Number.isFinite(dx) || !Number.isFinite(dy)) return
    const f = this.from, d = Math.round
    if (kind === 'mover') this.win.setBounds({ ...f, x: d(f.x + dx), y: d(f.y + dy) })
    if (kind === 'tamanho') this.win.setBounds({ ...f, width: Math.max(MIN.width, d(f.width + dx)), height: Math.max(MIN.height, d(f.height + dy)) })
  }

  /** Mostra por alguns segundos fora do jogo, para a pessoa ver como ficou. */
  test() { if (!this.on) return; this.hidden = false; this.preview = Date.now() + 6000; this.tick(); setTimeout(() => this.tick(), 6100) }

  open() {
    this.win = new this.e.BrowserWindow({
      ...this.bounds(), show: false, frame: false, transparent: true, hasShadow: false, resizable: false, movable: false, focusable: false, skipTaskbar: true, title: 'Central: sobreposição',
      webPreferences: { preload: path.join(__dirname, 'panel-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false }
    })
    this.win.setAlwaysOnTop(true, 'screen-saver')
    this.win.setIgnoreMouseEvents(true)
    this.win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    this.win.webContents.on('will-navigate', (ev) => ev.preventDefault())
    this.win.webContents.on('did-finish-load', () => { this.last = ''; this.tick() })
    this.win.loadFile(path.join(__dirname, '..', 'ui', 'painel.html'))
    this.timer = setInterval(() => this.tick(), 3000)
  }

  async tick() {
    if (!this.win) return
    if (this.busy) { this.again = true; return }
    this.busy = true
    try {
      // Sem log ou sem internet ainda dá para ajustar a caixa.
      const { missions, live } = await this.read().catch(() => ({ missions: [], live: false }))
      const w = this.win
      if (!w || w.isDestroyed()) return
      const preview = this.edit || this.preview > Date.now()
      const show = this.on && !this.hidden && (live || preview)
      const real = panelView({ missions }), b = w.getBounds(), area = this.e.screen.getDisplayMatching(b).bounds
      const view = JSON.stringify({ ...(!real.title && preview ? SAMPLE : real), edit: this.edit, preview, opacity: this.opacity, key: keyName(this.shortcut), low: b.y + b.height / 2 > area.y + area.height / 2 })
      if (show && view !== this.last) { this.last = view; w.webContents.send('painel', JSON.parse(view)) }
      if (show !== w.isVisible()) show ? w.showInactive() : w.hide()
    } finally {
      this.busy = false
      if (this.again) { this.again = false; this.tick() }
    }
  }

  close() { clearInterval(this.timer); if (this.win && !this.win.isDestroyed()) this.win.destroy(); this.win = null; this.last = '' }
}

module.exports = { Panel, panelView, place, keyName, SHORTCUT }

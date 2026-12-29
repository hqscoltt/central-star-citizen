// Painel de missão por cima do jogo: uma janela comum do Windows, transparente, que só mostra texto.
// Não entra no processo do jogo, não lê a memória, não captura a tela e não aperta teclas. Os cliques passam direto.
const path = require('path')

const SHORTCUT = 'Control+F10'
const CORNERS = { 'cima-direita': 'Em cima, à direita', 'cima-esquerda': 'Em cima, à esquerda', 'baixo-direita': 'Embaixo, à direita', 'baixo-esquerda': 'Embaixo, à esquerda' }
const SIZE = { width: 360, height: 520 }, MARGIN = 24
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
    objectives: [...done.slice(-Math.max(0, 5 - todo.length)), ...todo.slice(-5)].map((o) => ({ text: o.text, done: o.state === 'complete' })),
    bugs: m.issues.slice(0, 2).map((i) => i.pt ? i.pt.title : i.title),
    tips: m.reports.slice(-2).map((x) => ({ problem: x.problem, fix: x.fix })),
    others: active.slice(1, 4).map(name), more: Math.max(0, active.length - 4)
  }
}

function place(corner, area) {
  const [v, h] = corner.split('-')
  return { ...SIZE, x: h === 'direita' ? area.x + area.width - SIZE.width - MARGIN : area.x + MARGIN, y: v === 'baixo' ? area.y + area.height - SIZE.height - MARGIN : area.y + MARGIN }
}

/** read() devolve { missions, live }; live diz se o jogo está escrevendo no log agora. */
class Panel {
  constructor({ read, electron = require('electron') }) { Object.assign(this, { read, e: electron, on: false, corner: 'cima-direita', hidden: false, preview: 0, last: '' }) }

  set({ on, corner }) {
    if (CORNERS[corner]) this.corner = corner
    if (typeof on === 'boolean' && on !== this.on) {
      this.on = on
      this.hidden = false
      this.free = on ? this.e.globalShortcut.register(SHORTCUT, () => { this.hidden = !this.hidden; this.preview = 0; this.tick() }) : (this.e.globalShortcut.unregister(SHORTCUT), true)
    }
    if (!this.on) { this.close(); return }
    if (!this.win) this.open()
    this.win.setBounds(place(this.corner, this.e.screen.getPrimaryDisplay().bounds))
    this.tick()
  }

  /** Mostra por alguns segundos fora do jogo, para a pessoa ver onde ele fica. */
  test() { if (!this.on) return; this.hidden = false; this.preview = Date.now() + 10000; this.tick(); setTimeout(() => this.tick(), 10100) }

  open() {
    this.win = new this.e.BrowserWindow({
      ...SIZE, show: false, frame: false, transparent: true, hasShadow: false, resizable: false, movable: false, focusable: false, skipTaskbar: true, title: 'Central: painel de missão',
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
    if (this.busy) { this.again = true; return }
    this.busy = true
    try {
      const { missions, live } = await this.read()
      const w = this.win
      if (!w || w.isDestroyed()) return
      const preview = this.preview > Date.now()
      const show = this.on && !this.hidden && (live || preview)
      const view = JSON.stringify({ ...panelView({ missions }), corner: this.corner, preview })
      if (show && view !== this.last) { this.last = view; w.webContents.send('painel', JSON.parse(view)) }
      if (show !== w.isVisible()) show ? w.showInactive() : w.hide()
    } catch { /* sem log ou sem internet: tenta na próxima */ } finally {
      this.busy = false
      if (this.again) { this.again = false; this.tick() }
    }
  }

  close() { clearInterval(this.timer); if (this.win && !this.win.isDestroyed()) this.win.destroy(); this.win = null; this.last = '' }
}

module.exports = { Panel, panelView, place, CORNERS, SHORTCUT }

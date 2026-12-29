const test = require('node:test'), assert = require('node:assert/strict')
const { Panel, panelView, place, pressed } = require('../src/panel')
const { MissionLog, buildLabels } = require('../src/missions')
const extra = { issues: [], reports: [], blueprints: [] }
const note = (t, id) => `<2026-12-28T12:00:00.000Z> Added notification "${t}: " [5] to queue. New queue size: 1, MissionId: [${id}], ObjectiveId: []`
const A = 'a'.repeat(8) + '-1111-1111-1111-' + 'a'.repeat(12), B = 'b'.repeat(8) + '-1111-1111-1111-' + 'b'.repeat(12)

test('painel: mostra a missão com a novidade mais recente, com recompensa e objetivos', () => {
  const log = new MissionLog(buildLabels())
  for (const l of [note('Contract Accepted: Um [BP?]', A), note('Contract Accepted: Dois [BP] [150 XP (Contratante)] [Local]', B), note('New Objective: Ir', A), note('Objective Complete: Ir', A), note('New Objective: Voltar', A)]) log.line(l)
  const read = () => ({ missions: log.list().map((m) => ({ ...m, ...extra })) })
  let v = panelView(read())
  assert.equal(v.title, 'Um'); assert.deepEqual(v.rewards, ['Talvez blueprint']); assert.deepEqual(v.others, ['Dois [Local]'])
  assert.deepEqual(v.objectives, [{ text: 'Ir', done: true }, { text: 'Voltar', done: false }])
  log.line(note('Contract Complete: Um', A)); v = panelView(read())
  assert.equal(v.title, 'Dois [Local]'); assert.deepEqual(v.rewards, ['Blueprint', '150 XP (Contratante)']); assert.deepEqual(v.others, [])
  log.line(note('Contract Failed: Dois', B)); assert.equal(panelView(read()).title, '')
})
test('painel: bugs, relatos e lugar na tela', () => {
  const m = { id: 1, title: 'X', state: 'active', objectives: [], blueprints: ['Y'], issues: [{ title: 'en', pt: { title: 'pt' } }, { title: 'novo' }], reports: [{ problem: 'p', fix: 'f' }] }
  const v = panelView({ missions: [m] })
  assert.deepEqual([v.bugs, v.tips, v.rewards], [['pt', 'novo'], [{ problem: 'p', fix: 'f' }], ['Blueprint']])
  const area = { x: 0, y: 0, width: 1920, height: 1080 }
  assert.deepEqual(place(null, area), { width: 360, height: 420, x: 1536, y: 24 })
  // Posição de um monitor que não existe mais volta para dentro da tela.
  assert.deepEqual(place({ x: 5000, y: -300, width: 9000, height: 10 }, area), { width: 1920, height: 110, x: 0, y: 0 })
})
test('painel: com muitos objetivos, o próximo passo nunca some', () => {
  const m = (n, d = 0) => ({ title: 'X', state: 'active', issues: [], reports: [], blueprints: [], objectives: Array.from({ length: n }, (_, i) => ({ text: String(i), state: i < d ? 'complete' : 'new' })) })
  const show = (...a) => panelView({ missions: [m(...a)] })
  assert.equal(show(6).objectives.length, 6); assert.equal(show(6).objectives[0].text, '0')
  assert.deepEqual([show(10).objectives[0].text, show(10).left], ['0', 2])
  assert.deepEqual(show(9, 8).objectives.map((o) => o.text), ['4', '5', '6', '7', '8'])
})
test('missão em inglês vira português, com itens e lugares', () => {
  const { Translator } = require('../src/translate')
  const en = new Map([['T_Title', 'COURIER NEEDED'], ['Obj', 'Pick up ~mission(Item1) from ~mission(Location1|Address).'], ['i', 'Food Supplies'], ['X_Location_Archtype_1', 'Construction Site'], ['n', 'Deliver ~mission(a)/~mission(b) ~mission(item)']])
  const pt = new Map([['T_Title', 'ENTREGADOR <EM4>[BP]</EM4>'], ['Obj', 'Em ~mission(Location1|Address), colete ~mission(Item1).'], ['i', 'Suprimentos'], ['X_Location_Archtype_1', 'Canteiro de Obras'], ['n', 'Entregue ~mission(a)/~mission(b) ~mission(item)']])
  const t = new Translator(pt, en)
  assert.equal(t.text('Courier Needed'), 'ENTREGADOR [BP]')
  assert.equal(t.text('Pick up Food Supplies from Shubin Construction Site RZK-625'), 'Em Shubin Canteiro de Obras RZK-625, colete Suprimentos')
  assert.equal(t.text('Deliver 0/3 Ouro'), 'Entregue 0/3 Ouro'); assert.equal(t.text('Coisa nova'), 'Coisa nova')
  const log = new MissionLog(buildLabels(new Map([['mobiGlas_ui_MissionEvent_Activated', 'Contrato Aceito: %ls']])))
  log.line(note('Contract Accepted: X', A)); log.line(note('CONTRATO ACEITO: Y', B))
  assert.deepEqual(log.list().map((m) => m.en), [false, true])
})
function fake() {
  const log = [], keys = new Set(), front = { hwnd: 1, game: false, own: false }, bound = new Map(), D = { bounds: { x: 0, y: 0, width: 1920, height: 1080 } }
  class W {
    constructor() { this.v = false; this.webContents = { on() {}, setWindowOpenHandler() {}, send: (_c, v) => { log.view = v } } }
    isDestroyed() { return false } isVisible() { return this.v } show() { this.v = true } showInactive() { this.v = true } hide() { this.v = false }
    setBounds(b) { this.b = b } setIgnoreMouseEvents(x) { this.ignore = x } focus() { log.push('foco') } destroy() { log.push('fechou') }
    loadFile() {} setOpacity() {} setFocusable() {} setSkipTaskbar() {} getNativeWindowHandle() { return Buffer.alloc(8) } setAlwaysOnTop() {} moveTop() {}
  }
  const electron = { BrowserWindow: W, screen: { getPrimaryDisplay: () => D, getDisplayMatching: () => D, screenToDipRect: (_w, r) => r }, globalShortcut: { register: (k, f) => bound.set(k, f), unregister: (k) => bound.delete(k) } }
  const eyes = { look: () => ({ ...front }), down: (c) => keys.has(c), rect: () => D.bounds, focus: () => log.push('jogo'), switchTo: () => log.push('troca') }
  const saved = [], p = new Panel({ read: async () => ({ missions: [] }), electron, eyes, save: (x) => saved.push(x) })
  p.eyes = eyes
  const press = (...codes) => { p.fired = {}; codes.forEach((c) => keys.add(c)); p.look(); keys.clear(); p.look() }
  return { p, log, front, bound, saved, press }
}
const CTRL = 0x11, SHIFT = 0x10, F9 = 0x78, F10 = 0x79

test('sobreposição: só aparece com o jogo na frente, e o atalho só vale nele', () => {
  const { p, front, bound, press } = fake()
  p.set({ on: false }); assert.ok(!p.win)
  p.set({ on: true }); p.look(); assert.equal(p.win.v, false); assert.equal(bound.size, 0)
  press(CTRL, F10); press(CTRL, F9); assert.deepEqual([p.on, p.edit], [true, false])
  front.game = true; p.look(); assert.equal(p.win.v, true); assert.equal(bound.size, 2)
  press(CTRL, F10); assert.equal(p.win, null)
  press(CTRL, SHIFT, F10); press(F10); assert.equal(p.win, null)
  press(CTRL, F10); assert.equal(p.win.v, true)
  // O mesmo aperto pelos dois caminhos vale uma vez.
  p.fired = {}; bound.get('Control+F10')(); bound.get('Control+F10')(); assert.equal(p.on, false)
  press(CTRL, F10); front.game = false; p.look(); assert.equal(p.win.v, false); assert.equal(bound.size, 0)
  p.set({ on: false }); assert.equal(p.win, null)
})
test('sobreposição: ajuste recebe o mouse, salva e devolve o foco ao jogo', () => {
  const { p, log, front, saved, press } = fake()
  p.set({ on: true }); front.game = true; p.look(); press(CTRL, F9)
  assert.deepEqual([p.edit, p.win.ignore, p.win.b.width], [true, false, 1920]); assert.ok(log.includes('foco'))
  Object.assign(front, { game: false, own: true }); p.look(); assert.equal(p.win.v, true)
  p.command({ kind: 'caixa', value: { x: 100, y: 200, width: 500, height: 300 } }); p.command({ kind: 'opacidade', value: 30 }); p.command({ kind: 'texto', value: 999 }); p.command({ kind: 'caixa', value: { x: 'a' } })
  assert.deepEqual(saved.at(-1), { on: true, box: { x: 100, y: 200, width: 500, height: 300 }, opacity: 30, zoom: 160 })
  press(0x1b); assert.deepEqual([p.edit, p.win.ignore, log.at(-1)], [false, true, 'jogo'])
  // Alt + Tab para outro programa fecha o ajuste sem puxar o jogo de volta.
  Object.assign(front, { game: true, own: false }); p.look(); assert.deepEqual(p.win.b, { x: 100, y: 200, width: 500, height: 300 })
  press(CTRL, F9); Object.assign(front, { game: false, own: true }); p.look(); log.length = 0; front.own = false; p.look()
  assert.deepEqual([p.edit, p.win.v, log.includes('jogo')], [false, false, false]); p.set({ on: false })
})
test('atalhos: recusa tecla solta e atalhos iguais, aceita os outros', () => {
  const { p } = fake()
  for (const bad of ['A', 'Shift+A', 'Control', 'Control+Escape', '', 'Control+F9']) assert.ok(p.setKey('show', bad), bad)
  assert.equal(p.keys.show, 'Control+F10')
  for (const ok of ['F9', 'Alt+Shift+M', 'Control+num5', 'Insert']) assert.equal(p.setKey('show', ok), '', ok)
  const at = (s, ...codes) => pressed(s, (c) => codes.includes(c))
  assert.ok(at('F9', F9) && at('Control+num5', CTRL, 0x65) && at('Alt+Shift+M', 0x12, SHIFT, 77) && at('Insert', 0x2d)); assert.ok(!at('F9', CTRL, F9))
})
test('sobreposição: desligada na Central, o atalho liga no jogo e o botão acompanha', () => {
  const { p, front, saved, press } = fake(); let told = 0; p.changed = () => told++
  p.set({ on: true }); front.game = true; p.look(); p.set({ on: false }); assert.equal(p.win, null)
  press(CTRL, F10); assert.deepEqual([p.win.v, saved.at(-1).on, told], [true, true, 1])
  press(CTRL, F10); assert.deepEqual([p.win, saved.at(-1).on, told], [null, false, 2])
  // Configurar com ela desligada liga e abre o ajuste.
  press(CTRL, F9); assert.deepEqual([p.on, p.edit, p.win.v], [true, true, true])
  p.command({ kind: 'mostrar', value: false }); assert.equal(p.win.v, true); press(CTRL, F9); assert.deepEqual([p.on, p.win], [false, null]); p.close()
})

test('a fixada fica na sobreposição mesmo com novidade em outra', () => {
  const m = (title, touched, pinned) => ({ title, touched, pinned, state: 'active', objectives: [], blueprints: [], issues: [], reports: [] })
  const v = panelView({ missions: [m('Nova', 9), m('Fixada', 1, true), m('Velha', 2)] })
  assert.deepEqual([v.title, v.pinned, v.others], ['Fixada', true, ['Nova', 'Velha']])
  assert.equal(panelView({ missions: [m('Nova', 9), { ...m('Fixada', 1, false), state: 'complete' }] }).title, 'Nova')
})

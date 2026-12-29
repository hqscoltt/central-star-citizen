const test = require('node:test'), assert = require('node:assert/strict')
const { Panel, panelView, place } = require('../src/panel')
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
test('painel: desligado não cria janela nem atalho', () => {
  let used = 0; const electron = { globalShortcut: { register: () => { used++ }, unregister: () => {} }, BrowserWindow: class { constructor() { used++ } } }
  const p = new Panel({ read: () => ({}), electron }); p.set({ opacity: 40 }); p.test()
  assert.equal(used, 0); assert.ok(!p.win)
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
test('atalho: troca, recusa tecla solta e mantém o antigo se o novo estiver em uso', () => {
  const live = new Set(), busy = 'Alt+B'
  const electron = { globalShortcut: { register: (k) => k !== busy && !!live.add(k), unregister: (k) => live.delete(k) } }
  const p = new Panel({ read: async () => ({}), electron }); p.on = true; live.add(p.shortcut)
  for (const bad of ['A', 'Shift+A', 'Control', 'Control+Escape', '', busy]) assert.equal(p.setShortcut(bad), false, bad)
  assert.deepEqual([...live], ['Control+F10'])
  for (const ok of ['F9', 'Alt+Shift+M', 'Control+num5', 'Insert']) assert.equal(p.setShortcut(ok), true, ok)
  assert.deepEqual([...live], ['Insert'])
})

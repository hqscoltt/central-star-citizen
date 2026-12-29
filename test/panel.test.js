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
test('painel: bugs, relatos e cantos da tela', () => {
  const m = { id: 1, title: 'X', state: 'active', objectives: [], blueprints: ['Y'], issues: [{ title: 'en', pt: { title: 'pt' } }, { title: 'novo' }], reports: [{ problem: 'p', fix: 'f' }] }
  const v = panelView({ missions: [m] })
  assert.deepEqual([v.bugs, v.tips, v.rewards], [['pt', 'novo'], [{ problem: 'p', fix: 'f' }], ['Blueprint']])
  const area = { x: 0, y: 0, width: 1920, height: 1080 }
  assert.deepEqual([place('cima-direita', area).x, place('baixo-esquerda', area).x, place('baixo-esquerda', area).y], [1536, 24, 536])
})
test('painel: desligado não cria janela nem atalho', () => {
  let used = 0; const electron = { globalShortcut: { register: () => { used++ }, unregister: () => {} }, BrowserWindow: class { constructor() { used++ } } }
  const p = new Panel({ read: () => ({}), electron }); p.set({ corner: 'baixo-direita' }); p.test()
  assert.equal(used, 0); assert.ok(!p.win)
})

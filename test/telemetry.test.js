const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path')
const { Telemetry, trackedContract } = require('../src/telemetry')
const { MissionLog, buildLabels } = require('../src/missions')
const { setTelemetry, telemetryPass, setLanguage } = require('../src/game')
const { panelView } = require('../src/panel')
const { frame, fakeGame } = require('./fake-game')
const until = async (f) => { for (let i = 0; i < 150; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 10)) } assert.fail('demorou demais: ' + f) }
const A = { contractId: 'aaa', title: 'Resgate', objective: 'Vá até Área 18' }, B = { contractId: 'bbb', title: 'Entrega', objective: '' }

test('telemetria: segue a troca da rastreada, quadros partidos, revisões e queda', async () => {
  const g = fakeGame('certa'), port = await g.listen(), t = new Telemetry({ port, retry: 30 })
  t.set('certa'); await until(() => g.streams.size)
  const f = frame({ revision: 1, details: A }); g.send(f.subarray(0, 9)); await new Promise((r) => setTimeout(r, 20)); g.send(f.subarray(9))
  await until(() => t.tracked); assert.deepEqual([t.state, t.tracked.contractId, t.tracked.title, t.tracked.objective, t.tracked.done, t.tracked.all], ['on', 'aaa', 'Resgate', 'Vá até Área 18', 1, 3])
  g.send(Buffer.concat([frame({ revision: 1 }), frame({ revision: 2 }), frame({ revision: 2, details: B }), frame({ revision: 2 })]))
  await until(() => t.tracked.title === 'Entrega')
  g.send(frame(null)); await until(() => !t.tracked)
  // Voltou a rastrear a mesma revisão: o jogo não repete os detalhes.
  g.send(frame({ revision: 2 })); await until(() => t.tracked?.title === 'Entrega')
  g.send(frame(null)); await until(() => !t.tracked); g.send(frame({ revision: 9 })); await new Promise((r) => setTimeout(r, 30)); assert.equal(t.tracked, null)
  for (const s of g.streams) s.session.destroy()
  await until(() => t.state === 'waiting'); await until(() => t.state === 'waiting' && g.streams.size); g.send(frame(null)); await until(() => t.state === 'on')
  assert.ok(g.paths.every((p) => p.endsWith('/TelemetryStream')), 'só leitura')
  t.set(''); assert.deepEqual([t.state, t.tracked], ['off', null]); g.close()
})

test('telemetria: senha recusada não insiste; jogo fechado espera; lixo não derruba', async () => {
  const g = fakeGame('certa'), port = await g.listen(), t = new Telemetry({ port, retry: 15 })
  t.set('errada'); await until(() => t.state === 'denied'); await new Promise((r) => setTimeout(r, 80)); assert.equal(g.paths.length, 1)
  t.set('certa'); await until(() => g.streams.size); g.send(Buffer.from([0, 0, 0, 0, 3, 255, 255, 255])); await until(() => g.paths.length >= 3)
  t.set(''); g.close()
  const u = new Telemetry({ port: 1, retry: 10 }); u.set('x'); await new Promise((r) => setTimeout(r, 60)); assert.equal(u.state, 'waiting'); u.set('')
  assert.throws(() => trackedContract(Buffer.from([50, 200])))
})

test('acha no log a missão rastreada, pelo contrato e pelo título', () => {
  const log = new MissionLog(buildLabels()), id = (n) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`
  const note = (n, t) => log.line(`<2026-12-29T02:05:38.444Z> [Notice] <SHUDEvent_OnNotification> Added notification "${t}" [1] to queue. New queue size: 2, MissionId: [${id(n)}], ObjectiveId: [] [Team]`)
  const mark = (n, c) => log.line(`<2026-12-29T02:05:38.205Z> [Notice] <CLocalMissionPhaseMarker::CreateMarker> Creating objective marker: missionId [${id(n)}], generator name [X], contract [Y], contractDefinitionId[${id(c)}], objectiveId [z]`)
  mark(1, 7); note(1, 'Contract Accepted: Courier <EM4>[BP]</EM4>: '); note(1, 'New Objective: Go to A: ')
  mark(2, 7); note(2, 'Contract Accepted: Courier <EM4>[BP]</EM4>: '); note(2, 'New Objective: Go to B: ')
  note(3, 'Contract Accepted: Bounty: ')
  assert.equal(log.find({ contractId: id(7).toUpperCase(), title: 'Courier [BP]', objective: 'Go to A' }), id(1))
  assert.equal(log.find({ contractId: id(7), title: 'Courier [BP]', objective: '' }), id(2))
  assert.equal(log.find({ contractId: id(9), title: 'BOUNTY', objective: '' }), id(3))
  assert.equal(log.find({ contractId: '', title: '', objective: '' }), ''); assert.equal(log.find(null), '')
  log.line(`<2026-12-29T02:06:00.000Z> <MissionEnded> mission_id ${id(3)} - mission_state MISSION_STATE_COMPLETED`)
  assert.equal(log.find({ contractId: '', title: 'Bounty' }), '')
})

test('sobreposição mostra a rastreada, mesmo com novidade em outra', () => {
  const m = (title, touched, tracked) => ({ title, touched, tracked, state: 'active', objectives: [], blueprints: [], issues: [], reports: [] })
  const v = panelView({ missions: [m('Nova', 9), m('Rastreada', 1, true), m('Velha', 2)] })
  assert.deepEqual([v.title, v.tracked, v.others], ['Rastreada', true, ['Nova', 'Velha']]); assert.equal(panelView({ missions: [m('Nova', 9), m('Velha', 2)] }).title, 'Nova')
})

test('user.cfg: liga e desliga só as linhas da telemetria', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'central-')), cfg = () => fs.readFileSync(path.join(dir, 'user.cfg'), 'utf8')
  setLanguage(dir, true); const before = cfg(); setTelemetry(dir, 'abc123')
  assert.equal(telemetryPass(dir), 'abc123'); assert.match(cfg(), /server\.game\.telemetry\.enabled = 1/); assert.doesNotMatch(cfg(), /actions/)
  setTelemetry(dir, ''); assert.equal(cfg(), before); fs.rmSync(dir, { recursive: true })
})

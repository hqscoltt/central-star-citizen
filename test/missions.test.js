const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs'), os = require('os'), path = require('path')
const m = require('../src/missions')
const A = '11111111-2222-3333-4444-555555555555', B = 'aaaaaaaa-2222-3333-4444-555555555555'
const note = (text, id) => `<2026-12-28T12:00:00.000Z> [Notice] <SHUDEvent_OnNotification> Added notification "${text}: " [5] to queue. New queue size: 1, MissionId: [${id}], ObjectiveId: [] [Team_CoreGameplayFeatures][Missions][Comms]`
const PT = new Map([['mobiGlas_ui_MissionEvent_Activated', 'CONTRATO ACEITO: %s'], ['mobiGlas_ui_ObjectiveEvent_Activated', 'NOVO OBJETIVO: %s'], ['mobiGlas_ui_ObjectiveEvent_Complete', 'OBJETIVO CONCLUÍDO: %s']])

test('missão aceita, objetivos e fim, com avisos em português e em inglês', () => {
  const log = new m.MissionLog(m.buildLabels(PT))
  log.line('<2026-12-28T11:59:00.000Z> [Notice] <Join PU> address[1.2.3.4] port[1] shard[pub_sa_01] locationId[1]')
  log.line(note('Contrato Aceito: Resgate em Lorville', A))
  log.line(note('Novo Objetivo: Vá até Lorville', A))
  log.line(note('Objetivo Concluído: Vá até Lorville', A))
  log.line(note('Contract Accepted: Kill "Big" Bob', B))
  log.line(`<2026-12-28T12:30:00.000Z> [Notice] <MissionEnded> Received MissionEnded push message for: mission_id ${A} - mission_state MISSION_STATE_COMPLETED [x]`)
  log.line(`<2026-12-28T12:31:00.000Z> [Notice] <EndMission> Ending mission. MissionId[${B}] Player[x] CompletionType[Abandon]`)
  const [b, a] = log.list()
  assert.equal(log.shard, 'pub_sa_01')
  assert.deepEqual([a.title, a.state, a.objectives], ['Resgate em Lorville', 'complete', [{ text: 'Vá até Lorville', state: 'complete', en: false }]])
  assert.deepEqual([b.title, b.state], ['Kill "Big" Bob', 'withdrawn'])
})

test('avisos sem missão e linhas estranhas são ignorados', () => {
  const log = new m.MissionLog(m.buildLabels(PT))
  log.line(note('Received Blueprint: X', '00000000-0000-0000-0000-000000000000'))
  log.line(note('Contract Accepted: X', '00000000-0000-0000-0000-000000000000'))
  log.line('lixo'); log.line('')
  assert.equal(log.list().length, 0)
})

test('leitor: linha pela metade, acentos cortados e log novo', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sct-')), 'Game.log')
  const log = new m.MissionLog(m.buildLabels(PT)), r = new m.LogReader(log)
  assert.equal(r.read(file), false)
  const data = Buffer.from(note('Contrato Aceito: Missão É', A) + '\r\n')
  const cut = data.indexOf(Buffer.from('É')) + 1
  fs.writeFileSync(file, data.subarray(0, cut)); r.read(file)
  assert.equal(log.list().length, 0)
  fs.appendFileSync(file, data.subarray(cut)); r.read(file)
  assert.equal(log.list()[0].title, 'Missão É')
  fs.writeFileSync(file, 'novo\n'); r.read(file)
  assert.equal(log.list().length, 0)
})

test('título com partes variáveis acha o texto certo', () => {
  const t = new m.TitleIndex(new Map([['X_Title_001', 'Resgate em ~mission(Location)'], ['Y_title', '~mission(A)'], ['Z_Title', 'Resgate'], ['X_Title_002', 'Resgate em ~mission(Location)']]))
  assert.deepEqual(t.find('Resgate em Lorville'), ['X_Title_001', 'X_Title_002'])
  assert.deepEqual(t.find('resgate'), ['Z_Title'])
  assert.deepEqual(t.find('Outra coisa'), [])
})

test('bugs oficiais: lê a seção e reconhece a missão mesmo com erro de digitação', () => {
  const html = '<h1>Ships</h1><h2>a</h2><p>x</p><h1 id="z">Mission Issues</h1><h2 id="q">Mission Targets for the &quot;Repel Raid on Orision&quot; Mission</h2><p>Não <strong>aparecem</strong>.</p><p><a href="#t">Back to top.</a></p><h2>Outro</h2><p>y</p><h1>Fim</h1><h2>n</h2>'
  const list = m.parseKnownIssues(html)
  assert.deepEqual(list.map((x) => [x.title, x.text]), [['Mission Targets for the "Repel Raid on Orision" Mission', 'Não aparecem.'], ['Outro', 'y']])
  assert.equal(m.matchIssues(list, ['Repel Raid on Orison']).length, 1)
  assert.equal(m.matchIssues(list, ['Raid the bunker']).length, 0)
})
test('descrição da missão vira resumo e números de dificuldade', () => {
  const { missionFacts } = require('../src/missions')
  const f = missionFacts('PARA JÁ\\n\\n**DETALHES DO CONTRATO** \\nLOCAL DE COLETA – Vá até <EM4>~mission(Location|Address)</EM4>.\\n~mission(Contractor|SignOff)\\n\\n<EM3>POTENCIAIS BLUEPRINTS</EM3>\\n- X\\n<EM3>DETALHES DA MISSÃO</EM3>\\n<EM4>Tipo de Missão:</EM4> Cadeia\\n<EM4>Dificuldade (1-7):</EM4> Combate 1/7 | Risco 6/7\\n<EM4>Hostis:</EM4> Alvos x4')
  assert.deepEqual(f, { brief: [{ label: '', text: 'PARA JÁ' }, { label: 'Local de coleta', text: 'Vá até [local].' }], levels: [{ name: 'Combate', n: 1 }, { name: 'Risco', n: 6 }], type: 'Cadeia', hostiles: 'Alvos x4', allies: '' })
  assert.deepEqual(missionFacts('<EM4>Dificuldade (1-7):</EM4> 2/7').levels, [{ name: 'Geral', n: 2 }]); assert.deepEqual(missionFacts('').levels, [])
})

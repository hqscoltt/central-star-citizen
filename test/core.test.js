const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs'), os = require('os'), path = require('path')
const c = require('../src/core'), game = require('../src/game'), ai = require('../src/ai')

test('revisão troca só a linha certa e preserva BOM, ",P" e CRLF', () => {
  const src = '\uFEFFa=1\r\nb,P=dois=2\r\nc=3'
  const r = c.applyRevisions(src, { a: { pt: 'x' }, b: { pt: 'l1\nl2' } })
  assert.equal(r.text, '\uFEFFa=x\r\nb,P=l1\\nl2\r\nc=3')
  assert.equal(r.applied, 2)
  assert.equal(c.applyRevisions(src, {}).text, src)
})

test('chaves com nome de método do objeto não contam como revisão', () => {
  assert.equal(c.applyRevisions('toString=1', { a: { pt: 'x' } }).text, 'toString=1')
})

test('códigos do jogo: acusa falta e repetição, ignora maiúsculas', () => {
  assert.deepEqual(c.missingTokens('Go ~mission(Ship) %s %s', 'Vá ~mission(ship) %s'), ['%s'])
  assert.deepEqual(c.missingTokens('<EM4>x</EM4>', '<EM4>y</EM4>'), [])
})

test('user.cfg: mantém o resto, troca e remove', () => {
  const cfg = 'r_VSync = 0\r\ng_language = english\r\n'
  const on = c.setCfg(cfg, { g_language: c.PT, g_languageAudio: 'english' })
  assert.equal(on, 'r_VSync = 0\r\ng_language = portuguese_(brazil)\r\ng_languageAudio = english\r\n')
  assert.equal(c.getCfg(on, 'g_language'), c.PT)
  assert.equal(c.setCfg(on, { g_language: null, g_languageAudio: null }), 'r_VSync = 0\r\n')
  assert.equal(c.setCfg('a = 1', { b: '2' }), 'a = 1\r\nb = 2\r\n')
})

test('instalar, desativar e remover numa pasta de jogo falsa', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sct-'))
  const dir = path.join(root, 'LIVE')
  fs.mkdirSync(path.join(dir, 'Bin64'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'user.cfg'), 'r_VSync = 0\r\n')
  assert.ok(game.isRoot(root))
  game.install(dir, 'k=v')
  assert.equal(game.channels(root)[0].active, true)
  assert.equal(fs.readFileSync(path.join(dir, 'user.cfg.backup-central'), 'utf8'), 'r_VSync = 0\r\n')
  game.setLanguage(dir, false)
  assert.deepEqual([game.channels(root)[0].installed, game.channels(root)[0].active], [true, false])
  game.uninstall(dir)
  assert.equal(game.channels(root)[0].installed, false)
  assert.equal(fs.readFileSync(path.join(dir, 'user.cfg'), 'utf8'), 'r_VSync = 0\r\n')
  fs.rmSync(root, { recursive: true })
})

test('blueprints saem da descrição da missão', () => {
  const m = c.parseIni('X_Desc_001,P=Oi.\\n\\n<EM3>POTENCIAIS BLUEPRINTS</EM3>\\n- Arma A\\n- Arma B\\n\\n<EM3>DETALHES DA MISSÃO</EM3>\\n<EM4>Tipo de Missão:</EM4> Padrão\\n<EM4>Blueprints como recompensa:</EM4> Garantido\nX_Title_001=Ache ~mission(Ship|Name)')
  const r = c.extractBlueprints(m)
  assert.deepEqual(r.items, [{ name: 'Arma A', missions: [0] }, { name: 'Arma B', missions: [0] }])
  assert.equal(r.missions[0].title, 'Ache [Ship]')
  assert.equal(r.missions[0].chance, 'Garantido')
})

test('resposta da IA: descarta id inventado e tradução sem código', () => {
  const r = ai.checkReply([{ key: 'a', en: 'Hi %s' }, { key: 'b', en: 'Bye' }, { key: 'c', en: 'No' }],
    { translations: [{ id: 'a', pt: 'Oi' }, { id: 'b', pt: 'Tchau' }, { id: 'zzz', pt: 'x' }] })
  assert.deepEqual(r.ok, { b: 'Tchau' })
  assert.deepEqual(r.rejected.map((x) => x.key).sort(), ['a', 'c'])
})

test('IA: pedido no formato certo e parada fora do normal vira erro', async () => {
  let sent
  const fake = (stop_reason) => ({ beta: { messages: { stream: (p) => { sent = p; return { finalMessage: async () => ({ stop_reason, usage: { input_tokens: 1, output_tokens: 2 }, content: [{ type: 'text', text: '{"translations":[{"id":"a","pt":"Oi"}]}' }] }) } } } } })
  const r = await ai.translate('k', 'claude-opus-5-6', [{ key: 'a', en: 'Hi' }], fake('end_turn'))
  assert.deepEqual(r.ok, { a: 'Oi' })
  assert.equal(sent.model, 'claude-opus-5-6')
  await assert.rejects(ai.translate('k', 'x', [{ key: 'a', en: 'Hi' }], fake('max_tokens')), /max_tokens/)
})

test('busca nos discos: acha jogo e launcher em pasta fora do comum', async () => {
  const fs = require('fs'), os = require('os'), path = require('path'), g = require('../src/game')
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-')), j = path.join(d, 'Meus', 'Jogos', 'Espaço'), l = path.join(d, 'Coisas', 'RSI')
  fs.mkdirSync(path.join(j, 'LIVE', 'Bin64'), { recursive: true }); fs.mkdirSync(l, { recursive: true }); fs.writeFileSync(path.join(l, 'RSI Launcher.exe'), '')
  assert.deepEqual(await g.searchDisks([d]), { root: j, launcher: path.join(l, 'RSI Launcher.exe') })
  await fs.promises.rm(path.join(j, 'LIVE'), { recursive: true }); assert.equal((await g.searchDisks([d])).root, '')
  await fs.promises.rm(d, { recursive: true })
})

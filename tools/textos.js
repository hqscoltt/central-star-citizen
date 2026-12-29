// Tradução dos textos novos de um patch. Só lê o jogo; nada aqui vai dentro do programa instalado.
//   node tools/textos.js novos            lista o que mudou desde a última leitura e ainda não tem tradução
//   node tools/textos.js frases           lista frases que a base do Nxzzin ainda tem em inglês
//   node tools/textos.js juntar x.json    confere { chave: "português" } e coloca em src/extras.json
//   node tools/textos.js guardar          guarda a versão atual do jogo como ponto de partida
const fs = require('fs'), path = require('path')
const core = require('../src/core'), game = require('../src/game'), { readTexts } = require('../src/p4k'), { diffGame, isNew } = require('../src/patch')
const NX = 'https://nxzzin.github.io/Star-Translator/Versions/PTBR/global.ini'
const DIR = path.join(__dirname, '..', '..', 'textos-do-jogo'), EXTRAS = path.join(__dirname, '..', 'src', 'extras.json')
const at = (f) => path.join(DIR, f)

async function main([cmd, arg]) {
  fs.mkdirSync(DIR, { recursive: true })
  const L = 'Data\\Localization\\', EN = L + 'english\\global.ini', PT = L + 'portuguese_(brazil)\\global.ini'
  const r = await readTexts(path.join(game.findRoot(), 'LIVE', 'Data.p4k'), [EN, PT])
  const en = core.parseIni(r[EN]), rsi = core.parseIni(r[PT] || ''), extras = JSON.parse(fs.readFileSync(EXTRAS, 'utf8'))
  if (cmd === 'juntar') {
    const bad = []
    for (const [k, pt] of Object.entries(JSON.parse(fs.readFileSync(arg, 'utf8')))) {
      const missing = en.has(k) && typeof pt === 'string' && pt.trim() ? core.missingTokens(en.get(k), pt) : ['chave ou texto inválido']
      if (missing.length) bad.push(`${k}: ${missing.join(' ')}`)
      else extras[k] = { en: en.get(k), pt: core.oneLine(pt) }
    }
    for (const k of Object.keys(extras)) if (extras[k].en !== en.get(k)) delete extras[k]
    fs.writeFileSync(EXTRAS, JSON.stringify(extras, null, 1) + '\n')
    return console.log(`${Object.keys(extras).length} textos nossos. Recusados: ${bad.length}\n${bad.join('\n')}`)
  }
  const res = await fetch(NX)
  if (!res.ok) throw new Error('a tradução do Nxzzin não abriu: ' + res.status)
  const nxText = await res.text(), nx = core.parseIni(nxText)
  if (!core.looksLikeTranslation(nxText)) throw new Error('a tradução do Nxzzin veio incompleta')
  if (cmd === 'guardar') {
    fs.writeFileSync(at('en.ini'), r[EN]); fs.writeFileSync(at('nx.ini'), nxText)
    return console.log(`Guardado: ${en.size} textos do jogo.`)
  }
  if (cmd !== 'novos' && cmd !== 'frases') throw new Error('use: novos, frases, juntar ou guardar')
  const read = (f) => core.parseIni(fs.readFileSync(at(f), 'utf8'))
  const changes = cmd === 'novos' ? diffGame(read('en.ini'), en, read('nx.ini')) : {}
  const out = {}
  for (const [k, v] of en) {
    if (!v.trim() || extras[k]?.en === v || /PLACEHOLDER|^PH\b|DO NOT USE/i.test(v)) continue
    if (cmd === 'novos' ? !isNew(changes, k, nx.get(k)) : !core.isUntranslated(v, nx.get(k))) continue
    out[k] = { en: v, nx: nx.get(k), rsi: rsi.get(k) }
  }
  fs.writeFileSync(at('para-traduzir.json'), JSON.stringify(out, null, 1))
  console.log(`${Object.keys(out).length} textos, ${Object.values(out).reduce((n, x) => n + x.en.length, 0)} letras: ${at('para-traduzir.json')}`)
}
main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1) })

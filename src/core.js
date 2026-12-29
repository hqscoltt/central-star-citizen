// Funções puras: leitura do global.ini, revisões, user.cfg e blueprints. Sem Electron, para dar para testar.
const PT = 'portuguese_(brazil)'

const cleanKey = (k) => k.replace(/,P$/, '')

/** Lê o global.ini. A chave volta sem o sufixo ",P" (marca de plural/formatação do jogo). */
function parseIni(text) {
  const map = new Map()
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const i = line.indexOf('=')
    if (i > 0) map.set(cleanKey(line.slice(0, i)), line.slice(i + 1))
  }
  return map
}

/** Um download cortado ou uma página de erro não pode ir parar na pasta do jogo. */
function looksLikeTranslation(text) {
  const map = parseIni(text)
  return map.size > 50000 && map.has('Frontend_PU_Version')
}

/** Troca só as linhas revisadas; todo o resto do arquivo (BOM, ordem, quebras) fica idêntico. */
function applyRevisions(text, revisions) {
  if (!Object.keys(revisions).length) return { text, applied: 0 }
  let applied = 0
  const out = text.split('\n').map((line) => {
    const i = line.indexOf('=')
    if (i <= 0) return line
    const key = cleanKey(line.slice(0, i).replace(/^\uFEFF/, ''))
    if (!Object.hasOwn(revisions, key)) return line
    applied++
    return line.slice(0, i + 1) + oneLine(revisions[key].pt) + (line.endsWith('\r') ? '\r' : '')
  })
  return { text: out.join('\n'), applied }
}

/** No arquivo do jogo a quebra de linha é o texto \n; uma quebra real estragaria as linhas seguintes. */
const oneLine = (s) => s.replace(/\r?\n/g, '\\n')

/** Pedaços que o jogo substitui ou interpreta: ~mission(x), %s, %ls, <EM4>, </EM4>. */
function tokens(s) {
  return (s.match(/~\w+\([^)]*\)|%[-+0-9.]*(?:ls|[a-zA-Z])|<\/?\w+>/g) || []).map((t) => t.toLowerCase())
}

/** Lista os códigos do inglês que sumiram do português (contando repetições). */
function missingTokens(en, pt) {
  const have = tokens(pt)
  return tokens(en).filter((t) => {
    const i = have.indexOf(t)
    if (i < 0) return true
    have.splice(i, 1)
    return false
  })
}

/** Frase em inglês igual nos dois arquivos. Nomes próprios curtos ficam de fora. */
function isUntranslated(en, pt) {
  return en === pt && /[a-z]{3,} [a-z]{2,} [a-z]{2,}/.test(en)
}

function setCfg(text, values) {
  let out = text
  for (const [key, value] of Object.entries(values)) {
    const re = new RegExp(`^[ \\t]*${key}[ \\t]*=[^\\r\\n]*`, 'gim')
    if (value === null) {
      out = out.replace(new RegExp(`^[ \\t]*${key}[ \\t]*=[^\\r\\n]*(\\r?\\n|$)`, 'gim'), '')
    } else if (re.test(out)) {
      out = out.replace(re, `${key} = ${value}`)
    } else {
      out += (out && !out.endsWith('\n') ? '\r\n' : '') + `${key} = ${value}\r\n`
    }
  }
  return out
}

function getCfg(text, key) {
  const m = text.match(new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*([^\\r\\n]*)`, 'im'))
  return m ? m[1].trim() : ''
}

const plain = (s) => s.replace(/<\/?\w+>/g, '').replace(/~\w+\(([^)|]*)[^)]*\)/g, '[$1]').replace(/\\n/g, ' ').replace(/\s+/g, ' ').trim()

function findTitle(key, map) {
  for (const [from, to] of [[/desc(ription)?/i, 'Title'], [/desc(ription)?/i, 'title']]) {
    const k = key.replace(from, to)
    if (k !== key && map.get(k)) return plain(map.get(k))
  }
  return key.replace(/_?desc(ription)?/i, '').replace(/_\d+$/, '').replace(/_/g, ' ').trim()
}

/** As descrições das missões trazem um bloco "POTENCIAIS BLUEPRINTS"; aqui ele vira uma lista pesquisável. */
function extractBlueprints(map) {
  const items = new Map()
  const missions = []
  for (const [key, value] of map) {
    const start = value.search(/<EM3>POTENCIAIS BLUEPRINTS<\/EM3>/i)
    if (start < 0) continue
    const lines = value.slice(start).split('\\n')
    const names = []
    for (const line of lines.slice(1)) {
      if (/<EM3>/.test(line)) break
      const m = line.match(/^\s*-\s*(.+?)\s*$/)
      if (m) names.push(plain(m[1]))
    }
    const field = (label) => {
      const l = lines.find((x) => x.startsWith(`<EM4>${label}`))
      return l ? plain(l.slice(l.indexOf('</EM4>') + 6)) : ''
    }
    const id = missions.length
    missions.push({
      key,
      title: findTitle(key, map),
      type: field('Tipo de Missão'),
      difficulty: field('Dificuldade'),
      hostiles: field('Hostis'),
      chance: field('Blueprints como recompensa')
    })
    for (const n of new Set(names)) {
      if (!items.has(n)) items.set(n, [])
      items.get(n).push(id)
    }
  }
  return {
    missions,
    items: [...items].map(([name, ids]) => ({ name, missions: ids })).sort((a, b) => a.name.localeCompare(b.name))
  }
}

module.exports = { PT, parseIni, looksLikeTranslation, applyRevisions, oneLine, missingTokens, isUntranslated, setCfg, getCfg, extractBlueprints }

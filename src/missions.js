// Lê o Game.log (só leitura) e monta a lista de missões da sessão.
const fs = require('fs')
const crypto = require('crypto')
const { parseIni } = require('./core')

const EVENTS = {
  mobiGlas_ui_MissionEvent_Activated: 'accepted', mobiGlas_ui_Mission_Shared: 'accepted',
  mobiGlas_ui_MissionEvent_Complete: 'complete', mobiGlas_ui_MissionEvent_Fail: 'failed', mobiGlas_ui_MissionEvent_Deactivate: 'withdrawn',
  mobiGlas_ui_ObjectiveEvent_Activated: 'objNew', mobiGlas_ui_ObjectiveEvent_Complete: 'objComplete',
  mobiGlas_ui_ObjectiveEvent_Fail: 'objFailed', mobiGlas_ui_ObjectiveEvent_Deactivated: 'objWithdrawn'
}
const ENGLISH = parseIni(`mobiGlas_ui_MissionEvent_Activated=Contract Accepted:
mobiGlas_ui_Mission_Shared=Contract Shared:
mobiGlas_ui_MissionEvent_Complete=Contract Complete:
mobiGlas_ui_MissionEvent_Fail=Contract Failed:
mobiGlas_ui_MissionEvent_Deactivate=Contract Withdrawn:
mobiGlas_ui_ObjectiveEvent_Activated=New Objective:
mobiGlas_ui_ObjectiveEvent_Complete=Objective Complete:
mobiGlas_ui_ObjectiveEvent_Fail=Objective Failed:
mobiGlas_ui_ObjectiveEvent_Deactivated=Objective Withdrawn:`)

const strip = (s) => s.replace(/<\/?\w+>/g, '').replace(/\\n/g, ' ').replace(/\s+/g, ' ').trim()
const plain = (s) => strip(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** O aviso do jogo sai no log já traduzido, então os rótulos vêm dos próprios arquivos de tradução. */
function buildLabels(...maps) {
  const labels = new Map()
  for (const map of [ENGLISH, ...maps]) for (const [key, event] of Object.entries(EVENTS)) {
    const text = (map.get(key) || '').split(/%\w+/)[0].trim().toLowerCase()
    // O terceiro item diz se o aviso está em inglês: é assim que se sabe se a missão precisa de tradução.
    if (text && !labels.has(text)) labels.set(text, [event, map === ENGLISH])
  }
  return [...labels].map(([text, v]) => [text, ...v]).sort((a, b) => b[0].length - a[0].length)
}

class MissionLog {
  constructor(labels) { this.labels = labels; this.turn = 0; this.reset() }
  reset() { this.missions = new Map(); this.contracts = new Map(); this.shard = ''; this.known = 0 }

  get(id, title, at) {
    if (!this.missions.has(id)) this.missions.set(id, { id, title: title || '', state: 'active', at, objectives: [] })
    return this.missions.get(id)
  }

  line(line) {
    const at = line.match(/^<([\d-]+T[\d:.]+Z)>/)?.[1] || ''
    if (line.includes('<Join PU>')) {
      const shard = line.match(/shard\[([^\]]+)\]/)
      if (shard) this.shard = shard[1]
      return
    }
    // O marcador liga a missão ao número do contrato, o mesmo que a telemetria informa.
    if (line.includes('<CLocalMissionPhaseMarker::CreateMarker>')) {
      const m = line.match(/missionId \[([0-9a-f-]{36})\].*contractDefinitionId\s*\[([0-9a-f-]{36})\]/i)
      if (m) this.contracts.set(m[1], m[2].toLowerCase())
      return
    }
    if (line.includes('<MissionEnded>')) {
      const m = line.match(/mission_id\s+([0-9a-f-]{36}).*mission_state MISSION_STATE_(COMPLETED|FAILED|WITHDRAWN)\b/i)
      if (m) this.end(m[1], { COMPLETED: 'complete', FAILED: 'failed', WITHDRAWN: 'withdrawn' }[m[2].toUpperCase()], at)
      return
    }
    if (line.includes('<EndMission>')) {
      const id = line.match(/MissionI[dD]\[([0-9a-f-]{36})\]/)
      if (id && line.includes('CompletionType[Abandon]')) this.end(id[1], 'withdrawn', at)
      return
    }
    if (!line.includes('Added notification "')) return
    const m = line.match(/Added notification "(.*)" \[\d+\] to queue.*MissionI[dD]: \[([^\]]*)\]/)
    if (!m || !m[2] || /^[0-]+$/.test(m[2])) return
    const text = m[1].trim()
    const found = this.labels.find(([label]) => text.toLowerCase().startsWith(label))
    if (!found) return
    this.known++
    const id = m[2]
    const rest = strip(text.slice(found[0].length)).replace(/\s*:\s*$/, '')
    const event = found[1]
    // A última missão com novidade é a que aparece no painel.
    if (event === 'accepted' || event.startsWith('obj')) this.get(id, '', at).touched = ++this.turn
    if (event === 'accepted') { const x = this.get(id, rest, at); x.title = rest || x.title; x.en = found[2]; x.state = 'active' }
    else if (event.startsWith('obj')) {
      const mission = this.get(id, '', at)
      const state = event.slice(3).toLowerCase()
      const old = mission.objectives.find((o) => o.text === rest && (state === 'new' ? o.state !== 'new' : o.state === 'new')) || mission.objectives.find((o) => o.text === rest)
      if (old) old.state = state
      else mission.objectives.push({ text: rest, state, en: found[2] })
    } else { this.end(id, event, at, rest) }
  }

  end(id, state, at, title) {
    // Fim de uma missão que não vimos começar não ajuda em nada.
    const m = this.missions.get(id)
    if (!m) return
    m.state = state
    m.endedAt = at
    if (!m.title && title) m.title = title
  }

  /** Qual missão do log é a rastreada no jogo. Dois contratos iguais se separam pelo título, pelo objetivo e pela novidade. */
  find(t) {
    if (!t) return ''
    const same = (a, b) => !!plain(b) && plain(a) === plain(b), id = (t.contractId || '').toLowerCase()
    const active = [...this.missions.values()].filter((m) => m.state === 'active')
    const byId = id ? active.filter((m) => this.contracts.get(m.id) === id) : []
    const score = (m) => (same(m.title, t.title) ? 2 : 0) + (m.objectives.some((o) => o.state === 'new' && same(o.text, t.objective)) ? 1 : 0)
    return (byId.length ? byId : active.filter((m) => same(m.title, t.title))).sort((a, b) => score(b) - score(a) || (b.touched || 0) - (a.touched || 0))[0]?.id || ''
  }

  list() { return [...this.missions.values()].reverse() }
}

/** Acompanha o arquivo lendo só o que foi acrescentado. Abre apenas para leitura. */
class LogReader {
  constructor(log) { this.log = log; this.file = ''; this.rewind() }
  rewind() { this.offset = 0; this.rest = Buffer.alloc(0); this.birth = 0; this.log.reset() }

  read(file) {
    if (file !== this.file) { this.file = file; this.rewind() }
    let stat
    try { stat = fs.statSync(file) } catch { if (this.offset) this.rewind(); return false }
    if (stat.size < this.offset || (this.birth && stat.birthtimeMs !== this.birth)) this.rewind()
    this.birth = stat.birthtimeMs
    if (stat.size === this.offset) return true
    const fd = fs.openSync(file, 'r')
    try {
      const chunk = Buffer.alloc(4 << 20)
      let n
      while ((n = fs.readSync(fd, chunk, 0, chunk.length, this.offset)) > 0) {
        this.offset += n
        const data = Buffer.concat([this.rest, chunk.subarray(0, n)])
        const end = data.lastIndexOf(10)
        this.rest = Buffer.from(data.subarray(end + 1))
        if (end >= 0) for (const l of data.toString('utf8', 0, end).split('\n')) this.log.line(l)
      }
    } finally { fs.closeSync(fd) }
    return true
  }
}

const HOLE = /~\w+\([^)]*\)|%\w+/g

/** Liga o nome que aparece no log ("Resgate em Lorville") ao texto do jogo ("Resgate em ~mission(Location)"). */
class TitleIndex {
  constructor(...maps) {
    this.exact = new Map()
    this.patterns = []
    for (const map of maps) for (const [key, value] of map) {
      if (!/title/i.test(key)) continue
      const title = strip(value)
      const literal = title.replace(HOLE, '').replace(/[^\p{L}\p{N}]/gu, '').length
      if (literal < 4) continue
      const low = title.toLowerCase()
      if (!this.exact.has(low)) this.exact.set(low, [])
      this.exact.get(low).push(key)
      if (title.search(HOLE) >= 0) {
        const re = new RegExp(`^${title.split(HOLE).map(escape).join('.+?')}$`, 'i')
        this.patterns.push({ re, key, literal })
      }
    }
    this.patterns.sort((a, b) => b.literal - a.literal)
  }

  find(title) {
    const t = strip(title)
    if (!t) return []
    const exact = this.exact.get(t.toLowerCase())
    if (exact) return [...new Set(exact)]
    const hit = this.patterns.find((p) => p.re.test(t))
    return hit ? [...new Set(this.patterns.filter((p) => p.re.source === hit.re.source).map((p) => p.key))] : []
  }
}

function descriptionKey(titleKey, map) {
  for (const to of ['Desc', 'desc', 'Description', 'description']) {
    const k = titleKey.replace(/title/i, to)
    if (map.get(k)) return k
  }
  return ''
}

const decode = (s) => s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;|&lsquo;/g, "'").replace(/&ldquo;|&rdquo;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

/** Página oficial de bugs conhecidos: pega só a parte de missões. */
function parseKnownIssues(html) {
  const start = html.search(/<h1[^>]*>(?:<[^>]+>|\s)*Mission Issues/i)
  if (start < 0) return []
  const next = html.indexOf('<h1', start + 4)
  const part = html.slice(start, next < 0 ? undefined : next)
  return part.split(/<h2/).slice(1).map((s) => {
    const [head, ...body] = s.split('</h2>')
    const title = decode(head.slice(head.indexOf('>') + 1)).replace(/\s+/g, ' ').trim()
    const text = decode(body.join('').replace(/<p><a href="#[\s\S]*?<\/p>/g, '').replace(/<\/p>|<\/li>/g, '\n')).split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l && !/^Back to top/i.test(l)).join('\n')
    return { title, text, hash: crypto.createHash('sha1').update(title + text).digest('hex').slice(0, 12) }
  }).filter((x) => x.title)
}

const words = (s) => s.toLowerCase().match(/\p{L}{4,}/gu) || []

/** O aviso oficial traz o nome da missão entre aspas; aceita uma palavra diferente (a página tem erros de digitação). */
function matchIssues(issues, englishTexts) {
  const have = new Set(words(englishTexts.join(' ')))
  return issues.filter((i) => {
    const name = words(i.title.match(/["“]([^"”]+)["”]/)?.[1] || '')
    const hits = name.filter((w) => have.has(w)).length
    return name.length >= 2 && hits >= Math.max(2, name.length - (name.length > 2 ? 1 : 0))
  })
}

/** Separa a descrição do jogo em partes para a tela: o resumo e os números de dificuldade. */
const BLANK = { location: 'local', address: 'local', destination: 'destino', targetname: 'alvo', item: 'item' }
function missionFacts(raw) {
  const lines = raw.split('\\n'), first = lines.findIndex((l) => /<EM3>(?:POTENCIAIS BLUEPRINTS|DETALHES DA MISSÃO)/i.test(l))
  const field = (label) => { const l = lines.find((x) => strip(x).startsWith(label)); return l ? strip(l).slice(label.length).replace(/^[^:]*:\s*/, '') : '' }
  const levels = [...field('Dificuldade').matchAll(/([\p{L} ]*?)\s*(\d)\/7/gu)].map(([, name, n]) => ({ name: name.trim() || 'Geral', n: Number(n) }))
  const brief = (first < 0 ? lines : lines.slice(0, first)).map((l) => {
    if (/^\s*~mission\([^)]*\)\s*$/.test(l)) return null // assinatura do contratante, que só o jogo sabe
    const t = strip(l.replace(/~\w+\(([^)|]*)[^)]*\)/g, (_, n) => `[${BLANK[n.toLowerCase().replace(/\d+$/, '')] || 'dado do jogo'}]`)).replace(/\*\*/g, '').trim()
    if (!t || /^detalhes do contrato$/i.test(t)) return null
    const m = t.match(/^([\p{Lu}][\p{Lu} ]{3,45}?)\s*[–-]\s*(.+)$/u)
    return m ? { label: m[1][0] + m[1].slice(1).toLowerCase(), text: m[2] } : { label: '', text: t }
  }).filter(Boolean)
  return { brief, levels, type: field('Tipo de Missão'), hostiles: field('Hostis'), allies: field('Aliados') }
}

module.exports = { missionFacts, buildLabels, MissionLog, LogReader, TitleIndex, descriptionKey, parseKnownIssues, matchIssues, strip }

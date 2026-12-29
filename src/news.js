// Notícias do jogo e da Central. Só páginas e feeds públicos, sem login.
const RSI = 'https://robertsspaceindustries.com'
const REPO = 'hqscoltt/central-star-citizen'
const CARDS = `https://raw.githubusercontent.com/${REPO}/main/cartoes.json`
const YOUTUBE = 'https://www.youtube.com/feeds/videos.xml?channel_id=UCTeLqJq1mXUX5WWoNXLmOIA'

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…' }
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e) => {
  if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? all
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''
})
const text = (html) => decode(decode(String(html || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<!--[\s\S]*?-->/g, ' ')).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
const cut = (s, max) => s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s

const UNITS = { minute: 6e4, hour: 36e5, day: 864e5, week: 6048e5, month: 2628e6, year: 31536e6 }
/** O site só mostra "4 days ago"; vira uma data aproximada. */
function ago(s, now = Date.now()) {
  const m = s.match(/(\d+|an?)\s+(minute|hour|day|week|month|year)s?\s+ago/i)
  return m ? now - (Number(m[1]) || 1) * UNITS[m[2].toLowerCase()] : /just now|second/i.test(s) ? now : 0
}

/** Lista de Comm-Links ou de Patch Notes do site da RSI. */
function parseHub(html, now) {
  return html.split(/<a\s+class="content-block2/).slice(1).map((b) => {
    const href = b.match(/href="(\/comm-link\/[^"]+?\/(\d+)-[^"]*)"/)
    const title = text((b.match(/class="title [^"]*">([\s\S]*?)<\/div>/) || [])[1])
    if (!href || !title) return null
    const image = (b.match(/url\('(https:\/\/[^']+)'\)/) || [])[1] || ''
    const body = text((b.match(/<div class="body">([\s\S]*?)<\/div>/) || [])[1])
    return { id: href[2], title, body: cut(body, 200), image, url: RSI + href[1], date: ago((b.match(/time_ago">([\s\S]*?)<\/div>/) || [])[1] || '', now) }
  }).filter(Boolean)
}

/** Destaques, como na aba Community do launcher: campanhas e novidades grandes, sem os textos de rotina. */
const ROUTINE = /^(\d+ from the community|q&a|this week|roadmap|behind the|jump point|traveler|inside|monthly|twitch|letter|introducing|subscriber|squadron 42 monthly|weekly)/i
function highlights(list) {
  const weight = (i) => /^alpha \d/i.test(i.title) ? 0 : /\b29\d\d\b/.test(i.title) ? 1 : 2
  return [...new Map(list.map((i) => [i.id, i])).values()].filter((i) => / [-–] /.test(i.title) && !ROUTINE.test(i.title))
    .sort((a, b) => weight(a) - weight(b)).slice(0, 10)
    .map((i) => { const [title, ...rest] = i.title.split(/ [-–] /); return { ...i, title, body: i.body || rest.join(' - ') } })
}

const blocks = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1])
const field = (xml, tag) => text((xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) || [])[1])

function parseYoutube(xml) {
  return blocks(xml, 'entry').map((e) => {
    const id = field(e, 'yt:videoId')
    return { id, title: field(e, 'title').replace(/^Star Citizen \| /, ''), body: cut(field(e, 'media:description'), 160), image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, url: `https://www.youtube.com/watch?v=${id}`, date: Date.parse(field(e, 'published')) || 0 }
  }).filter((v) => /^[\w-]{11}$/.test(v.id))
}

const STATUS_PT = { Resolved: 'Resolvido', 'Live Deployment': 'Atualização do jogo no servidor', 'RSI Platform Maintenance': 'Manutenção no site da RSI', 'Live Service Maintenance': 'Manutenção nos servidores do jogo', 'Live Services Disruption': 'Problema nos servidores do jogo' }
function parseStatus(xml) {
  return blocks(xml, 'item').slice(0, 5).map((i) => {
    const raw = field(i, 'title'), m = raw.match(/^(?:\[(\w+)\]\s*)?(.*)$/)
    return { id: field(i, 'guid'), title: `${STATUS_PT[m[2]] || m[2]}${m[1] ? ` (${(STATUS_PT[m[1]] || m[1]).toLowerCase()})` : ''}`, body: cut(field(i, 'description'), 200), url: field(i, 'link'), date: Date.parse(field(i, 'pubDate')) || 0 }
  }).filter((i) => i.id)
}

/**
 * Cartões do launcher (cartoes.json, no nosso GitHub): mesmos assuntos, com a arte e o recorte publicados pela RSI.
 * Atualizar esse arquivo muda os cartões de todo mundo sem precisar de versão nova.
 */
const ART = /^https:\/\/robertsspaceindustries\.com\/i\/[0-9a-f]{40}\/resize\([\w,]+\)\/source\.(?:webp|png)$/
function parseCards(json, tab, hub = []) {
  const str = (s, max) => cut(typeof s === 'string' ? s : '', max), art = (u) => ART.test(u) ? u : ''
  const cards = (Array.isArray(json[tab]) ? json[tab] : []).filter((c) => c?.title && safeUrl(c.url))
    .map((c) => ({ id: str(c.title, 80), title: str(c.title, 80), body: str(c.body, 200), action: str(c.action, 30), image: art(c.image), overlay: art(c.overlay), url: safeUrl(c.url), date: 0 }))
  // Campanha lançada depois do último ajuste do arquivo entra sozinha, na frente.
  return cards.length ? [...highlights(hub.filter((h) => Number(h.id) > (json.visto || Infinity))), ...cards] : []
}

function parseReleases(list) {
  return (Array.isArray(list) ? list : []).filter((r) => !r.draft && !r.prerelease).map((r) => ({
    id: r.tag_name, title: `Versão ${r.tag_name.replace(/^v/, '')}`, image: '', url: r.html_url, date: Date.parse(r.published_at) || 0,
    body: String(r.body || '').replace(/\r/g, '').replace(/[*`#]/g, '').replace(/^\s*-\s+/gm, '• ').trim()
  }))
}

const TEN_MIN = 10 * 6e4
const SOURCES = {
  links: { every: TEN_MIN, get: async (f) => parseHub(await f(`${RSI}/en/comm-link`)).slice(0, 8) },
  comunidade: { every: TEN_MIN, get: async (f) => { const [c, hub] = await Promise.all([f(CARDS), f(`${RSI}/en/comm-link`)]); return parseCards(JSON.parse(c), 'comunidade', parseHub(hub)) } },
  patch: { every: TEN_MIN, get: async (f) => parseHub(await f(`${RSI}/patch-notes`)) },
  videos: { every: 3 * TEN_MIN, get: async (f) => parseYoutube(await f(YOUTUBE)) },
  status: { every: TEN_MIN, get: async (f) => parseStatus(await f('https://status.robertsspaceindustries.com/index.xml')) },
  central: { every: 3 * TEN_MIN, get: async (f) => parseReleases(JSON.parse(await f(`https://api.github.com/repos/${REPO}/releases?per_page=15`))) },
  novatos: { every: TEN_MIN, get: async (f) => parseCards(JSON.parse(await f(CARDS)), 'novatos') }
}

async function download(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'central-star-citizen' }, signal: AbortSignal.timeout(25000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.text()
}

/** Guarda o que já baixou (serve sem internet) e chama onItems a cada leitura boa. */
class News {
  constructor(cache, { save, onItems, get = download }) {
    this.data = cache || {}
    Object.assign(this, { save, onItems, get, next: {} })
  }
  async refresh(now = Date.now()) {
    let changed = false
    await Promise.all(Object.entries(SOURCES).map(async ([key, src]) => {
      if (now < (this.next[key] || 0)) return
      this.next[key] = now + src.every
      try {
        const items = await src.get(this.get)
        if (!items.length) return
        // A data do site é aproximada: mantém a primeira que foi vista para não ficar mudando.
        const old = new Map((this.data[key] || []).map((i) => [i.id, i]))
        const list = items.map((i) => ({ ...i, date: old.get(i.id)?.date || i.date }))
        if (JSON.stringify(list) !== JSON.stringify(this.data[key])) { this.data[key] = list; changed = true }
        this.onItems(key, list)
      } catch { /* sem internet ou site fora do ar: fica com o que já tinha */ }
    }))
    if (changed) this.save(this.data)
    return changed
  }
}

const HOSTS = /^(?:[\w-]+\.)*robertsspaceindustries\.com$|^(?:www\.)?youtube\.com$/
function safeUrl(url) {
  try { const u = new URL(url); return u.protocol === 'https:' && (HOSTS.test(u.hostname) || (u.hostname === 'github.com' && u.pathname.startsWith(`/${REPO}/`))) ? u.href : '' } catch { return '' }
}

module.exports = { highlights, News, parseHub, parseYoutube, parseStatus, parseCards, parseReleases, ago, safeUrl, REPO }

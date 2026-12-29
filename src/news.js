// Notícias do jogo e da Central. Só páginas e feeds públicos, sem login.
const RSI = 'https://robertsspaceindustries.com'
const HELP = 'https://support.robertsspaceindustries.com'
const REPO = 'hqscoltt/central-star-citizen'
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

// Guias oficiais para quem está começando. O texto do guia é em inglês; aqui fica o resumo.
const GUIDES_PT = {
  360025028633: ['Primeiros passos no universo', 'O básico para sair do quarto, andar e voar pela primeira vez.'],
  360008166874: ['Jogando com amigos', 'Como criar um grupo e entrar no mesmo servidor.'],
  16444523494423: ['O que fazer no dia a dia', 'As atividades que o jogo oferece e como começar cada uma.'],
  360020925254: ['Como pousar a nave', 'Pedir pouso, achar o hangar e descer sem bater.'],
  360008918933: ['Missões e contratos', 'Onde pegar missões e como ganhar dinheiro com elas.'],
  360007262334: ['Equipando o personagem', 'Armas, armadura e itens que você precisa carregar.'],
  360006780033: ['Compras no universo', 'Lojas, terminais e onde comprar cada coisa.'],
  360034785754: ['Comércio de cargas', 'Comprar barato, transportar e vender mais caro.'],
  360008085873: ['Lugares do Star Citizen', 'Planetas, luas, estações e cidades.'],
  360002696273: ['Naves e veículos', 'Para que serve cada tipo de nave.'],
  360037987493: ['Opções de multijogador', 'Os modos do jogo para jogar com outras pessoas.'],
  360037490754: ['Lista para começar', 'Conta, pacote do jogo e instalação.'],
  115013373508: ['Instalar o RSI Launcher', 'Como baixar e instalar o launcher oficial.'],
  360042417374: ['Requisitos mínimos do PC', 'O que o seu computador precisa ter.'],
  115010056428: ['Criar uma conta RSI', 'Cadastro no site oficial.'],
  360038991694: ['Central de boas-vindas', 'Guias e vídeos oficiais para novatos.'],
  360048403193: ['Saindo de New Babbage', 'Do quarto até o hangar.'],
  360047674554: ['Saindo da Area18', 'Do quarto até o hangar.'],
  32579562665239: ['Saindo de Orison', 'Do quarto até o hangar.'],
  360048403313: ['Saindo de Lorville', 'Do quarto até o hangar.'],
  360039575113: ['Galactapedia', 'A enciclopédia oficial do universo do jogo.'],
  360006492734: ['As moedas do jogo', 'UEC, aUEC, REC e crédito da loja.'],
  360037988493: ['Participe da comunidade', 'Onde a comunidade se encontra.']
}
function parseGuides(json) {
  return (json.articles || []).filter((a) => !a.draft).sort((a, b) => a.position - b.position).map((a) => {
    const pt = GUIDES_PT[a.id]
    return { id: String(a.id), title: pt ? pt[0] : a.title, body: pt ? pt[1] : cut(text(a.body), 140), image: ((a.body || '').match(/<img[^>]+src="(https:\/\/support\.robertsspaceindustries\.com\/[^"]+)"/) || [])[1] || '', url: `${HELP}/hc/en-us/articles/${a.id}`, date: 0 }
  })
}

function parseReleases(list) {
  return (Array.isArray(list) ? list : []).filter((r) => !r.draft && !r.prerelease).map((r) => ({
    id: r.tag_name, title: `Versão ${r.tag_name.replace(/^v/, '')}`, image: '', url: r.html_url, date: Date.parse(r.published_at) || 0,
    body: String(r.body || '').replace(/\r/g, '').replace(/[*`#]/g, '').replace(/^\s*-\s+/gm, '• ').trim()
  }))
}

const TEN_MIN = 10 * 6e4
const SOURCES = {
  links: { every: TEN_MIN, get: async (f) => parseHub(await f(`${RSI}/en/comm-link`)) },
  comunidade: { every: 3 * TEN_MIN, get: async (f) => highlights((await Promise.all(['', '?page=2', '?page=3'].map(async (p) => parseHub(await f(`${RSI}/en/comm-link${p}`))))).flat()) },
  patch: { every: TEN_MIN, get: async (f) => parseHub(await f(`${RSI}/patch-notes`)) },
  videos: { every: 3 * TEN_MIN, get: async (f) => parseYoutube(await f(YOUTUBE)) },
  status: { every: TEN_MIN, get: async (f) => parseStatus(await f('https://status.robertsspaceindustries.com/index.xml')) },
  central: { every: 3 * TEN_MIN, get: async (f) => parseReleases(JSON.parse(await f(`https://api.github.com/repos/${REPO}/releases?per_page=15`))) },
  novatos: { every: 12 * 36e5, get: async (f) => (await Promise.all([360001757273, 360001757213].map(async (s) => parseGuides(JSON.parse(await f(`${HELP}/api/v2/help_center/en-us/sections/${s}/articles.json?per_page=30`)))))).flat() }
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

module.exports = { highlights, News, parseHub, parseYoutube, parseStatus, parseGuides, parseReleases, ago, safeUrl, REPO }

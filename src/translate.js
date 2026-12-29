// Põe em português a missão que o jogo escreveu em inglês, para quem joga sem a tradução instalada.
const { strip } = require('./missions')
const HOLE = /~\w+\([^)]*\)|%\w+/g
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const low = (s) => s.toLowerCase().replace(/[.:\s]+$/, '')
const tokens = (s) => [...s.matchAll(HOLE)].map(([t]) => (t.match(/\(([^|)]*)/)?.[1] || t).toLowerCase())

const shouts = (s) => s === s.toUpperCase() && s !== s.toLowerCase()

class Translator {
  constructor(pt, en) {
    this.exact = new Map()
    this.holes = []
    this.places = []
    this.cache = new Map()
    for (const [key, value] of en) {
      const to = pt.get(key)
      if (!to || value.length > 400) continue
      const from = strip(value), target = strip(to)
      if (!from || !target) continue
      if (/Location_Archtype/i.test(key)) this.places.push([new RegExp(`\\b${esc(from)}\\b`, 'g'), target])
      if (from.search(HOLE) < 0) {
        // O mesmo inglês pode ter mais de uma tradução: vale a que não ficou em inglês, com as mesmas maiúsculas e a mais usada.
        const k = low(from)
        if (!this.exact.has(k)) this.exact.set(k, new Map())
        const votes = this.exact.get(k)
        votes.set(target, { n: (votes.get(target)?.n || 0) + 1, as: [...votes.get(target)?.as || [], from] })
        continue
      }
      const parts = from.split(HOLE), weight = parts.join('').replace(/[^\p{L}\p{N}]/gu, '').length
      if (weight < 3) continue
      const names = tokens(from)
      if (tokens(target).some((t) => !names.includes(t))) continue
      this.holes.push({ from, target, names, weight, probe: parts.reduce((a, b) => b.trim().length > a.length ? b.trim() : a, '').toLowerCase().replace(/[.:\s]+$/, '') })
    }
    this.holes.sort((a, b) => b.weight - a.weight)
  }

  text(source, depth = 0) {
    const s = strip(source), k = low(s)
    if (!k) return source
    if (this.cache.has(k)) return this.cache.get(k)
    const votes = this.exact.get(k)
    let out = votes ? [...votes].sort(([x, a], [y, b]) => a.as.includes(x) - b.as.includes(y) || (shouts(x) !== shouts(s)) - (shouts(y) !== shouts(s)) || b.as.includes(s) - a.as.includes(s) || b.n - a.n)[0][0] : ''
    if (!out && depth < 3) for (const h of this.holes) {
      if (!k.includes(h.probe)) continue
      h.re ??= new RegExp(`^${low(h.from).split(HOLE).map(esc).join('(.+?)')}$`, 'i')
      const m = s.replace(/[.:\s]+$/, '').match(h.re)
      if (!m) continue
      const got = new Map(h.names.map((n, i) => [n, this.text(m[i + 1], depth + 1)]))
      out = h.target.replace(HOLE, (t) => got.get(tokens(t)[0]))
      if (!s.endsWith('.')) out = out.replace(/\.$/, '')
      break
    }
    // Nome de lugar: só o tipo muda ("Shubin Construction Site RZK-625"), como o jogo faz em português.
    if (!out) out = depth ? this.places.reduce((t, [re, to]) => t.replace(re, to), s) : s
    if (this.cache.size > 5000) this.cache.clear()
    this.cache.set(k, out)
    return out
  }
}
module.exports = { Translator }

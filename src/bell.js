// Sininho: guarda os avisos e nunca mostra de novo o que já apareceu.
const KINDS = { comunidade: 'Comunidade', patch: 'Patch notes do jogo', status: 'Servidores', central: 'Central Star Citizen', traducao: 'Tradução' }
const TITLES = { patch: (t) => `Patch notes: ${t}`, central: (t) => `Central: ${t.toLowerCase()}` }

class Bell {
  constructor(saved, { save, toast, changed }) {
    this.s = { items: [], seen: [], seeded: {}, windows: false, ...saved }
    Object.assign(this, { save, toast, changed })
  }
  get state() { return { items: this.s.items.map((i) => ({ ...i, label: KINDS[i.kind] || '' })), windows: this.s.windows } }
  commit() { this.save(this.s); this.changed() }

  feed(kind, list) {
    if (!KINDS[kind]) return
    const seen = new Set(this.s.seen)
    const fresh = list.filter((i) => !seen.has(`${kind}:${i.id}`))
    const first = !this.s.seeded[kind]
    if (!fresh.length && !first) return
    // Na primeira leitura tudo é antigo: guarda só o mais novo, já lido e sem alerta.
    const add = (first ? fresh.slice(0, 1) : fresh).map((i) => ({ id: `${kind}:${i.id}`, kind, title: (TITLES[kind] || String)(i.title), body: i.body.slice(0, 220), url: i.url || '', date: first && i.date ? i.date : Date.now(), read: first }))
    this.s.seen = [...fresh.map((i) => `${kind}:${i.id}`), ...this.s.seen].slice(0, 600)
    this.s.seeded[kind] = true
    this.s.items = [...add, ...this.s.items].sort((a, b) => b.date - a.date).slice(0, 60)
    if (!first && this.s.windows) add.slice(0, 3).forEach((i) => this.toast(i.title, i.body))
    this.commit()
  }
  push(kind, id, title, body = '') { this.s.seeded[kind] = true; this.feed(kind, [{ id, title, body }]) }
  readAll() { if (this.s.items.some((i) => !i.read)) { this.s.items.forEach((i) => { i.read = true }); this.commit() } }
  clear() { this.s.items = []; this.commit() }
  setWindows(on) { this.s.windows = !!on; if (on) this.toast('Avisos ligados', 'Você vai ser avisado aqui quando tiver novidade.'); this.commit() }
}
module.exports = { Bell }

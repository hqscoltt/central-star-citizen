// Telemetria oficial do Star Citizen (SDK 5.0): o próprio jogo oferece os dados em 127.0.0.1:2942 quando o jogador liga a opção.
// A Central só escuta o fluxo de leitura e guarda apenas a missão rastreada. Nunca pede ações ao jogo e nada sai deste PC.
const http2 = require('http2')

const PATH = '/sc.game.telemetry.v1.GameTelemetryService/TelemetryStream'
const DENIED = '16', MAX = 4 << 20

/** Lê uma mensagem protobuf: número do campo -> último valor (número ou bytes). */
function fields(buf) {
  const out = new Map()
  let i = 0
  const varint = () => {
    let n = 0, mul = 1, b
    do { if (i >= buf.length) throw new Error('mensagem cortada'); b = buf[i++]; n += (b & 127) * mul; mul *= 128 } while (b & 128)
    return n
  }
  while (i < buf.length) {
    const tag = varint(), type = tag & 7
    let v
    if (type === 0) v = varint()
    else {
      const size = type === 1 ? 8 : type === 5 ? 4 : type === 2 ? varint() : -1
      if (size < 0 || i + size > buf.length) throw new Error('mensagem inválida')
      v = buf.subarray(i, i += size)
    }
    out.set(Math.floor(tag / 8), v)
  }
  return out
}

/** Do quadro inteiro, só o contrato rastreado: actor(6) > state(2) > tracked_contract(7). */
function trackedContract(frame) {
  const actor = fields(frame).get(6), state = actor && fields(actor).get(2), c = state && fields(state).get(7)
  if (!c) return null
  const f = fields(c), d = f.get(2)
  if (!f.get(1)) return null // revisão 0: nada rastreado
  if (!d) return { revision: f.get(1), details: null }
  const x = fields(d), text = (b) => b ? b.toString('utf8') : ''
  return { revision: f.get(1), details: { contractId: text(x.get(1)), title: text(x.get(2)), objective: x.get(4) ? text(fields(x.get(4)).get(1)) : '', done: x.get(5) || 0, all: x.get(6) || 0 } }
}

/** state: off, waiting (jogo fechado ou opção desligada), on, denied (senha recusada). */
class Telemetry {
  constructor({ changed = () => {}, port = 2942, retry = 5000 } = {}) { Object.assign(this, { changed, port, retry, state: 'off', tracked: null, pass: '' }) }

  /** Senha vazia desliga. */
  set(pass) {
    this.stop()
    this.pass = pass || ''
    this.go(this.pass ? 'waiting' : 'off')
    if (this.pass) this.open()
  }

  go(state) { if (state !== this.state) { this.state = state; this.changed() } }

  stop() {
    clearTimeout(this.timer)
    const s = this.session
    this.session = null
    s?.destroy()
    this.last = null
    this.tracked = null
  }

  open() {
    let rest = Buffer.alloc(0), status = ''
    const session = this.session = http2.connect(`http://127.0.0.1:${this.port}`)
    const end = () => {
      if (this.session !== session) return
      const had = !!this.tracked
      this.stop()
      // Com a senha errada não insiste: a documentação pede uma senha nova ao jogador.
      if (status === DENIED) return this.go('denied')
      this.timer = setTimeout(() => this.open(), this.retry)
      this.timer.unref?.()
      if (this.state === 'waiting' && had) this.changed()
      this.go('waiting')
    }
    session.on('error', () => {}); session.on('close', end)
    const req = session.request({ ':method': 'POST', ':path': PATH, 'content-type': 'application/grpc', te: 'trailers', authorization: `Bearer ${this.pass}` })
    const read = (h) => { if (h['grpc-status'] !== undefined) status = String(h['grpc-status']) }
    req.on('response', read); req.on('trailers', read); req.on('error', () => {})
    req.on('close', () => session.destroy())
    req.on('data', (chunk) => {
      if (this.session !== session) return
      rest = rest.length ? Buffer.concat([rest, chunk]) : chunk
      try {
        while (rest.length >= 5) {
          const size = rest.readUInt32BE(1)
          if (rest[0] || size > MAX) throw new Error('quadro inválido')
          if (rest.length < 5 + size) break
          this.frame(rest.subarray(5, 5 + size))
          rest = rest.subarray(5 + size)
        }
      } catch { session.destroy() }
    })
    req.end(Buffer.alloc(5)) // pedido vazio
  }

  frame(buf) {
    const c = trackedContract(buf)
    // Os detalhes vêm uma vez por revisão; nos outros quadros vale o último recebido.
    if (c?.details) this.last = c
    const now = !c ? null : this.last && (this.last.revision === c.revision || this.tracked) ? this.last.details : null
    const moved = JSON.stringify(now) !== JSON.stringify(this.tracked)
    this.tracked = now
    if (this.state !== 'on') this.go('on')
    else if (moved) this.changed()
  }
}

module.exports = { Telemetry, trackedContract, fields }

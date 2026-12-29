// Jogo de mentira: fala o mesmo protocolo da telemetria oficial, para testar sem o Star Citizen.
const http2 = require('http2')
const varint = (n) => { const b = []; while (n > 127) { b.push((n & 127) | 128); n = Math.floor(n / 128) } return Buffer.from([...b, n]) }
const int = (f, n) => Buffer.concat([varint(f * 8), varint(n)])
const bytes = (f, b) => { b = Buffer.from(b); return Buffer.concat([varint(f * 8 + 2), varint(b.length), b]) }
/** contract: null (nada rastreado) ou { revision, details } */
function frame(contract, seq = 1) {
  const d = contract?.details, parts = [int(4, 123456)]
  if (contract) parts.push(bytes(7, Buffer.concat([int(1, contract.revision), ...(d ? [bytes(2, Buffer.concat([bytes(1, d.contractId || ''), bytes(2, d.title), ...(d.objective ? [bytes(4, bytes(1, d.objective))] : []), int(5, 1), int(6, 3), int(7, 1798000000000)]))] : [])])))
  const float = Buffer.from([0x0d, 0, 0, 0x80, 0x3f]) // campo fixo de 4 bytes
  const msg = Buffer.concat([bytes(1, int(1, seq)), bytes(6, Buffer.concat([bytes(1, float), bytes(2, Buffer.concat(parts))])), bytes(9, int(1, 3))])
  const head = Buffer.alloc(5); head.writeUInt32BE(msg.length, 1)
  return Buffer.concat([head, msg])
}
function fakeGame(pass) {
  const server = http2.createServer(), streams = new Set(), sessions = new Set(), paths = []
  server.on('session', (s) => { sessions.add(s); s.on('close', () => sessions.delete(s)); s.on('error', () => {}) })
  server.on('stream', (s, h) => {
    paths.push(h[':path']); s.on('error', () => {})
    if (h.authorization !== `Bearer ${pass}`) return s.respond({ ':status': 200, 'content-type': 'application/grpc', 'grpc-status': '16' }, { endStream: true })
    s.respond({ ':status': 200, 'content-type': 'application/grpc' }); streams.add(s); s.on('close', () => streams.delete(s)); server.emit('player', s)
  })
  return { server, streams, paths, send: (b) => { for (const s of streams) s.write(b) }, listen: (p = 0) => new Promise((ok) => server.listen(p, '127.0.0.1', () => ok(server.address().port))), close: () => { for (const s of sessions) s.destroy(); server.close() } }
}
module.exports = { frame, fakeGame }

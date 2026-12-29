// Lê os textos de dentro do Data.p4k do jogo. Só leitura: nunca grava nada nele.
const fs = require('fs')
const zlib = require('zlib')
const { promisify } = require('util')
const unzstd = promisify(zlib.zstdDecompress)

async function read(fh, at, size) {
  const buf = Buffer.alloc(size)
  const { bytesRead } = await fh.read(buf, 0, size, at)
  if (bytesRead !== size) throw new Error('O arquivo do jogo está incompleto.')
  return buf
}

/** Tamanhos e posição de 64 bits ficam no campo extra 1. */
function wide(entry, extraAt, extraLen) {
  const out = { size: entry.readUInt32LE(24), comp: entry.readUInt32LE(20), at: entry.readUInt32LE(42) }
  for (let p = extraAt; p + 4 <= extraAt + extraLen;) {
    const id = entry.readUInt16LE(p), n = entry.readUInt16LE(p + 2)
    if (id === 1) {
      let q = p + 4
      for (const k of ['size', 'comp', 'at']) if (out[k] === 0xffffffff) { out[k] = Number(entry.readBigUInt64LE(q)); q += 8 }
      break
    }
    p += n + 4
  }
  return out
}

/** Devolve { nome: texto } dos arquivos pedidos. */
async function readTexts(file, names) {
  const fh = await fs.promises.open(file, 'r')
  try {
    const { size } = await fh.stat()
    const tailSize = Math.min(size, 70000), tail = await read(fh, size - tailSize, tailSize)
    const end = tail.lastIndexOf('PK\x05\x06', undefined, 'latin1'), end64 = tail.lastIndexOf('PK\x06\x06', undefined, 'latin1')
    if (end < 0) throw new Error('Não reconheci o arquivo do jogo.')
    let at = end64 >= 0 ? Number(tail.readBigUInt64LE(end64 + 48)) : tail.readUInt32LE(end + 16)
    let left = end64 >= 0 ? Number(tail.readBigUInt64LE(end64 + 40)) : tail.readUInt32LE(end + 12)
    const want = new Map(names.map((n) => [n.toLowerCase(), n])), found = {}
    let rest = Buffer.alloc(0)
    // A lista de arquivos passa de 400 MB: lê aos pedaços e para quando achar tudo.
    while (left > 0 && Object.keys(found).length < want.size) {
      const n = Math.min(left, 8 << 20)
      const buf = Buffer.concat([rest, await read(fh, at, n)])
      at += n; left -= n
      let i = 0
      while (i + 46 <= buf.length) {
        if (buf.readUInt32LE(i) !== 0x02014b50) throw new Error('Não reconheci a lista de arquivos do jogo.')
        const nl = buf.readUInt16LE(i + 28), xl = buf.readUInt16LE(i + 30), next = i + 46 + nl + xl + buf.readUInt16LE(i + 32)
        if (next > buf.length) break
        const name = want.get(buf.latin1Slice(i + 46, i + 46 + nl).toLowerCase())
        if (name) found[name] = { method: buf.readUInt16LE(i + 10), ...wide(buf.subarray(i, next), 46 + nl, xl) }
        i = next
      }
      rest = buf.subarray(i)
    }
    const out = {}
    for (const [name, e] of Object.entries(found)) {
      if (e.comp > 2 ** 28 || e.size > 2 ** 28) continue
      const head = await read(fh, e.at, 30)
      const data = await read(fh, e.at + 30 + head.readUInt16LE(26) + head.readUInt16LE(28), e.comp)
      const raw = e.method === 100 ? await unzstd(data) : e.method === 8 ? zlib.inflateRawSync(data) : e.method === 0 ? data : null
      if (raw?.length === e.size) out[name] = raw.toString('utf8')
    }
    return out
  } finally { await fh.close() }
}
module.exports = { readTexts }

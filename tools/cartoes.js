// Mostra as imagens de cartões que o RSI Launcher deste PC já baixou e que ainda não estão em cartoes.json.
// Lê só endereços de imagem do cache, nada de conta. 358x286 é a arte; 408x336 é o recorte que sai da caixa.
const fs = require('fs'), path = require('path')
const dir = path.join(process.env.APPDATA, 'rsilauncher', 'Cache', 'Cache_Data'), have = fs.readFileSync(path.join(__dirname, '..', 'cartoes.json'), 'utf8')
const found = new Set()
for (const f of fs.readdirSync(dir)) {
  let t = ''
  try { t = fs.readFileSync(path.join(dir, f), 'latin1') } catch { continue }
  for (const m of t.matchAll(/https:\/\/robertsspaceindustries\.com\/i\/[0-9a-f]{40}\/resize\((?:358,286|408,336),cover,\w+\)\/source\.(?:webp|png)/g)) if (!have.includes(m[0])) found.add(m[0])
}
console.log([...found].join('\n') || 'Nenhuma imagem nova.')

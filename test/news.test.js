const test = require('node:test'), assert = require('node:assert/strict')
const { News, parseHub, parseYoutube, parseStatus, parseReleases, parseCards, ago, safeUrl } = require('../src/news')
const { Bell } = require('../src/bell')
const block = (n, t) => `<a class="content-block2 hub-block full " href="/comm-link/Patch-Notes/${n}-X" ><div class="background" style="background-image:url('https://media.robertsspaceindustries.com/a/b.png');"></div><div class="title trans-opacity trans-03s">${t}</div><div class="time_ago">Posted: <span class="value">2 weeks ago</span></div><div class="body"><p>Oi &amp; tchau</p></div></a>`

test('lista do site da RSI: título, link, imagem e data', () => {
  const [a, b] = parseHub('<x>' + block(2, 'Alpha &#39;5&#39;') + block(1, 'Alpha 4'), 1e12)
  assert.deepEqual(a, { id: '2', title: "Alpha '5'", body: 'Oi & tchau', image: 'https://media.robertsspaceindustries.com/a/b.png', url: 'https://robertsspaceindustries.com/comm-link/Patch-Notes/2-X', date: 1e12 - 14 * 864e5 })
  assert.equal(b.id, '1'); assert.deepEqual(parseHub('<html>fora do ar</html>'), []); assert.equal(ago('an hour ago', 36e5), 0)
})
test('vídeos, status e versões', () => {
  assert.equal(parseYoutube('<entry><yt:videoId>obYyuAmYNhA</yt:videoId><title>Star Citizen | MFC</title><published>2026-12-27T17:01:22+00:00</published></entry>')[0].title, 'MFC')
  const [s] = parseStatus('<item><title>[Resolved] Live Deployment</title><guid>g</guid><description>&lt;p&gt;ok&lt;/p&gt;</description></item>')
  assert.equal(s.title, 'Atualização do jogo no servidor (resolvido)'); assert.equal(s.body, 'ok')
  assert.equal(parseReleases([{ tag_name: 'v1.2.0', body: '- **Novo**' }, { tag_name: 'v2', draft: true }]).map((r) => r.title + r.body).join(), 'Versão 1.2.0• Novo')
})
test('links: só sites conhecidos', () => {
  assert.ok(safeUrl('https://robertsspaceindustries.com/patch-notes')); assert.ok(safeUrl('https://github.com/hqscoltt/central-star-citizen/releases'))
  for (const u of ['http://robertsspaceindustries.com', 'https://evilrobertsspaceindustries.com', 'https://github.com/outro', 'file:///c:/x', 'https://robertsspaceindustries.com.br', 5]) assert.equal(safeUrl(u), '')
})
test('sininho: antigo não alerta, novo alerta uma vez, limpo não volta', () => {
  const toasts = []; const b = new Bell(null, { save() {}, changed() {}, toast: (t) => toasts.push(t) }); b.s.windows = true
  const old = [{ id: 1, title: 'A', body: '' }, { id: 0, title: 'Z', body: '' }]
  b.feed('patch', old); assert.equal(b.state.items.length, 1); assert.ok(b.state.items[0].read)
  b.feed('patch', [{ id: 2, title: 'B', body: '' }, ...old]); assert.deepEqual(toasts, ['Patch notes: B']); assert.equal(b.state.items.filter((i) => !i.read).length, 1)
  b.clear(); b.feed('patch', [{ id: 2, title: 'B', body: '' }]); assert.equal(b.state.items.length, 0)
})
test('notícias: site fora do ar mantém o que já tinha', async () => {
  const cache = { patch: [{ id: '9' }] }; const n = new News(cache, { save() {}, onItems() {}, get: async () => { throw new Error() } })
  assert.equal(await n.refresh(), false); assert.deepEqual(n.data.patch, [{ id: '9' }])
})
test('cartões do launcher: arquivo da Central, endereços conferidos e campanha nova sozinha', () => {
  const file = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'cartoes.json'), 'utf8'))
  const all = [...parseCards(file, 'comunidade'), ...parseCards(file, 'novatos')]
  assert.equal(all.length, file.comunidade.length + file.novatos.length)
  for (const [k, c] of [...file.comunidade, ...file.novatos].entries()) assert.equal(all[k].image + all[k].overlay, c.image + c.overlay)
  const hub = [{ id: '99999', title: 'Nave Nova - Voe Mais', body: '' }, { id: '99998', title: 'Q&A: X - Y', body: '' }, { id: '5', title: 'Velha - Nave', body: '' }]
  assert.deepEqual(parseCards(file, 'comunidade', hub).slice(0, 2).map((c) => c.title), ['Nave Nova', file.comunidade[0].title])
  const [bad] = parseCards({ comunidade: [{ title: 'x', url: 'https://robertsspaceindustries.com', image: 'https://outro.com/a.png' }, { title: 'y', url: 'https://outro.com' }] }, 'comunidade')
  assert.equal(bad.image, ''); assert.deepEqual(parseCards({}, 'comunidade', hub), [])
})

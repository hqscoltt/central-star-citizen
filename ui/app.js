const $ = (id) => document.getElementById(id)
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props)
  n.append(...kids.filter((k) => k !== null && k !== ''))
  return n
}
let st, bp, rows = [], toastTimer, searchId = 0

function toast(msg, bad) {
  $('toast').textContent = msg
  $('toast').className = bad ? 'bad' : ''
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { $('toast').textContent = '' }, bad ? 12000 : 6000)
}

/** Roda uma ação com o botão travado e mostra o erro, se houver. */
async function run(btn, fn, busy) {
  const face = btn?.querySelector('.label') || btn
  const label = face?.textContent
  if (btn) { btn.disabled = true; if (busy) face.textContent = busy }
  try { return await fn() } catch (e) { toast(e.message, true) } finally {
    if (btn) { btn.disabled = false; if (busy) face.textContent = label }
  }
}
const on = (id, fn, busy) => $(id).addEventListener('click', () => run($(id), fn, busy))

async function refresh() {
  st = await api('state')
  $('version').textContent = `versão ${st.version}`
  $('root').textContent = st.root || 'não encontrada'
  $('auto').checked = st.autoUpdate
  $('sounds').checked = st.sounds; $('music').checked = st.music; $('volume').value = st.volume
  for (const [id, opts, val] of [['variant', st.variants, st.variant], ['model', st.models, st.model]]) {
    $(id).replaceChildren(...Object.entries(opts).map(([value, text]) => el('option', { value, textContent: text })))
    $(id).value = val
  }
  $('key').placeholder = st.hasKey ? 'chave salva (cole outra para trocar)' : 'cole sua chave aqui'
  drawChannels()
  playVideo()
  playMusic()
}

let chosen = ''
function launchButton(text) {
  const b = el('button', { className: 'launch' }, el('span', { className: 'holo' }),
    el('span', { className: 'frame' }, el('span', { className: 'glow' }), el('span', { className: 'face' }, el('span', { className: 'label', textContent: text }))))
  return b
}

function drawChannels() {
  if (!st.channels.length) {
    const get = launchButton('Baixar o jogo')
    get.onclick = () => run(get, () => api('openLink', { id: 'jogo' }))
    const pick = el('button', { className: 'link', textContent: 'Já tenho: escolher a pasta' })
    pick.onclick = () => run(pick, async () => { await api('pickRoot'); await refresh() })
    $('channels').replaceChildren(el('p', { className: 'note', textContent: 'Não achei o Star Citizen neste PC. Assim que ele for instalado, a Central encontra sozinha.' }), get, el('div', { className: 'row more' }, pick))
    return
  }
  const c = st.channels.find((x) => x.name === chosen) || st.channels[0]
  const pick = el('select', { id: 'channel' }, ...st.channels.map((x) => el('option', { value: x.name, textContent: x.name })))
  pick.value = c.name
  pick.onchange = () => { chosen = pick.value; drawChannels() }
  const link = (text, fn) => { const b = el('button', { className: 'link', textContent: text }); b.onclick = () => run(b, fn); return b }
  const step = (done, text) => el('li', { className: done ? 'done' : '', textContent: text })
  const bar = el('div', { className: 'bar', hidden: true })
  const date = st.channels.length && c.installed && c.translationDate ? ` (${new Date(c.translationDate).toLocaleDateString('pt-BR')})` : ''
  const work = async (fn) => { bar.hidden = false; try { await fn() } finally { bar.hidden = true } }
  const setOn = (on) => async () => { await api('setLanguage', { channel: c.name, on }); await refresh() }
  const go = launchButton(!c.installed ? 'Instalar tradução' : !c.active ? 'Ligar tradução' : 'Abrir launcher')
  go.onclick = () => run(go, () => work(!c.installed ? () => install(c.name) : !c.active ? setOn(true) : () => api('play')), !c.installed ? 'Baixando...' : '')
  $('channels').replaceChildren(
    el('label', { htmlFor: 'channel', textContent: 'Ambiente do jogo' }), pick, el('p', { className: 'ver', textContent: `Versão ${c.version || 'não identificada'}` }),
    go,
    el('ul', { className: 'steps' }, step(true, 'Jogo encontrado'), step(c.installed, c.installed ? `Tradução instalada${date}` : 'Tradução não instalada'), step(c.active, c.active ? 'Jogo em português' : 'Jogo em inglês')),
    bar,
    el('div', { className: 'row more' },
      c.installed ? link('Atualizar', () => work(() => install(c.name))) : '',
      c.active ? link('Desligar', setOn(false)) : '',
      c.installed ? link('Remover', async () => { if (await api('uninstall', { channel: c.name })) toast('Tradução removida.'); await refresh() }) : '',
      c.active ? '' : link('Abrir launcher', () => api('play')),
      link('Abrir pasta', () => api('openFolder', { channel: c.name }))))
}

async function install(channel) {
  const r = await api('install', { channel })
  await refresh()
  toast(`${r.name} em português: ${r.lines.toLocaleString('pt-BR')} textos${r.applied ? `, ${r.applied} revisados por você` : ''}.${r.offline ? ' Sem internet: usei a cópia guardada.' : ''} Se o jogo estiver aberto, reinicie.`)
}

// ---------- blueprints ----------
async function loadBlueprints() {
  if (bp) return
  $('bpCount').textContent = 'Carregando...'
  try { bp = await api('blueprints') } catch (e) { $('bpCount').textContent = e.message; return }
  drawBlueprints()
}

function drawBlueprints() {
  if (!bp) return
  const q = $('bpSearch').value.trim().toLowerCase(), f = $('bpFilter').value
  const want = new Set(st.want), own = new Set(st.own)
  const list = bp.items.filter((i) =>
    (!q || i.name.toLowerCase().includes(q) || i.missions.some((m) => bp.missions[m].title.toLowerCase().includes(q))) &&
    (!f || (f === 'want' ? want.has(i.name) : f === 'own' ? own.has(i.name) : !own.has(i.name))))
  $('bpCount').textContent = list.length ? `${list.length} blueprints em ${new Set(list.flatMap((i) => i.missions)).size} missões. Você já tem ${own.size}.${list.length > 100 ? ' Mostrando os 100 primeiros; use a busca.' : ''}` : 'Nenhum blueprint com esse filtro.'
  $('bpList').replaceChildren(...list.slice(0, 100).map((i) => {
    const mark = (key, text, set) => {
      const b = el('button', { textContent: text })
      b.setAttribute('aria-pressed', set.has(i.name))
      b.onclick = () => run(b, async () => {
        set.has(i.name) ? set.delete(i.name) : set.add(i.name)
        st[key] = [...set]
        await api('saveSettings', { [key]: st[key] })
        drawBlueprints()
      })
      return b
    }
    // Várias missões têm versões iguais no texto; mostra cada combinação uma vez.
    const seen = new Map(i.missions.map((m) => { const x = bp.missions[m]; return [[x.title, x.type, x.difficulty, x.chance].join('|'), x] }))
    const details = el('ul', { hidden: true }, ...[...seen.values()].map((m) => el('li', {}, m.title,
      el('span', { textContent: [m.type, m.difficulty, m.chance && `Blueprint: ${m.chance}`].filter(Boolean).join('. ') }), m.hostiles ? el('span', { textContent: `Hostis: ${m.hostiles}` }) : '')))
    const toggle = el('button', { textContent: `Missões (${seen.size})` })
    toggle.setAttribute('aria-expanded', 'false')
    toggle.onclick = () => { details.hidden = !details.hidden; toggle.setAttribute('aria-expanded', !details.hidden) }
    return el('div', { className: 'item' }, el('div', { className: 'row' }, el('b', { textContent: i.name }), el('div', { className: 'row' }, toggle, mark('want', 'Quero', want), mark('own', 'Já tenho', own))), details)
  }))
}

// ---------- missões ----------
const STATES = { active: 'Em andamento', complete: 'Concluída', failed: 'Falhou', withdrawn: 'Abandonada ou retirada' }
const OBJ = { new: 'Fazer', complete: 'Feito', failed: 'Falhou', withdrawn: 'Retirado' }
let misTimer, misLast = ''

function issueBox(i) {
  return el('div', { className: 'warn' }, el('b', { textContent: i.pt ? i.pt.title : i.title }), '\n' + (i.pt ? i.pt.text : `${i.text}\n(aviso novo da RSI, ainda sem tradução)`))
}

async function loadMissions() {
  clearTimeout(misTimer)
  if ($('missoes').hidden) return
  if (!misLast) $('misStatus').textContent = 'Lendo o log do jogo...'
  try {
    const r = await api('missions')
    const now = JSON.stringify(r)
    // Só redesenha quando algo mudou e ninguém está escrevendo um relato.
    if (now !== misLast && !$('misList').contains(document.activeElement)) { misLast = now; drawMissions(r) }
  } catch (e) { $('misStatus').textContent = e.message }
  misTimer = setTimeout(loadMissions, 3000)
}

function drawMissions(r) {
  $('misStatus').textContent = !r.found ? 'Ainda não há log do jogo. Entre no Star Citizen e aceite uma missão: ela aparece aqui sozinha.'
    : `${r.missions.length ? `${r.missions.filter((m) => m.state === 'active').length} em andamento nesta sessão` : 'Nenhuma missão aceita nesta sessão'} (${r.channel}).${r.shard ? ` Servidor: ${r.shard}` : ''}`
  $('misList').replaceChildren(...r.missions.map((m) => {
    const objectives = el('ul', {}, ...m.objectives.map((o) => el('li', { className: o.state === 'new' ? '' : 'done', textContent: `${OBJ[o.state]}: ${o.text}` })))
    const problem = el('textarea', { placeholder: 'O que aconteceu? Ex.: o alvo não apareceu' }), fix = el('input', { placeholder: 'O que resolveu? Ex.: trocar de servidor' })
    problem.setAttribute('aria-label', 'O que aconteceu'); fix.setAttribute('aria-label', 'O que resolveu')
    const send = el('button', { textContent: 'Salvar relato', type: 'submit' })
    const form = el('form', {}, problem, fix, send)
    form.onsubmit = (e) => { e.preventDefault(); run(send, async () => { await api('addReport', { id: m.id, problem: problem.value, fix: fix.value }); document.activeElement.blur(); misLast = ''; toast('Relato salvo. Ele aparece sempre que você pegar essa missão.'); await loadMissions() }) }
    return el('div', { className: 'item mission' },
      el('div', { className: 'row' }, el('h4', { textContent: m.title || 'Missão sem nome no log' }), el('span', { className: m.state === 'complete' ? 'ok' : m.state === 'failed' ? 'bad' : '', textContent: STATES[m.state] })),
      ...m.issues.map(issueBox),
      ...m.reports.map((x, index) => {
        const del = el('button', { className: 'link', textContent: 'Apagar' })
        del.onclick = () => run(del, async () => { await api('deleteReport', { id: m.id, index }); del.blur(); misLast = ''; await loadMissions() })
        return el('div', { className: 'warn' }, el('b', { textContent: `Relato da org (${x.date})` }), `\n${x.problem}${x.fix ? `\nO que resolveu: ${x.fix}` : ''}\n`, del)
      }),
      m.objectives.length ? objectives : '',
      m.info ? el('p', { className: 'count', textContent: [m.info.type, m.info.difficulty, m.info.hostiles && `Hostis: ${m.info.hostiles}`].filter(Boolean).join('. ') }) : '',
      m.blueprints.length ? el('p', { textContent: `Pode dar blueprint (${m.info.chance || 'chance não informada'}): ${m.blueprints.join(', ')}` }) : '',
      m.text ? el('details', {}, el('summary', { textContent: 'O que a missão pede' }), el('p', { className: 'brief', textContent: m.text })) : '',
      m.id ? el('details', {}, el('summary', { textContent: 'Deu problema? Registrar' }), form) : '')
  }))
  $('issuesNote').textContent = r.issues.length ? `Lista oficial atualizada em ${new Date(r.issuesUpdated).toLocaleDateString('pt-BR')}.` : r.issuesFailed ? 'Não consegui abrir a lista oficial agora.' : 'A lista oficial está sem bugs de missão.'
  $('issues').replaceChildren(...r.issues.map(issueBox))
}

// ---------- revisão ----------
async function search() {
  const id = ++searchId
  $('revCount').textContent = 'Buscando...'
  let r
  try { r = await api('search', { query: $('revSearch').value, filter: $('revFilter').value }) } catch (e) { if (id === searchId) $('revCount').textContent = e.message; return }
  if (id !== searchId) return
  rows = r.rows
  $('revCount').textContent = r.total ? `${r.total.toLocaleString('pt-BR')} textos.${r.total > rows.length ? ` Mostrando os ${rows.length} primeiros.` : ''}` : 'Nenhum texto com esse filtro.'
  $('revAi').textContent = rows.length ? `Traduzir ${rows.length} com IA` : 'Traduzir a lista com IA'
  $('revAi').disabled = !rows.length
  $('revList').replaceChildren(...rows.map((row) => {
    const area = el('textarea', { value: row.pt.replaceAll('\\n', '\n') })
    area.setAttribute('aria-label', `Tradução de ${row.key}`)
    const save = el('button', { textContent: 'Salvar' })
    save.onclick = () => run(save, async () => { await api('saveRevision', { key: row.key, pt: area.value }); toast('Revisão salva. Clique em "Aplicar no jogo" quando terminar.'); undo.hidden = false; tag.textContent = 'revisado por você' })
    const undo = el('button', { textContent: 'Desfazer revisão', hidden: !row.by })
    undo.onclick = () => run(undo, async () => { await api('saveRevision', { key: row.key, pt: null }); area.value = row.base.replaceAll('\\n', '\n'); undo.hidden = true; tag.textContent = '' })
    const tag = el('small', { textContent: row.stale ? 'o texto original mudou: revise de novo' : row.by ? (row.by === 'IA' ? 'traduzido por IA' : row.by === 'você' ? 'revisado por você' : 'importada') : '' })
    return el('div', { className: 'item' }, el('div', { className: 'row' }, el('small', { textContent: row.key }), tag), el('p', { className: 'en', textContent: row.en.replaceAll('\\n', '\n') }), area, el('div', { className: 'row' }, el('span'), el('div', { className: 'row' }, undo, save)))
  }))
}

$('revAi').addEventListener('click', async () => {
  const keys = rows.map((r) => r.key)
  const r = await run($('revAi'), () => api('translate', { keys }), 'Traduzindo...')
  if (!r) return
  toast(`${r.done} textos traduzidos${r.rejected ? `, ${r.rejected} descartados por erro nos códigos do jogo` : ''}. Uso: ${(r.usage.input + r.usage.output).toLocaleString('pt-BR')} tokens. Confira em "Revisadas".`)
  $('revFilter').value = 'revisadas'
  search()
})
on('revApply', async () => {
  const active = await api('updateActive')
  toast(active.length ? `Aplicado em ${active.map((a) => `${a.name} (${a.applied} revisões)`).join(', ')}. Reinicie o jogo para ver.` : 'A tradução não está ligada. Instale na tela Início.', !active.length)
}, 'Aplicando...')
on('revExport', async () => { if (await api('exportRevisions')) toast('Revisões e relatos exportados. Mande o arquivo para o pessoal da org.') })
on('revImport', async () => { const r = await api('importRevisions'); if (r) { toast(`${r.added} revisões importadas, ${r.skipped} ignoradas (repetidas ou de outro patch) e ${r.addedReports} relatos de missão.`); search() } })

// ---------- geral ----------
on('scmdb', () => api('openLink', { id: 'scmdb' }))
on('scmdbCopy', async () => { await api('copyScmdb'); toast('Link copiado. No SCMDB: clique no globo, cole e aperte Enter.') })
on('pickRoot', async () => { await api('pickRoot'); await refresh() })
on('findGame', async () => { const root = await api('findGame'); await refresh(); toast(root ? 'Jogo encontrado.' : 'Não achei o Star Citizen nos discos deste PC.', !root) }, 'Procurando...')
on('shaders', async () => { const r = await api('clearShaders'); if (!r.canceled) toast(r.failed ? 'Alguns shaders estavam em uso. Feche o jogo e tente de novo.' : r.removed ? 'Shaders limpos.' : 'Não havia shaders para limpar.', !!r.failed) })
on('saveKey', async () => { await api('saveSettings', { key: $('key').value }); $('key').value = ''; await refresh(); toast(st.hasKey ? 'Chave salva.' : 'Chave removida.') })
$('auto').onchange = () => run(null, () => api('saveSettings', { autoUpdate: $('auto').checked }))
$('model').onchange = () => run(null, () => api('saveSettings', { model: $('model').value }))
$('variant').onchange = () => run(null, async () => { await api('saveSettings', { variant: $('variant').value }); bp = null; await refresh(); toast('Clique em Atualizar na tela Início para trocar.') })
document.querySelectorAll('[data-link]').forEach((b) => { b.onclick = () => run(b, () => api('openLink', { id: b.dataset.link })) })
const debounce = (fn, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms) } }
$('bpSearch').oninput = debounce(drawBlueprints, 150); $('bpFilter').onchange = drawBlueprints
$('revSearch').oninput = debounce(search, 300); $('revFilter').onchange = search

// ---------- notícias e sininho ----------
let news = {}, newsTab = 'comunidade'
const GO = { comunidade: 'Ler no site', novatos: 'Abrir guia', patch: 'Ver patch notes', videos: 'Assistir', central: 'Ver no GitHub' }
function when(t) {
  if (!t) return ''
  const m = Math.round((Date.now() - t) / 6e4)
  return m < 2 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : m < 2880 ? 'ontem' : m < 43200 ? `há ${Math.round(m / 1440)} dias` : new Date(t).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
}

function drawNews(anim) {
  const list = news[newsTab] || []
  if (!list.length) {
    $('cards').replaceChildren(el('p', { className: 'note', textContent: newsTab === 'central' ? 'As novidades de cada versão da Central aparecem aqui.' : 'Carregando. Se demorar, confira a internet.' }))
    return
  }
  const left = anim ? 0 : $('cards').scrollLeft
  $('cards').replaceChildren(...list.map((i, n) => {
    const b = el('button', { className: `card${newsTab === 'central' ? ' notes' : ''}` })
    const pic = i.image ? el('img', { src: i.image, alt: '', loading: 'lazy' }) : ''
    if (pic) pic.onerror = () => pic.remove()
    b.append(el('span', { className: 'box' }, el('span', { className: 'txt' }, el('b', { textContent: i.title }), el('small', { textContent: i.body || when(i.date) }), i.body && i.date ? el('small', { className: 'date', textContent: when(i.date) }) : '', el('em', { textContent: GO[newsTab] })), pic))
    if (anim) { b.classList.add('in'); b.style.setProperty('--i', Math.min(n, 5)) }
    b.onclick = () => run(b, () => api('openUrl', { url: i.url }))
    return b
  }))
  $('cards').scrollLeft = left
}
async function loadNews() { news = await api('news'); drawNews(); playVideo() }
document.querySelectorAll('[data-news]').forEach((b) => {
  b.onclick = () => {
    newsTab = b.dataset.news
    document.querySelectorAll('[data-news]').forEach((x) => x.setAttribute('aria-pressed', x === b))
    drawNews(true)
  }
})
$('cards').addEventListener('wheel', (e) => { cancelAnimationFrame(glide); if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { $('cards').scrollLeft += e.deltaY; e.preventDefault() } }, { passive: false })

// Clicar e arrastar para o lado, com um deslize ao soltar.
let drag = null, glide = 0
$('cards').addEventListener('pointerdown', (e) => {
  cancelAnimationFrame(glide)
  if (e.button === 0 && e.pointerType === 'mouse') drag = { x: e.clientX, left: $('cards').scrollLeft, last: e.clientX, at: e.timeStamp, v: 0, moved: false }
})
$('cards').addEventListener('pointermove', (e) => {
  if (!drag) return
  if (!drag.moved) {
    if (Math.abs(e.clientX - drag.x) < 6) return
    drag.moved = true
    $('cards').setPointerCapture(e.pointerId)
    $('cards').classList.add('dragging')
  }
  const dt = Math.max(1, e.timeStamp - drag.at)
  drag.v = 0.7 * ((drag.last - e.clientX) / dt) + 0.3 * drag.v
  drag.last = e.clientX; drag.at = e.timeStamp
  $('cards').scrollLeft = drag.left + drag.x - e.clientX
})
function endDrag(e) {
  const d = drag
  drag = null
  if (!d?.moved) return
  // Quem arrastou não quis abrir o cartão.
  const stop = (c) => { c.preventDefault(); c.stopPropagation() }
  $('cards').addEventListener('click', stop, { capture: true, once: true })
  setTimeout(() => { $('cards').removeEventListener('click', stop, true); $('cards').classList.remove('dragging') }, 0)
  if (calm || e.type !== 'pointerup' || e.timeStamp - d.at > 80) return
  let v = d.v, then = performance.now(), pos = $('cards').scrollLeft
  const step = (now) => {
    const dt = Math.min(40, now - then); then = now
    pos += v * dt; v *= 0.995 ** dt; $('cards').scrollLeft = pos
    if (Math.abs(v) > 0.03) glide = requestAnimationFrame(step)
  }
  glide = requestAnimationFrame(step)
}
$('cards').addEventListener('pointerup', endDrag)
$('cards').addEventListener('pointercancel', endDrag)
$('cards').addEventListener('dragstart', (e) => e.preventDefault())

const UPD = { checking: 'Procurando atualização...', none: 'Você está na versão mais nova.', error: 'Não deu para procurar atualização agora.', disabled: 'Atualização desligada nesta cópia de teste.', idle: '' }
let fresh = new Set()
async function drawBell() {
  const b = await api('bell'), open = $('panel').classList.contains('open'), u = b.update
  const unread = b.items.filter((i) => !i.read).length + (u.state === 'ready' ? 1 : 0)
  $('badge').hidden = !unread; $('badge').textContent = unread > 9 ? '9+' : unread
  $('bell').setAttribute('aria-label', unread ? `Novidades: ${unread} novas` : 'Novidades')
  if (!open) return
  const act = el('button', { className: u.state === 'ready' ? 'main' : '', textContent: u.state === 'ready' ? 'Atualizar agora' : 'Procurar', disabled: ['checking', 'downloading', 'disabled'].includes(u.state) })
  act.onclick = () => run(null, () => api(u.state === 'ready' ? 'installUpdate' : 'checkUpdate'))
  const say = u.state === 'ready' ? `Versão ${u.version} pronta. Ela também entra sozinha quando você fechar a Central.` : u.state === 'downloading' ? `Baixando a versão ${u.version}: ${u.percent}%` : UPD[u.state]
  const bar = el('progress', { max: 100, value: u.percent, hidden: u.state !== 'downloading' }); bar.setAttribute('aria-label', 'Download da atualização')
  $('upd').replaceChildren(el('div', {}, el('b', { textContent: `Central ${b.version}` }), el('small', { textContent: say }), bar), act)
  $('winNotes').checked = b.windows
  $('clearNotes').hidden = !b.items.length
  $('notes').replaceChildren(...(b.items.length ? b.items.map((i) => {
    const link = i.url ? el('button', { className: 'link', textContent: 'Ver detalhes' }) : ''
    if (link) link.onclick = () => run(link, () => api('openUrl', { url: i.url }))
    return el('div', { className: `aviso${fresh.has(i.id) || !i.read ? ' novo' : ''}` }, el('small', { textContent: `${i.label}, ${when(i.date)}` }), el('b', { textContent: i.title }), i.body ? el('p', { textContent: i.body }) : '', link)
  }) : [el('p', { className: 'note', textContent: 'Nada novo por enquanto.' })]))
}
async function openBell(on) {
  if (on === $('panel').classList.contains('open')) return
  $('panel').classList.toggle('open', on); $('panel').inert = !on; $('bell').setAttribute('aria-expanded', on)
  if (!on) return
  fresh = new Set((await api('bell')).items.filter((i) => !i.read).map((i) => i.id))
  await drawBell()
  await api('readBell')
}
$('bell').onclick = () => openBell(!$('panel').classList.contains('open'))
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#panel,#bell')) openBell(false) })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') openBell(false) })
$('winNotes').onchange = () => run(null, () => api('bellWindows', { on: $('winNotes').checked }))
on('clearNotes', () => api('clearBell'))
onCentral((what) => { if (what === 'noticias') loadNews(); else if (what === 'jogo') refresh(); else if (what === 'sino') drawBell(); else if (what === 'abrir-sino') openBell(true) })
// Voltou para a janela sem jogo ou launcher encontrado: procura de novo.
addEventListener('focus', () => { if (st && (!st.channels.length || !st.launcher)) refresh() })

// ---------- telas, vídeo e sons ----------
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
let tab = 'inicio', switching = 0

function moveInk() {
  const b = document.querySelector('nav.tabs [aria-current]')
  $('ink').style.left = b ? `${b.offsetLeft + 12}px` : $('ink').style.left
  $('ink').style.width = b ? `${b.offsetWidth - 24}px` : '0'
}

function show(next, wiped) {
  tab = next
  document.querySelectorAll('main > section').forEach((s) => {
    s.hidden = s.id !== next
    s.classList.remove('enter')
    if (!s.hidden) { s.style.setProperty('--base', wiped ? '.15s' : '0s'); void s.offsetWidth; s.classList.add('enter'); s.scrollTop = 0 }
  })
  $('bg').classList.toggle('dim', next !== 'inicio')
  playVideo()
  if (next === 'missoes') loadMissions()
  if (next === 'blueprints') loadBlueprints()
  if (next === 'revisao') search()
}

function goTo(next) {
  if (next === tab && !switching) return
  document.querySelectorAll('[data-tab]').forEach((x) => x.dataset.tab === next ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'))
  moveInk()
  clearTimeout(switching); switching = 0
  // Entrar e sair dos Ajustes usa a faixa diagonal; entre as outras telas o conteúdo só sobe.
  if (calm || (next !== 'ajustes' && tab !== 'ajustes')) return show(next)
  $('wipe').classList.remove('go'); void $('wipe').offsetWidth; $('wipe').classList.add('go')
  switching = setTimeout(() => { switching = 0; show(next, true) }, 450)
}
$('wipe').addEventListener('animationend', () => $('wipe').classList.remove('go'))
document.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => goTo(b.dataset.tab) })
addEventListener('resize', moveInk)
document.fonts.ready.then(moveInk)

let space, slide = -1, slideTimer
/** Sem o vídeo do launcher: artes oficiais das notícias, direto do site da RSI, com zoom lento. */
function nextSlide() {
  clearTimeout(slideTimer)
  const list = [...new Set([...(news.patch || []).slice(0, 5), ...(news.comunidade || [])].map((i) => i.image).filter(Boolean))]
  if (!list.length || !space) return
  slideTimer = setTimeout(nextSlide, 14000)
  if (tab !== 'inicio' || document.hidden) return
  slide = (slide + 1) % list.length
  const img = el('img', { className: 'slide', alt: '', src: list[slide] })
  img.onload = () => {
    if (!space || img.naturalWidth < 900) { img.remove(); return }
    $('bg').classList.add('art'); space.pause()
    requestAnimationFrame(() => img.classList.add('on'))
    const old = [...$('bg').querySelectorAll('.slide')].filter((x) => x !== img)
    setTimeout(() => old.forEach((x) => x.remove()), 2000)
  }
  img.onerror = () => img.remove()
  $('bg').append(img)
}
function stopSlides() { clearTimeout(slideTimer); slide = -1; $('bg').classList.remove('art'); $('bg').querySelectorAll('.slide').forEach((x) => x.remove()) }

function playVideo() {
  const want = st?.media?.video && !calm
  let v = $('bg').querySelector('video')
  // Sem o vídeo do launcher entra o fundo da própria Central.
  if (want) { space?.remove(); space = null; stopSlides() } else { v?.remove(); space ??= startSpace($('bg'), calm); if (slide < 0) nextSlide() }
  if (space) { if (tab === 'inicio' && !document.hidden && !$('bg').classList.contains('art')) space.play(); else space.pause() }
  if (!want) return
  if (!v) {
    v = el('video', { src: st.media.video, muted: true, loop: true })
    v.oncanplay = () => v.classList.add('on')
    v.onerror = () => { st.media.video = ''; playVideo() }
    $('bg').append(v)
  }
  // Parado fora da tela inicial e com a janela escondida, para não gastar placa de vídeo.
  if (tab === 'inicio' && !document.hidden) v.play().catch(() => {}); else v.pause()
}
document.addEventListener('visibilitychange', playVideo)

const clips = {}
function sound(name) {
  if (!st?.sounds) return
  if (!st.media?.[name]) return beep(name)
  const a = clips[name] ??= Object.assign(new Audio(st.media[name]), { volume: 0.25 })
  a.currentTime = 0
  a.play().catch(() => {})
}
let lastHover
document.addEventListener('pointerover', (e) => { const b = e.target.closest?.('button'); if (b && b !== lastHover && !b.classList.contains('link')) sound('hover'); lastHover = b })
document.addEventListener('click', (e) => { if (e.target.closest?.('button')) sound('click') })
$('sounds').onchange = () => run(null, async () => { await api('saveSettings', { sounds: $('sounds').checked }); st.sounds = $('sounds').checked })

// ---------- música e menu ----------
let song, track = 0
function playMusic() {
  const list = st?.media?.music || []
  $('vol').hidden = !list.length
  const silent = !st?.music || !st.volume
  $('mute').setAttribute('aria-pressed', silent)
  $('mute').setAttribute('aria-label', silent ? 'Ligar a música' : 'Tirar o som da música')
  $('volume').style.setProperty('--v', `${st?.music ? st.volume : 0}%`)
  // Só toca com a Central na frente, para não atrapalhar o jogo.
  if (!list.length || silent || !document.hasFocus()) { song?.pause(); return }
  if (!song) {
    song = new Audio(list[0])
    song.onended = () => { track = (track + 1) % (st.media.music?.length || 1); song.src = st.media.music[track]; playMusic() }
    song.onerror = () => { st.media.music = []; song = null; playMusic() }
  }
  song.volume = (st.volume / 100) ** 1.5
  song.play().catch(() => {})
}
addEventListener('focus', playMusic); addEventListener('blur', playMusic)
const saveMusic = debounce(() => run(null, () => api('saveSettings', { music: st.music, volume: st.volume })), 300)
function setMusic(patch) { Object.assign(st, patch); $('music').checked = st.music; $('volume').value = st.volume; playMusic(); saveMusic() }
$('volume').oninput = () => setMusic({ volume: Number($('volume').value), music: true })
$('mute').onclick = () => setMusic(st.music && st.volume ? { music: false } : { music: true, volume: st.volume || 20 })
$('music').onchange = () => setMusic({ music: $('music').checked, volume: st.volume || 20 })

function openMenu(on) { $('menu').classList.toggle('open', on); $('menu').inert = !on; $('menuBtn').setAttribute('aria-expanded', on) }
$('menuBtn').onclick = () => openMenu(!$('menu').classList.contains('open'))
$('menu').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; openMenu(false); if (b.dataset.menu === 'ajustes') goTo('ajustes'); if (b.dataset.menu === 'sair') api('quit') })
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#brand')) openMenu(false) })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') openMenu(false) })

run(null, async () => {
  await refresh()
  await Promise.all([loadNews(), drawBell()])
  if (st.autoUpdate && st.channels.some((c) => c.active)) {
    const r = await api('updateActive')
    await refresh()
    if (r.length) toast(`Tradução conferida: ${r.map((x) => x.name).join(', ')} em dia.${r.some((x) => x.offline) ? ' Sem internet: usei a cópia guardada.' : ''}`)
  }
})

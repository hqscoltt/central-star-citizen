const $ = (id) => document.getElementById(id)
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props)
  n.append(...kids.filter((k) => k !== null && k !== ''))
  return n
}
let st, bp, toastTimer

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
const debounce = (fn, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms) } }

async function refresh() {
  st = await api('state')
  $('version').textContent = `versão ${st.version}`
  $('root').textContent = st.root || 'não encontrada'
  $('auto').checked = st.autoUpdate
  $('sounds').checked = st.sounds; $('music').checked = st.music; $('volume').value = st.volume
  drawPanel()
  for (const [id, opts, val] of [['variant', st.variants, st.variant]]) {
    $(id).replaceChildren(...Object.entries(opts).map(([value, text]) => el('option', { value, textContent: text })))
    $(id).value = val
  }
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
  toast(`${r.name} em português: ${r.lines.toLocaleString('pt-BR')} textos.${r.offline ? ' Sem internet: usei a cópia guardada.' : ''} Se o jogo estiver aberto, reinicie.`)
}

// ---------- blueprints ----------
async function loadBlueprints() {
  if (bp) return
  $('bpCount').textContent = 'Carregando...'
  try { bp = await api('blueprints') } catch (e) { $('bpCount').textContent = e.message; return }
  drawBlueprints()
}

const KINDS = [
  ['nave', 'Armas de nave', 'M3 12h9M12 9h5l4 3-4 3h-5zM5 8v8'],
  ['comp', 'Componentes', 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4'],
  ['arma', 'Armas', 'M3 8h18v4h-8l-2 5H7l1-5H3z'],
  ['mun', 'Munição e acessórios', 'M7 21V9l2-5 2 5v12zM14 21V9l2-5 2 5v12z'],
  ['roupa', 'Armaduras e roupas', 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z'],
  ['mina', 'Mineração e módulos', 'M12 3l8 6-8 12L4 9zM4 9h16'],
  ['outro', 'Outros', 'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10']
]
const COMPONENT = /^([CIMS])(\d)([A-D]) /
/** O jogo não diz o tipo nesta lista: ele sai do nome da peça. */
function kindOf(name) {
  if (COMPONENT.test(name)) return 'comp'
  if (/\b(Mining Laser|Module|Tractor Beam|Ore Pod|Canister)\b/i.test(name)) return 'mina'
  if (/\b(Magazine|Battery|Drum|Ammo|Refill|Flashlight|Laser Pointer)\b|\d+x |Compensator|Stabilizer|Suppressor/i.test(name)) return 'mun'
  if (/\b(Rifle|Pistol|SMG|LMG|HMG|Shotgun|Sniper|Crossbow|Launcher|Railgun|Knife|Grenade)\b/i.test(name)) return 'arma'
  if (/\b(Core|Arms|Legs|Helmet|Suit|Undersuit|Backpack|Flightsuit|Armor|Jacket|Shirt|Trousers|Shoes)\b/i.test(name)) return 'roupa'
  return /\b(Cannon|Repeater|Gatling|Scattergun|Missile|Turret)\b/i.test(name) ? 'nave' : 'outro'
}
/** Código do nome: classe, tamanho e grau. O C serve para duas classes, então fica sem. */
function componentText(name) {
  const m = name.match(COMPONENT)
  return m ? [{ I: 'industrial', M: 'militar', S: 'furtivo' }[m[1]], `tamanho ${m[2]}`, `grau ${m[3]}`].filter(Boolean).join(', ') : ''
}
const icon = (kind) => svg('svg', { viewBox: '0 0 24 24', class: 'kicon', 'aria-hidden': 'true' }, svg('path', { d: KINDS.find(([k]) => k === kind)[2] }))
const HOLES = { location: 'local', address: 'local', destination: 'destino', targetname: 'alvo', item: 'item' }
/** Título para ler: troca os códigos do jogo e avisa quando a missão não tem nome no arquivo. */
function sourceTitle(t) {
  if (/\bDesc\b/.test(t)) return `Missão sem nome no arquivo do jogo (${t.split(' ')[0]})`
  return cleanTitle(t).replace(/\[([A-Za-z]+)\d*\]/g, (all, n) => HOLES[n.toLowerCase()] ? `[${HOLES[n.toLowerCase()]}]` : all)
}
const levelsOf = (text) => [...(text || '').matchAll(/([\p{L} ]*?)\s*(\d)\/7/gu)].map(([, name, n]) => ({ name: name.trim() || 'Geral', n: Number(n) }))
let bpKind = '', bpPick = '', bpShown = '', bpLimit = 60, bpOwned

/** Missões do blueprint, da menos difícil para a mais difícil. Versões iguais no texto aparecem uma vez. */
function bpMissions(i) {
  const seen = new Map(i.missions.map((m) => { const x = bp.missions[m]; return [[x.title, x.type, x.difficulty, x.chance].join('|'), x] }))
  return [...seen.values()].map((m) => { const levels = levelsOf(m.difficulty); return { ...m, levels, hard: levels.length ? levels.reduce((s, l) => s + l.n, 0) / levels.length : 9 } }).sort((a, b) => a.hard - b.hard)
}

function drawBlueprints() {
  if (!bp) return
  const q = $('bpSearch').value.trim().toLowerCase(), f = $('bpFilter').value
  const want = new Set(st.want), own = new Set(st.own)
  for (const i of bp.items) i.kind ||= kindOf(i.name)
  const found = bp.items.filter((i) =>
    (!q || i.name.toLowerCase().includes(q) || i.missions.some((m) => bp.missions[m].title.toLowerCase().includes(q))) &&
    (!f || (f === 'want' ? want.has(i.name) : f === 'own' ? own.has(i.name) : !own.has(i.name))))
  const list = found.filter((i) => !bpKind || i.kind === bpKind)
  $('bpKinds').replaceChildren(...[['', 'Todos'], ...KINDS].map(([k, label]) => {
    const b = el('button', { className: 'kind' }, k ? icon(k) : '', label, el('small', { textContent: k ? found.filter((i) => i.kind === k).length : found.length }))
    b.setAttribute('aria-pressed', k === bpKind)
    b.onclick = () => { bpKind = k; bpLimit = 60; drawBlueprints(); $('bpKinds').querySelector('[aria-pressed=true]').focus() }
    return b
  }))
  const have = bp.items.filter((i) => own.has(i.name)).length
  $('bpCount').textContent = list.length ? `${list.length} ${list.length === 1 ? 'blueprint' : 'blueprints'}` : 'Nenhum blueprint com esse filtro.'
  $('bpList').replaceChildren(...list.slice(0, bpLimit).map((i) => {
    const b = el('button', { className: `bptile${own.has(i.name) ? ' own' : want.has(i.name) ? ' want' : ''}` }, icon(i.kind), el('span', {}, el('b', { textContent: i.name }), el('small', { textContent: own.has(i.name) ? 'Já tenho' : want.has(i.name) ? 'Quero' : KINDS.find(([k]) => k === i.kind)[1] })))
    b.setAttribute('aria-pressed', i.name === bpPick)
    b.onclick = () => {
      bpPick = i.name
      for (const x of $('bpList').children) x.setAttribute('aria-pressed', x === b)
      drawBlueprint(want, own, have)
    }
    return b
  }))
  $('bpMore').hidden = list.length <= bpLimit
  if (!list.some((i) => i.name === bpPick)) bpPick = list[0]?.name || ''
  for (const [n, x] of [...$('bpList').children].entries()) x.setAttribute('aria-pressed', list[n].name === bpPick)
  drawBlueprint(want, own, have)
}

function drawBlueprint(want, own, have) {
  const i = bp.items.find((x) => x.name === bpPick)
  if (!i) { $('bpDetail').replaceChildren(); bpShown = ''; return }
  const isNew = bpShown !== i.name, all = bpMissions(i)
  const mark = (key, text, set) => {
    const b = el('button', { textContent: text })
    b.dataset.mark = key
    b.setAttribute('aria-pressed', set.has(i.name))
    b.onclick = () => run(b, async () => {
      set.has(i.name) ? set.delete(i.name) : set.add(i.name)
      st[key] = [...set]
      await api('saveSettings', { [key]: st[key] })
      drawBlueprints()
      $('bpDetail').querySelector(`[data-mark=${key}]`)?.focus()
    })
    return b
  }
  const total = ringOf(have, bp.items.length, bpOwned, String(have), `Você já tem ${have} de ${bp.items.length} blueprints`)
  bpOwned = have
  const box = el('article', { className: `contract active${isNew ? ' boot' : ''}${own.has(i.name) ? ' complete' : ''}` }, el('i', { className: 'beam' }),
    el('div', { className: 'chead' }, el('div', { className: 'bpicon' }, icon(i.kind)),
      el('div', { className: 'ctitle' }, el('p', { className: 'eyebrow' }, el('span', { className: 'state', textContent: KINDS.find(([k]) => k === i.kind)[1] }), componentText(i.name) ? el('span', { textContent: componentText(i.name) }) : ''), el('h4', { textContent: i.name }), el('div', { className: 'row' }, mark('want', 'Quero', want), mark('own', 'Já tenho', own)))),
    el('div', { className: 'bpbody' },
      el('h5', { textContent: `${all.length} ${all.length === 1 ? 'missão dá' : 'missões dão'} este blueprint` }),
      ...all.map((m, n) => {
        const d = el('details', { className: 'source', open: n === 0 }, el('summary', {}, el('span', {}, n === 0 && all.length > 1 && m.levels.length && m.hard < all[1].hard ? el('small', { textContent: 'Menos difícil' }) : '', sourceTitle(m.title))),
          el('p', { className: 'chips' }, ...rewardTags(m.title).filter((t) => !/blueprint/i.test(t)).map((t) => el('span', { className: 'gain', textContent: t })), m.chance ? el('span', { textContent: `Blueprint: ${m.chance}` }) : ''),
          m.levels.length ? el('div', { className: 'gauges' }, ...m.levels.map(gauge)) : '',
          m.hostiles ? el('p', { className: 'foes', textContent: `Hostis: ${m.hostiles}` }) : '')
        d.style.setProperty('--i', Math.min(n, 8))
        return d
      })),
    el('div', { className: 'bpfoot' }, total, el('p', {}, el('b', { textContent: 'Sua coleção' }), `${have} de ${bp.items.length} blueprints marcados como "Já tenho"`)))
  if (!isNew) { const open = [...$('bpDetail').querySelectorAll('details')].map((d) => d.open); box.querySelectorAll('details').forEach((d, n) => { d.open = open[n] }) }
  $('bpDetail').replaceChildren(box)
  if (isNew) $('bpDetail').scrollTop = 0
  bpShown = i.name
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
  if (!misLast) $('misStatus').lastElementChild.textContent = 'Lendo o log do jogo...'
  try {
    const r = await api('missions')
    const now = JSON.stringify(r)
    // Só redesenha quando algo mudou e ninguém está escrevendo um relato.
    if (now !== misLast && !$('misList').querySelector('form')?.contains(document.activeElement)) { misLast = now; drawMissions(r) }
  } catch (e) { $('misStatus').lastElementChild.textContent = e.message }
  misTimer = setTimeout(loadMissions, 3000)
}

let misTracked = '', misPick = '', misShown = '', misBefore = new Map()
const svg = (tag, at, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); e.append(...kids); return e }
const progress = (m) => { const all = m.objectives.filter((o) => o.state !== 'withdrawn'); return { done: all.filter((o) => o.state === 'complete').length, all: all.length } }
const cleanTitle = (t) => t.replace(/\s*\[[^\]]*\b(?:XP|BP)\b[^\]]*\]/g, '').trim() || 'Missão sem nome no log'
const rewardTags = (t) => [...t.matchAll(/\[([^\]]*\b(?:XP|BP)\b[^\]]*)\]/g)].map(([, x]) => x === 'BP' ? 'Blueprint' : /^BP\?$/.test(x) ? 'Talvez blueprint' : x)

function ringOf(done, all, from, text, label) {
  const len = 2 * Math.PI * 26, at = (n) => all ? len * (1 - n / all) : len
  const arc = svg('circle', { cx: 32, cy: 32, r: 26, class: 'arc', 'stroke-dasharray': len, 'stroke-dashoffset': at(from ?? 0) })
  requestAnimationFrame(() => requestAnimationFrame(() => arc.setAttribute('stroke-dashoffset', at(done))))
  const box = el('div', { className: 'ring' }, svg('svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true' }, svg('circle', { cx: 32, cy: 32, r: 30.5, class: 'ticks' }), svg('circle', { cx: 32, cy: 32, r: 26, class: 'rail' }), arc), el('b', { textContent: text }))
  box.setAttribute('role', 'img'); box.setAttribute('aria-label', label)
  return box
}
function ring(m, from) {
  const { done, all } = progress(m)
  return ringOf(done, all, from, `${done}/${all}`, `${done} de ${all} objetivos feitos`)
}

function gauge({ name, n }, k) {
  const g = el('div', { className: `gauge${n >= 5 ? ' high' : n >= 3 ? ' mid' : ''}` }, el('span', { textContent: name }), el('i', {}, ...Array.from({ length: 7 }, (_, i) => { const s = el('s', { className: i < n ? 'on' : '' }); s.style.setProperty('--i', i + k * 2); return s })), el('b', { textContent: n }))
  g.setAttribute('aria-label', `${name}: ${n} de 7`)
  return g
}

function contract(m, isNew) {
  const before = misBefore.get(m.logId), next = m.state === 'active' ? m.objectives.find((o) => o.state === 'new') : null
  const route = el('ol', { className: 'route' }, ...m.objectives.map((o, i) => {
    const li = el('li', { className: `${o.state}${o === next ? ' next' : ''}${before && o.state === 'complete' && before.states[i] === 'new' ? ' flash' : ''}` }, el('small', { textContent: o === next ? 'Próximo passo' : OBJ[o.state] }), el('span', { textContent: o.text }))
    li.style.setProperty('--i', Math.min(i, 8)); return li
  }))
  const keep = (key, summary, ...body) => { const d = el('details', {}, el('summary', { textContent: summary }), ...body); d.dataset.key = key; return d }
  const problem = el('textarea', { placeholder: 'O que aconteceu? Ex.: o alvo não apareceu' }), fix = el('input', { placeholder: 'O que resolveu? Ex.: trocar de servidor' })
  problem.setAttribute('aria-label', 'O que aconteceu'); fix.setAttribute('aria-label', 'O que resolveu')
  const send = el('button', { textContent: 'Salvar relato', type: 'submit' }), form = el('form', {}, problem, fix, send)
  form.onsubmit = (e) => { e.preventDefault(); run(send, async () => { await api('addReport', { id: m.id, problem: problem.value, fix: fix.value }); document.activeElement.blur(); misLast = ''; toast('Relato salvo. Ele aparece sempre que você pegar essa missão.'); await loadMissions() }) }
  const facts = [['Hostis', m.hostiles], ['Aliados', m.allies]].filter(([, v]) => v)
  const chance = m.info?.chance || 'chance não informada'
  const intel = el('div', { className: 'intel' },
    m.levels.length ? el('div', { className: 'gauges' }, el('h5', { textContent: 'Dificuldade' }), ...m.levels.map(gauge)) : '',
    facts.length ? el('dl', {}, ...facts.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })])) : '',
    m.blueprints.length ? keep('bp', `Blueprints possíveis (${chance})`, el('p', { className: 'chips' }, ...m.blueprints.map((b) => el('span', { textContent: b })))) : '',
    m.brief.length ? keep('brief', 'O que a missão pede', el('div', { className: 'brief' }, ...m.brief.map((b) => el('p', {}, b.label ? el('b', { textContent: b.label }) : '', b.text)))) : '',
    m.id ? keep('form', 'Deu problema? Registrar', form) : '')
  const box = el('article', { className: `contract ${m.state}${isNew ? ' boot' : ''}` }, el('i', { className: 'beam' }),
    el('div', { className: 'chead' }, ring(m, isNew ? 0 : before?.done),
      el('div', { className: 'ctitle' }, el('p', { className: 'eyebrow' }, el('span', { className: 'state', textContent: m.tracked ? 'Rastreada no jogo' : STATES[m.state] }), m.type ? el('span', { textContent: `Tipo: ${m.type}` }) : ''), el('h4', { textContent: cleanTitle(m.title) }), el('p', { className: 'chips' }, ...rewardTags(m.title).map((t) => el('span', { className: 'gain', textContent: t }))))),
    ...m.issues.map(issueBox),
    ...m.reports.map((x, index) => {
      const del = el('button', { className: 'link', textContent: 'Apagar' })
      del.onclick = () => run(del, async () => { await api('deleteReport', { id: m.id, index }); del.blur(); misLast = ''; await loadMissions() })
      return el('div', { className: 'warn' }, el('b', { textContent: `Relato da org (${x.date})` }), `\n${x.problem}${x.fix ? `\nO que resolveu: ${x.fix}` : ''}\n`, del)
    }),
    el('div', { className: 'cbody' }, m.objectives.length ? route : el('p', { className: 'note', textContent: 'O jogo ainda não mandou os objetivos.' }), intel))
  return box
}

function radar(r) {
  const spin = el('div', { className: 'radar' }, el('i'), el('i'), el('i')); spin.setAttribute('aria-hidden', 'true')
  return el('div', { className: 'waiting' }, spin, el('div', {}, el('h4', { textContent: r.live ? 'Procurando contratos' : 'Aguardando o jogo' }), el('p', { textContent: r.live ? 'Aceite uma missão no mobiGlas ou num terminal e ela aparece aqui sozinha.' : 'Entre no Star Citizen e aceite uma missão. Ela aparece aqui sozinha.' })))
}

function drawMissions(r) {
  const active = r.missions.filter((m) => m.state === 'active'), n = active.length
  $('misStatus').className = r.live ? 'on' : ''
  $('misStatus').lastElementChild.textContent = [r.live ? `Jogo conectado (${r.channel})` : 'Jogo fechado', n ? `${n} em andamento` : 'nenhuma missão em andamento', r.shard && r.live ? `servidor ${r.shard}` : ''].filter(Boolean).join(', ')
  // Sem escolha da pessoa, abre a rastreada no jogo; sem ela, a com a novidade mais recente. Trocar a rastreada no jogo troca aqui.
  const tracked = r.missions.find((x) => x.tracked)
  if ((tracked?.logId || '') !== misTracked) { misTracked = tracked?.logId || ''; if (tracked) misPick = '' }
  $('misHint').hidden = r.tracking !== 'off'
  const latest = tracked || [...active].sort((a, b) => (b.touched || 0) - (a.touched || 0))[0] || r.missions[0]
  const m = r.missions.find((x) => x.logId === misPick) || latest
  const open = new Set([...$('misList').querySelectorAll('details[open]')].map((d) => d.dataset.key))
  $('misTiles').hidden = r.missions.length < 2
  $('misTiles').replaceChildren(...r.missions.map((x) => {
    const { done, all } = progress(x), bar = el('i'); bar.style.setProperty('--p', all ? done / all : 0)
    const b = el('button', { className: `tile ${x.state}${x.tracked ? ' tracked' : ''}` }, el('small', { textContent: x.tracked ? 'Rastreada no jogo' : STATES[x.state] }), el('b', { textContent: cleanTitle(x.title) }), bar)
    b.setAttribute('aria-pressed', x === m)
    b.onclick = () => { misPick = x.logId; drawMissions(r); $('misTiles').querySelector('[aria-pressed=true]')?.focus() }
    return b
  }))
  if (!m) { $('misList').replaceChildren(radar(r)); misShown = '' } else {
    const isNew = misShown !== m.logId
    const box = contract(m, isNew)
    if (!isNew) for (const d of box.querySelectorAll('details')) d.open = open.has(d.dataset.key)
    $('misList').replaceChildren(box); misShown = m.logId
  }
  misBefore = new Map(r.missions.map((x) => [x.logId, { done: progress(x).done, states: x.objectives.map((o) => o.state) }]))
  $('issuesNote').textContent = r.issues.length ? `Lista oficial atualizada em ${new Date(r.issuesUpdated).toLocaleDateString('pt-BR')}.` : r.issuesFailed ? 'Não consegui abrir a lista oficial agora.' : 'A lista oficial está sem bugs de missão.'
  $('issues').replaceChildren(...r.issues.map(issueBox))
}

// ---------- relatos de missão ----------
on('repExport', async () => { if (await api('exportReports')) toast('Relatos salvos. Mande o arquivo para o pessoal da org.') })
on('repImport', async () => { const r = await api('importReports'); if (r) { toast(r.added === 1 ? '1 relato novo.' : `${r.added} relatos novos.`); loadMissions() } })

// ---------- geral ----------
on('scmdb', () => api('openLink', { id: 'scmdb' }))
on('scmdbCopy', async () => { await api('copyScmdb'); toast('Link copiado. No SCMDB: clique no globo, cole e aperte Enter.') })
on('pickRoot', async () => { await api('pickRoot'); await refresh() })
on('findGame', async () => { const root = await api('findGame'); await refresh(); toast(root ? 'Jogo encontrado.' : 'Não achei o Star Citizen nos discos deste PC.', !root) }, 'Procurando...')
on('shaders', async () => { const r = await api('clearShaders'); if (!r.canceled) toast(r.failed ? 'Alguns shaders estavam em uso. Feche o jogo e tente de novo.' : r.removed ? 'Shaders limpos.' : 'Não havia shaders para limpar.', !!r.failed) })
// ---------- sobreposição ----------
const KEYS = { show: { id: 'tecla', st: 'panelKey', note: 'Dentro do jogo, faz o mesmo que o botão acima.' }, config: { id: 'tecla2', st: 'panelConfigKey', note: 'Opacidade, tamanho e posição, sem sair do jogo.' } }
let keyWait = ''
/** Traduz a tecla apertada para o nome que o Windows usa. */
function shortcutOf(e) {
  const c = e.code, key = /^Key[A-Z]$/.test(c) ? c[3] : /^Digit\d$/.test(c) ? c[5] : /^Numpad\d$/.test(c) ? `num${c[6]}` : /^(F\d+|Insert|Home|End|PageUp|PageDown)$/.test(c) ? c : ''
  return { mods: [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean), key }
}
function waitKey(name) {
  keyWait = name
  for (const [k, { id, st: field, note }] of Object.entries(KEYS)) {
    const on = k === name
    $(id).classList.toggle('wait', on)
    $(id).textContent = on ? 'Aperte as teclas' : st[field]
    $(`${id}Nota`).textContent = on ? 'Use uma tecla F, ou Ctrl ou Alt com outra tecla. Esc cancela.' : note
    $(`troca${id[0].toUpperCase()}${id.slice(1)}`).textContent = on ? 'Cancelar' : 'Trocar atalho'
  }
}
$('trocaTecla').onclick = () => waitKey(keyWait === 'show' ? '' : 'show')
$('trocaTecla2').onclick = () => waitKey(keyWait === 'config' ? '' : 'config')
addEventListener('keydown', (e) => {
  if (!keyWait) return
  e.preventDefault(); e.stopPropagation()
  if (e.key === 'Escape') return waitKey('')
  const { mods, key } = shortcutOf(e), name = keyWait
  if (!key) { $(KEYS[name].id).textContent = mods.length ? `${mods.join(' + ').replace('Control', 'Ctrl')} + ...` : 'Aperte as teclas'; return }
  waitKey('')
  run(null, () => setPanel({ [name]: [...mods, key].join('+') }))
}, true)
function drawPanel() {
  $('painel').checked = st.panel
  $('opaco').value = st.panelOpacity; $('opaco').style.setProperty('--v', `${st.panelOpacity}%`); $('opacoN').textContent = `${st.panelOpacity}%`
  $('opaco').disabled = $('moverPainel').disabled = $('padraoPainel').disabled = !st.panel
  drawTracking()
  if (!keyWait) waitKey('')
  $('painelMis').textContent = st.panel ? 'Desligar sobreposição' : 'Ligar sobreposição'
  $('painelMis').setAttribute('aria-pressed', st.panel)
}
const TRACK = { off: 'Liga a telemetria do jogo. Faça com o jogo fechado.', waiting: 'Ligado. Esperando o jogo abrir.', on: 'Conectado ao jogo.', denied: 'O jogo recusou a senha. Copie a senha das opções do jogo e cole abaixo.' }
function drawTracking() { $('segue').checked = st.tracking !== 'off'; $('segueNota').textContent = TRACK[st.tracking] }
const setTracking = async (patch) => { try { await api('tracking', patch) } finally { await refresh() } }
$('segue').onchange = () => run(null, async () => { const on = $('segue').checked; await setTracking({ on }); toast(on ? 'Pronto. Abra o jogo e rastreie uma missão.' : 'Desligado.') })
on('usaSenha', async () => { if (!$('senha').value.trim()) throw new Error('Cole a senha. Ela fica em Options, na aba Comms, FOIP, VR & Head Tracking.'); await setTracking({ on: true, pass: $('senha').value }); $('senha').value = '' })
$('misTrack').onclick = () => { goTo('ajustes'); setTimeout(() => $('rastreada').scrollIntoView({ block: 'center' }), 600) }
const setPanel = async (patch) => { try { await api('panel', patch) } finally { await refresh() } }
$('painel').onchange = () => run(null, () => setPanel({ on: $('painel').checked }))
on('painelMis', () => setPanel({ on: !st.panel }))
on('moverPainel', () => setPanel({ edit: true }))
on('padraoPainel', () => setPanel({ reset: true, edit: false }))
const saveOpacity = debounce(() => run(null, () => api('panel', { opacity: st.panelOpacity })), 60)
$('opaco').oninput = () => { st.panelOpacity = Number($('opaco').value); drawPanel(); saveOpacity() }
$('auto').onchange = () => run(null, () => api('saveSettings', { autoUpdate: $('auto').checked }))
$('variant').onchange = () => run(null, async () => { await api('saveSettings', { variant: $('variant').value }); bp = null; await refresh(); toast('Clique em Atualizar na tela Início para trocar.') })
document.querySelectorAll('[data-link]').forEach((b) => { b.onclick = () => run(b, () => api('openLink', { id: b.dataset.link })) })
$('bpSearch').oninput = debounce(() => { bpLimit = 60; drawBlueprints() }, 150); $('bpFilter').onchange = () => { bpLimit = 60; drawBlueprints() }
on('bpMore', () => { bpLimit += 60; drawBlueprints() })

// ---------- notícias e sininho ----------
let news = {}, newsTab = 'comunidade'
const GO = { comunidade: 'Explorar', links: 'Ler no site', novatos: 'Abrir guia', patch: 'Ver patch notes', videos: 'Assistir', central: 'Ver no GitHub' }
function when(t) {
  if (!t) return ''
  const m = Math.round((Date.now() - t) / 6e4)
  return m < 2 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : m < 2880 ? 'ontem' : m < 43200 ? `há ${Math.round(m / 1440)} dias` : new Date(t).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
}

let redraw = false
function drawNews(anim) {
  // Trocar os cartões no meio de um clique ou arrasto perderia o clique: espera soltar.
  if (drag) { redraw = true; return }
  stopMove()
  const list = news[newsTab] || []
  if (!list.length) {
    $('cards').replaceChildren(el('p', { className: 'note', textContent: newsTab === 'central' ? 'As novidades de cada versão da Central aparecem aqui.' : 'Carregando. Se demorar, confira a internet.' }))
    return
  }
  const left = anim ? 0 : $('cards').scrollLeft
  $('cards').replaceChildren(...list.map((i, n) => {
    const b = el('button', { className: `card${newsTab === 'central' ? ' notes' : ''}` })
    const img = i.image ? el('img', { src: i.image, alt: '', loading: 'lazy', draggable: false }) : null
    const pic = img ? el('span', { className: 'pic' }, el('span', { className: 'art' }, img), i.overlay ? el('span', { className: 'pop' }, el('img', { src: i.overlay, alt: '', draggable: false })) : '') : ''
    if (img) { b.classList.add('has-pic'); img.onerror = () => { pic.remove(); b.classList.remove('has-pic') } }
    b.append(el('span', { className: 'box' }, el('span', { className: 'txt' }, el('b', { textContent: i.title }), el('small', { textContent: i.body || when(i.date) }), i.body && i.date ? el('small', { className: 'date', textContent: when(i.date) }) : '', el('em', { textContent: i.action || GO[newsTab] }))), pic)
    if (i.overlay && !calm) {
      b.onpointermove = (e) => { if (drag?.moved) return; const r = b.getBoundingClientRect(); b.style.setProperty('--x', ((e.clientX - r.left) / r.width - 0.5).toFixed(3)); b.style.setProperty('--y', ((e.clientY - r.top) / r.height - 0.5).toFixed(3)) }
      b.onpointerleave = () => { b.style.setProperty('--x', 0); b.style.setProperty('--y', 0) }
    }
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
// Um só laço move a lista, na taxa do monitor: a posição persegue o alvo do mouse, da roda ou do impulso ao soltar.
let drag = null, glide = 0, pos = 0, goal = 0, lag = 40
function moveTo(x, ms) {
  const c = $('cards')
  if (!glide) pos = c.scrollLeft
  goal = Math.max(0, Math.min(c.scrollWidth - c.clientWidth, x)); lag = calm ? 0 : ms
  if (glide) return
  let then = performance.now()
  const step = (now) => {
    const dt = Math.max(0, Math.min(40, now - then)); then = now
    pos = lag ? pos + (goal - pos) * (1 - Math.exp(-dt / lag)) : goal
    if (Math.abs(goal - pos) < 0.4) pos = goal
    c.scrollLeft = pos
    glide = pos !== goal || drag?.moved ? requestAnimationFrame(step) : 0
  }
  glide = requestAnimationFrame(step)
}
function stopMove() { cancelAnimationFrame(glide); glide = 0 }
$('cards').addEventListener('wheel', (e) => { if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { moveTo((glide ? goal : $('cards').scrollLeft) + e.deltaY, 70); e.preventDefault() } else stopMove() }, { passive: false })

// Clicar e arrastar para o lado, com um deslize ao soltar.
$('cards').addEventListener('pointerdown', (e) => {
  stopMove()
  if (e.button === 0 && e.pointerType === 'mouse') drag = { x: e.clientX, left: $('cards').scrollLeft, last: e.clientX, at: e.timeStamp, v: 0, moved: false }
})
$('cards').addEventListener('pointermove', (e) => {
  if (!drag) return
  if (!drag.moved) {
    if (Math.abs(e.clientX - drag.x) < 6) return
    drag.moved = true; drag.x = e.clientX
    $('cards').setPointerCapture(e.pointerId)
    $('cards').classList.add('dragging')
  }
  const dt = Math.max(1, e.timeStamp - drag.at)
  drag.v = 0.7 * ((drag.last - e.clientX) / dt) + 0.3 * drag.v
  drag.last = e.clientX; drag.at = e.timeStamp
  moveTo(drag.left + drag.x - e.clientX, 28)
})
function endDrag(e) {
  const d = drag
  drag = null
  if (redraw) { redraw = false; setTimeout(drawNews, 0) }
  if (!d?.moved) return
  // Quem arrastou não quis abrir o cartão.
  const stop = (c) => { c.preventDefault(); c.stopPropagation() }
  $('cards').addEventListener('click', stop, { capture: true, once: true })
  setTimeout(() => { $('cards').removeEventListener('click', stop, true); $('cards').classList.remove('dragging') }, 0)
  if (e.type === 'pointerup' && e.timeStamp - d.at <= 80 && !calm) moveTo(goal + d.v * 260, 260)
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
onCentral((what) => { if (what === 'noticias') loadNews(); else if (what === 'jogo') refresh(); else if (what === 'missoes') { refresh(); loadMissions() } else if (what === 'sino') drawBell(); else if (what === 'abrir-sino') openBell(true) })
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
  if (next === 'missoes') { misLast = misShown = ''; loadMissions() }
  if (next === 'blueprints') loadBlueprints()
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
  const list = [...new Set([...(news.links || []).slice(0, 5), ...(news.patch || []).slice(0, 3)].map((i) => i.image).filter(Boolean))]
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

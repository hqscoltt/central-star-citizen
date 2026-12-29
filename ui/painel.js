const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e }
const panelBox = document.getElementById('box')
function drawBox(v) {
  if (!v.title) { panelBox.replaceChildren(el('h1', '', 'Nenhuma missão em andamento'), el('p', 'dim', 'Aceite uma missão e ela aparece aqui.')); return }
  panelBox.replaceChildren(
    ...(v.tracked ? [el('p', 'dim', 'Rastreada no jogo')] : []),
    el('h1', '', v.title),
    ...(v.rewards.length ? [el('div', 'tags', ...v.rewards.map((t) => el('span', '', t)))] : []),
    ...(v.objectives.length ? [el('ul', '', ...v.objectives.map((o) => el('li', o.done ? 'done' : '', o.text)))] : []),
    ...(v.left ? [el('p', 'dim', `E mais ${v.left} ${v.left === 1 ? 'objetivo' : 'objetivos'}.`)] : []),
    ...v.bugs.map((t) => el('p', 'warn', el('b', '', 'Bug conhecido: '), t)),
    ...v.tips.map((t) => el('p', 'warn', el('b', '', 'Relato da org: '), t.problem, ...(t.fix ? [el('b', '', ' Resolveu: '), t.fix] : []))),
    ...(v.others.length ? [el('p', 'dim', `Também em andamento: ${v.others.join(', ')}${v.more ? ` e mais ${v.more}` : ''}`)] : []))
}

const $ = (id) => document.getElementById(id)
const frame = $('frame')
let view = null, grab = null, box = null
function layout() { for (const [k, v] of Object.entries({ left: box.x, top: box.y, width: box.width, height: box.height })) frame.style[k] = `${v}px` }
function level(id, n) { $(id).value = n; $(id).style.setProperty('--v', `${(n - $(id).min) / ($(id).max - $(id).min) * 100}%`); $(`${id}N`).textContent = `${n}%` }

window.onPainel((v) => {
  view = v
  const b = document.body
  b.classList.toggle('baixo', v.low); b.classList.toggle('ajuste', v.edit)
  // As opções ficam do lado contrário da caixa.
  b.classList.toggle('direita', v.box.x + v.box.width / 2 < innerWidth / 2)
  b.style.setProperty('--a', v.opacity / 100)
  frame.style.zoom = ''
  $('box').style.zoom = v.zoom / 100
  if (!v.edit) { grab = null; frame.removeAttribute('style') } else if (!grab) { box = v.box; layout() }
  if (document.activeElement !== $('opacidade') || !v.edit) level('opacidade', v.opacity)
  if (document.activeElement !== $('texto') || !v.edit) level('texto', v.zoom)
  $('mostrar').checked = v.on
  $('teclas').textContent = `${v.keys.show} mostra e esconde. ${v.keys.config} ou Esc fecha esta tela.`
  drawBox(v)
  focusHint()
})

function focusHint() { document.body.classList.toggle('preso', !!view?.edit && !document.hasFocus()) }
addEventListener('focus', focusHint); addEventListener('blur', focusHint)

frame.addEventListener('pointerdown', (e) => {
  if (!view?.edit || e.button !== 0) return
  grab = { size: e.target.id === 'canto', x: e.clientX, y: e.clientY, from: { ...box } }
  frame.setPointerCapture(e.pointerId)
})
frame.addEventListener('pointermove', (e) => {
  if (!grab) return
  const f = grab.from, dx = e.clientX - grab.x, dy = e.clientY - grab.y, fit = (n, min, max) => Math.round(Math.min(Math.max(n, min), Math.max(min, max)))
  box = grab.size
    ? { ...f, width: fit(f.width + dx, view.min.width, innerWidth - f.x), height: fit(f.height + dy, view.min.height, innerHeight - f.y) }
    : { ...f, x: fit(f.x + dx, 0, innerWidth - f.width), y: fit(f.y + dy, 0, innerHeight - f.height) }
  layout()
})
function drop() { if (!grab) return; grab = null; window.ajustar('caixa', box) }
frame.addEventListener('pointerup', drop); frame.addEventListener('pointercancel', drop)
$('opacidade').oninput = () => { const n = Number($('opacidade').value); level('opacidade', n); document.body.style.setProperty('--a', n / 100); window.ajustar('opacidade', n) }
$('texto').oninput = () => { const n = Number($('texto').value); level('texto', n); $('box').style.zoom = n / 100; window.ajustar('texto', n) }
$('mostrar').onchange = () => window.ajustar('mostrar', $('mostrar').checked)
$('padrao').onclick = () => { document.activeElement.blur(); window.ajustar('padrao') }
$('pronto').onclick = () => window.ajustar('fim')

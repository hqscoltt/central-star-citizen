const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e }
const box = document.getElementById('box')
window.onPainel((v) => {
  document.body.classList.toggle('baixo', v.low)
  document.body.classList.toggle('ajuste', v.edit)
  document.body.style.setProperty('--a', v.opacity / 100)
  if (!v.title) { box.replaceChildren(el('h1', '', 'Nenhuma missão em andamento'), el('p', 'dim', 'Aceite uma missão e ela aparece aqui.')); return }
  box.replaceChildren(
    el('h1', '', v.title),
    ...(v.rewards.length ? [el('div', 'tags', ...v.rewards.map((t) => el('span', '', t)))] : []),
    ...(v.objectives.length ? [el('ul', '', ...v.objectives.map((o) => el('li', o.done ? 'done' : '', o.text)))] : []),
    ...(v.left ? [el('p', 'dim', `E mais ${v.left} ${v.left === 1 ? 'objetivo' : 'objetivos'}.`)] : []),
    ...v.bugs.map((t) => el('p', 'warn', el('b', '', 'Bug conhecido: '), t)),
    ...v.tips.map((t) => el('p', 'warn', el('b', '', 'Relato da org: '), t.problem, ...(t.fix ? [el('b', '', ' Resolveu: '), t.fix] : []))),
    ...(v.others.length ? [el('p', 'dim', `Também em andamento: ${v.others.join(', ')}${v.more ? ` e mais ${v.more}` : ''}`)] : []),
    ...(v.preview && !v.edit ? [el('p', 'dim', `${v.key} mostra e esconde.`)] : []))
})

// Modo de ajuste: arrastar a caixa move, arrastar o canto muda o tamanho.
let grab = null, frame = 0
addEventListener('pointerdown', (e) => {
  if (!document.body.classList.contains('ajuste') || e.button !== 0 || e.target.id === 'pronto') return
  grab = { kind: e.target.id === 'canto' ? 'tamanho' : 'mover', x: e.screenX, y: e.screenY }
  document.body.setPointerCapture(e.pointerId)
  window.mexer('inicio')
})
addEventListener('pointermove', (e) => {
  if (!grab) return
  grab.dx = e.screenX - grab.x; grab.dy = e.screenY - grab.y
  frame ||= requestAnimationFrame(() => { frame = 0; if (grab) window.mexer(grab.kind, grab.dx, grab.dy) })
})
function drop() { if (!grab) return; if (grab.dx !== undefined) window.mexer(grab.kind, grab.dx, grab.dy); grab = null; window.mexer('solta') }
addEventListener('pointerup', drop); addEventListener('pointercancel', drop)
document.getElementById('pronto').onclick = () => window.mexer('fim')

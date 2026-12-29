const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e }
window.onPainel((v) => {
  document.body.className = v.corner.split('-')[0]
  const box = document.getElementById('box')
  if (!v.title) {
    box.replaceChildren(el('h1', '', 'Nenhuma missão em andamento'), el('p', 'dim', v.preview ? 'O painel fica aqui. No jogo, Ctrl + F10 mostra e esconde.' : 'Aceite uma missão e ela aparece aqui.'))
    return
  }
  box.replaceChildren(
    el('h1', '', v.title),
    ...(v.rewards.length ? [el('div', 'tags', ...v.rewards.map((t) => el('span', '', t)))] : []),
    ...(v.objectives.length ? [el('ul', '', ...v.objectives.map((o) => el('li', o.done ? 'done' : '', o.text)))] : []),
    ...v.bugs.map((t) => el('p', 'warn', el('b', '', 'Bug conhecido: '), t)),
    ...v.tips.map((t) => el('p', 'warn', el('b', '', 'Relato da org: '), t.problem, ...(t.fix ? [el('b', '', ' Resolveu: '), t.fix] : []))),
    ...(v.others.length ? [el('p', 'dim', `Também em andamento: ${v.others.join(', ')}${v.more ? ` e mais ${v.more}` : ''}`)] : []),
    ...(v.preview ? [el('p', 'dim', 'Ctrl + F10 mostra e esconde.')] : []))
})

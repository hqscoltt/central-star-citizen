// Descobre o que é novo ou mudou no inglês do jogo depois de um patch.

/** antes/agora: inglês do jogo; nxAntes: tradução guardada na última leitura. */
function diffGame(antes, agora, nxAntes) {
  const out = {}
  for (const [k, v] of agora) if (antes.get(k) !== v) out[k] = nxAntes.get(k) ?? null
  return out
}

/** Continua pendente até o NX traduzir (o texto dele mudar) ou a tradução nem ter a linha. */
const isNew = (changes, key, nx) => nx === undefined || (Object.hasOwn(changes, key) && (changes[key] === null ? false : changes[key] === nx))

/** Linhas que o jogo já tem e a tradução ainda não: português da RSI ou, sem ele, o inglês. */
function fillMissing(text, pt, en, rsi) {
  const add = []
  for (const [k, v] of en) if (!pt.has(k)) add.push(`${k}=${rsi?.get(k) ?? v}`)
  return { text: add.length ? text.replace(/\s*$/, '\r\n') + add.join('\r\n') + '\r\n' : text, added: add.length }
}
module.exports = { diffGame, isNew, fillMissing }

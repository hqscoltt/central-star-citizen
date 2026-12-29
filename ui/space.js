// Fundo e sons próprios da Central, para quem não tem o RSI Launcher (ou o vídeo dele mudou).
function startSpace(host, still) {
  const c = document.createElement('canvas'), g = c.getContext('2d')
  host.append(c)
  let w, h, id = 0, stars = [], last = 0, planet
  // Sorteio fixo: o céu é sempre o mesmo.
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  function build() {
    w = c.width = host.clientWidth || innerWidth; h = c.height = host.clientHeight || innerHeight; seed = 7
    stars = Array.from({ length: Math.round(w * h / 3800) }, () => ({ x: rnd() * w, y: rnd() * h, d: 0.2 + rnd() * rnd() * 1.8, p: rnd() * 6.3 }))
    const r = Math.min(w, h * 1.5) * 0.42
    planet = document.createElement('canvas'); planet.width = planet.height = r * 2.6
    const p = planet.getContext('2d'), m = r * 1.3
    const halo = p.createRadialGradient(m, m, r * 0.97, m, m, r * 1.2)
    halo.addColorStop(0, 'rgba(111,178,220,.55)'); halo.addColorStop(0.3, 'rgba(84,173,247,.16)'); halo.addColorStop(1, 'transparent')
    p.fillStyle = halo; p.fillRect(0, 0, m * 2, m * 2)
    p.beginPath(); p.arc(m, m, r, 0, 7); p.clip()
    p.fillStyle = '#1b5878'; p.fillRect(0, 0, m * 2, m * 2)
    // Faixas de nuvem
    for (let i = 0; i < 90; i++) {
      p.fillStyle = `rgba(${rnd() > 0.5 ? '173,212,235' : '15,60,86'},${0.03 + rnd() * 0.09})`
      p.beginPath(); p.ellipse(m + (rnd() - 0.5) * r * 1.8, m + (rnd() - 0.5) * r * 2, r * (0.2 + rnd() * 0.7), r * (0.01 + rnd() * 0.06), -0.25, 0, 7); p.fill()
    }
    const shade = p.createRadialGradient(m - r * 0.55, m - r * 0.6, r * 0.2, m - r * 0.3, m - r * 0.35, r * 1.5)
    shade.addColorStop(0, 'rgba(190,226,248,.28)'); shade.addColorStop(0.4, 'rgba(10,29,41,.15)'); shade.addColorStop(0.85, 'rgba(4,13,20,.96)')
    p.fillStyle = shade; p.fillRect(0, 0, m * 2, m * 2)
  }
  function draw(t) {
    const sky = g.createLinearGradient(0, 0, w, h)
    sky.addColorStop(0, '#071722'); sky.addColorStop(0.55, '#0f3349'); sky.addColorStop(1, '#0a1d29')
    g.fillStyle = sky; g.fillRect(0, 0, w, h)
    for (const s of stars) {
      g.globalAlpha = 0.35 + 0.5 * Math.abs(Math.sin(s.p + t / 2600)); g.fillStyle = '#dcefff'
      g.fillRect((s.x + t * 0.003 * s.d) % w, s.y, s.d, s.d)
    }
    g.globalAlpha = 1
    g.drawImage(planet, w * 0.72 - planet.width / 2, h * 0.34 - planet.height / 2 + Math.sin(t / 9000) * 8)
  }
  const loop = (t) => { id = requestAnimationFrame(loop); if (t - last > 33) { last = t; draw(t) } }
  const resize = () => { build(); draw(last) }
  addEventListener('resize', resize); resize()
  return {
    play() { if (!id && !still) id = requestAnimationFrame(loop) },
    pause() { cancelAnimationFrame(id); id = 0 },
    remove() { cancelAnimationFrame(id); removeEventListener('resize', resize); c.remove() }
  }
}

let audio
function beep(kind) {
  audio ??= new AudioContext()
  const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime, [from, to, vol, len] = kind === 'click' ? [900, 420, 0.05, 0.09] : [1500, 1700, 0.012, 0.05]
  o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len)
  v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.0001, t + len)
  o.connect(v).connect(audio.destination); o.start(t); o.stop(t + len)
}

// O que a sobreposição pergunta ao Windows: qual janela está na frente e se o atalho está apertado.
// Não abre o processo do jogo, não instala gancho de teclado e não aperta teclas.
const koffi = require('koffi')
const u = koffi.load('user32.dll')
const GetForegroundWindow = u.func('intptr_t __stdcall GetForegroundWindow()')
const GetWindowThreadProcessId = u.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t, _Out_ uint32_t *)')
const GetClassNameW = u.func('int __stdcall GetClassNameW(intptr_t, _Out_ uint16_t *, int)')
const GetWindowTextW = u.func('int __stdcall GetWindowTextW(intptr_t, _Out_ uint16_t *, int)')
const GetWindowRect = u.func('int __stdcall GetWindowRect(intptr_t, _Out_ int32_t *)')
const GetAsyncKeyState = u.func('int16_t __stdcall GetAsyncKeyState(int)')
const SwitchToThisWindow = u.func('void __stdcall SwitchToThisWindow(intptr_t, int)')
const SetForegroundWindow = u.func('int __stdcall SetForegroundWindow(intptr_t)')

const text = (fn, h) => { const b = new Uint16Array(128); return String.fromCharCode(...b.subarray(0, fn(h, b, 128))) }
let last = null

/** Janela na frente: { hwnd, game, own }. Só pergunta o nome quando a janela muda. */
function look() {
  const hwnd = GetForegroundWindow()
  if (last && last.hwnd === hwnd) return last
  const pid = new Uint32Array(1)
  if (hwnd) GetWindowThreadProcessId(hwnd, pid)
  const own = pid[0] === process.pid
  return last = { hwnd, own, game: !own && !!hwnd && text(GetClassNameW, hwnd) === 'CryENGINE' && text(GetWindowTextW, hwnd).startsWith('Star Citizen') }
}

function rect(hwnd) {
  const r = new Int32Array(4)
  return GetWindowRect(hwnd, r) ? { x: r[0], y: r[1], width: r[2] - r[0], height: r[3] - r[1] } : null
}

module.exports = { look, rect, down: (vk) => GetAsyncKeyState(vk) < 0, focus: (hwnd) => SetForegroundWindow(hwnd), switchTo: (hwnd) => SwitchToThisWindow(hwnd, 1) }

const { contextBridge, ipcRenderer } = require('electron')
// A sobreposição só recebe texto pronto e avisa quando a caixa é arrastada: não tem acesso a nenhum comando da Central.
contextBridge.exposeInMainWorld('onPainel', (fn) => ipcRenderer.on('painel', (_e, view) => fn(view)))
contextBridge.exposeInMainWorld('mexer', (kind, dx, dy) => ipcRenderer.send('painel', { kind, dx, dy }))

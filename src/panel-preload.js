const { contextBridge, ipcRenderer } = require('electron')
// A sobreposição só recebe texto pronto e devolve os ajustes da própria caixa: não tem acesso a nenhum comando da Central.
contextBridge.exposeInMainWorld('onPainel', (fn) => ipcRenderer.on('painel', (_e, view) => fn(view)))
contextBridge.exposeInMainWorld('ajustar', (kind, value) => ipcRenderer.send('painel', { kind, value }))

const { contextBridge, ipcRenderer } = require('electron')
// O painel só recebe texto pronto: não tem acesso a nenhum comando da Central.
contextBridge.exposeInMainWorld('onPainel', (fn) => ipcRenderer.on('painel', (_e, view) => fn(view)))

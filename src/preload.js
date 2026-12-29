const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('onCentral', (fn) => ipcRenderer.on('central', (_e, what) => fn(what)))
contextBridge.exposeInMainWorld('api', async (name, args) => {
  const r = await ipcRenderer.invoke('api', name, args)
  if (r.error) throw new Error(r.error)
  return r.ok
})

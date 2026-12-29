// Atualização da própria Central pelas versões publicadas no GitHub.
const { app } = require('electron')
const EVERY = 2 * 36e5

function createUpdater(changed) {
  const info = { state: app.isPackaged ? 'idle' : 'disabled', version: '', percent: 0 }
  if (!app.isPackaged) return { info, check: async () => {}, install() {} }
  const { autoUpdater } = require('electron-updater')
  const set = (patch) => { Object.assign(info, patch); changed() }
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('checking-for-update', () => set({ state: 'checking' }))
  autoUpdater.on('update-not-available', () => set({ state: 'none' }))
  autoUpdater.on('update-available', (i) => set({ state: 'downloading', version: i.version, percent: 0 }))
  autoUpdater.on('download-progress', (p) => { const n = Math.floor(p.percent); if (n !== info.percent) set({ percent: n }) })
  autoUpdater.on('update-downloaded', (i) => set({ state: 'ready', version: i.version }))
  autoUpdater.on('error', () => { if (info.state !== 'ready') set({ state: 'error' }) })
  const check = async () => { if (!['ready', 'checking', 'downloading'].includes(info.state)) try { await autoUpdater.checkForUpdates() } catch { /* o evento error já avisou */ } }
  setInterval(check, EVERY)
  return { info, check, install() { if (info.state === 'ready') autoUpdater.quitAndInstall(true, true) } }
}
module.exports = { createUpdater }

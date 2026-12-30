const { contextBridge, ipcRenderer } = require('electron');

const desktopApi = {
  isDesktop: true,
  openFileDialog: () => ipcRenderer.invoke('radicraft:open-file-dialog'),
  saveAndClose: (fileName, content) => ipcRenderer.invoke('radicraft:save-and-close', { fileName, content }),
  getWindowState: () => ipcRenderer.invoke('radicraft:get-window-state'),
  setWindowSize: (width, height) => ipcRenderer.invoke('radicraft:set-window-size', { width, height }),
  setWindowMode: (mode) => ipcRenderer.invoke('radicraft:set-window-mode', mode),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('radicraft:set-always-on-top', Boolean(flag)),
  setCloseGuard: (flag) => ipcRenderer.send('radicraft:set-close-guard', Boolean(flag)),
  confirmClose: () => ipcRenderer.send('radicraft:confirm-close'),
  onCloseRequested: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('radicraft:close-requested', handler);
    return () => ipcRenderer.removeListener('radicraft:close-requested', handler);
  },
};

contextBridge.exposeInMainWorld('radicraftDesktop', desktopApi);
contextBridge.exposeInMainWorld('chemrawDesktop', desktopApi);

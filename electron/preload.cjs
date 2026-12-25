const { contextBridge, ipcRenderer } = require('electron');

const desktopApi = {
  isDesktop: true,
  getWindowState: () => ipcRenderer.invoke('radicraft:get-window-state'),
  setWindowSize: (width, height) => ipcRenderer.invoke('radicraft:set-window-size', { width, height }),
  setWindowMode: (mode) => ipcRenderer.invoke('radicraft:set-window-mode', mode),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('radicraft:set-always-on-top', Boolean(flag)),
};

contextBridge.exposeInMainWorld('radicraftDesktop', desktopApi);
contextBridge.exposeInMainWorld('chemrawDesktop', desktopApi);

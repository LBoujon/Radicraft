const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('chemrawDesktop', {
  isDesktop: true,
  getWindowState: () => ipcRenderer.invoke('chemraw:get-window-state'),
  setWindowSize: (width, height) => ipcRenderer.invoke('chemraw:set-window-size', { width, height }),
  setWindowMode: (mode) => ipcRenderer.invoke('chemraw:set-window-mode', mode),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('chemraw:set-always-on-top', Boolean(flag)),
});

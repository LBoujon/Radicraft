const { app, BrowserWindow, shell } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 640,
    title: 'ChemRaw — Libre como un radical',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    backgroundColor: '#12151e',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.env.CHEMRAW_DEV_URL) {
    win.loadURL(process.env.CHEMRAW_DEV_URL);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // Allow Ctrl+/Ctrl-/Ctrl+0 UI zoom in desktop app (especially useful on HiDPI Linux screens)
  win.webContents.on('before-input-event', (event, input) => {
    if (!input.control && !input.meta) return;
    if (input.key === '+' || input.key === '=') {
      win.webContents.setZoomFactor(Math.min(2, +(win.webContents.getZoomFactor() + 0.1).toFixed(2)));
      event.preventDefault();
    } else if (input.key === '-') {
      win.webContents.setZoomFactor(Math.max(0.7, +(win.webContents.getZoomFactor() - 0.1).toFixed(2)));
      event.preventDefault();
    }
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

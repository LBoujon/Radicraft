const { app, BrowserWindow, ipcMain, nativeImage, shell } = require('electron');
const fs = require('fs');
const path = require('path');

// Associate running window with radicraft.desktop (Wayland app_id / Linux taskbar icon)
app.setName('Radicraft');
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('disable-features', 'Vulkan,DefaultANGLEVulkan,VulkanFromANGLE');
  app.commandLine.appendSwitch('use-angle', 'gl');
  if (typeof app.setDesktopName === 'function') {
    app.setDesktopName('radicraft.desktop');
  }
}

function getAppIcon() {
  const candidates = process.platform === 'win32'
    ? [
        path.join(__dirname, '..', 'build', 'icon.ico'),
        path.join(__dirname, '..', 'build', 'icon.png'),
      ]
    : [
        path.join(__dirname, '..', 'build', 'icon.png'),
        path.join(__dirname, '..', 'public', 'icon-512.png'),
      ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) return img;
    }
  }
  return undefined;
}

function getStateFilePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState() {
  try {
    const raw = fs.readFileSync(getStateFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        width: Number.isFinite(parsed.width) && parsed.width >= 960 ? parsed.width : 1440,
        height: Number.isFinite(parsed.height) && parsed.height >= 640 ? parsed.height : 920,
        x: Number.isFinite(parsed.x) ? parsed.x : undefined,
        y: Number.isFinite(parsed.y) ? parsed.y : undefined,
        maximized: Boolean(parsed.maximized),
        fullScreen: Boolean(parsed.fullScreen),
        alwaysOnTop: Boolean(parsed.alwaysOnTop),
        zoomFactor: Number.isFinite(parsed.zoomFactor) && parsed.zoomFactor >= 0.7 && parsed.zoomFactor <= 2 ? parsed.zoomFactor : 1,
      };
    }
  } catch {
    // First launch or missing file
  }
  return { width: 1440, height: 920, maximized: false, fullScreen: false, alwaysOnTop: false, zoomFactor: 1 };
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMax = win.isMaximized();
    const isFull = win.isFullScreen();
    const bounds = !isMax && !isFull ? win.getBounds() : win.__normalBounds || win.getBounds();
    const data = {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      maximized: isMax,
      fullScreen: isFull,
      alwaysOnTop: win.isAlwaysOnTop(),
      zoomFactor: win.webContents.getZoomFactor(),
    };
    fs.writeFileSync(getStateFilePath(), JSON.stringify(data, null, 2), 'utf8');
  } catch {
    // Ignore write errors
  }
}

let mainWin = null;

function createWindow() {
  const saved = loadWindowState();
  const appIcon = getAppIcon();
  const win = new BrowserWindow({
    width: saved.width,
    height: saved.height,
    ...(saved.x !== undefined && saved.y !== undefined ? { x: saved.x, y: saved.y } : {}),
    minWidth: 960,
    minHeight: 640,
    title: 'Radicraft — Libre como un radical',
    ...(appIcon ? { icon: appIcon } : {}),
    autoHideMenuBar: true,
    backgroundColor: '#12151e',
    alwaysOnTop: saved.alwaysOnTop,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });
  if (appIcon && typeof win.setIcon === 'function') {
    win.setIcon(appIcon);
  }

  mainWin = win;
  win.__normalBounds = { width: saved.width, height: saved.height, x: saved.x, y: saved.y };

  if (saved.maximized) win.maximize();
  if (saved.fullScreen) win.setFullScreen(true);

  const devUrl = process.env.RADICRAFT_DEV_URL || process.env.CHEMRAW_DEV_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  win.webContents.on('did-finish-load', () => {
    if (saved.zoomFactor && saved.zoomFactor !== 1) {
      win.webContents.setZoomFactor(saved.zoomFactor);
    }
  });

  const trackAndSave = () => {
    if (!win.isDestroyed() && !win.isMaximized() && !win.isFullScreen()) {
      win.__normalBounds = win.getBounds();
    }
    saveWindowState(win);
  };

  let saveTimer = null;
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(trackAndSave, 250);
  };

  let closeGuard = false;
  let allowForceClose = false;
  ipcMain.removeAllListeners('radicraft:set-close-guard');
  ipcMain.removeAllListeners('radicraft:confirm-close');
  ipcMain.on('radicraft:set-close-guard', (_e, flag) => {
    closeGuard = Boolean(flag);
  });
  ipcMain.on('radicraft:confirm-close', () => {
    allowForceClose = true;
    win.close();
  });

  win.on('resize', scheduleSave);
  win.on('move', scheduleSave);
  win.on('maximize', scheduleSave);
  win.on('unmaximize', scheduleSave);
  win.on('enter-full-screen', scheduleSave);
  win.on('leave-full-screen', scheduleSave);
  win.on('close', (e) => {
    saveWindowState(win);
    if (closeGuard && !allowForceClose) {
      e.preventDefault();
      win.webContents.send('radicraft:close-requested');
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // Allow Ctrl+/Ctrl- UI zoom in desktop app (saved across sessions)
  win.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F11' && input.type === 'keyDown') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
      return;
    }
    if (!input.control && !input.meta) return;
    if (input.key === '+' || input.key === '=') {
      win.webContents.setZoomFactor(Math.min(2, +(win.webContents.getZoomFactor() + 0.1).toFixed(2)));
      scheduleSave();
      event.preventDefault();
    } else if (input.key === '-') {
      win.webContents.setZoomFactor(Math.max(0.7, +(win.webContents.getZoomFactor() - 0.1).toFixed(2)));
      scheduleSave();
      event.preventDefault();
    }
  });
}

function getWindowStatePayload(win) {
  if (!win || win.isDestroyed()) {
    return { width: 1440, height: 920, maximized: false, fullScreen: false, alwaysOnTop: false };
  }
  const bounds = win.getBounds();
  return {
    width: bounds.width,
    height: bounds.height,
    maximized: win.isMaximized(),
    fullScreen: win.isFullScreen(),
    alwaysOnTop: win.isAlwaysOnTop(),
  };
}

ipcMain.handle('radicraft:get-window-state', () => getWindowStatePayload(mainWin));

ipcMain.handle('radicraft:set-window-size', (_e, { width, height }) => {
  if (!mainWin || mainWin.isDestroyed()) return null;
  const w = Math.max(960, Math.min(3840, Math.round(Number(width) || 1440)));
  const h = Math.max(640, Math.min(2400, Math.round(Number(height) || 920)));
  if (mainWin.isFullScreen()) mainWin.setFullScreen(false);
  if (mainWin.isMaximized()) mainWin.unmaximize();
  mainWin.setSize(w, h, true);
  mainWin.center();
  saveWindowState(mainWin);
  return getWindowStatePayload(mainWin);
});

ipcMain.handle('radicraft:set-window-mode', (_e, mode) => {
  if (!mainWin || mainWin.isDestroyed()) return null;
  if (mode === 'fullscreen') {
    mainWin.setFullScreen(true);
  } else if (mode === 'maximized') {
    if (mainWin.isFullScreen()) mainWin.setFullScreen(false);
    mainWin.maximize();
  } else {
    if (mainWin.isFullScreen()) mainWin.setFullScreen(false);
    if (mainWin.isMaximized()) mainWin.unmaximize();
  }
  saveWindowState(mainWin);
  return getWindowStatePayload(mainWin);
});

ipcMain.handle('radicraft:set-always-on-top', (_e, flag) => {
  if (!mainWin || mainWin.isDestroyed()) return null;
  mainWin.setAlwaysOnTop(Boolean(flag));
  saveWindowState(mainWin);
  return getWindowStatePayload(mainWin);
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

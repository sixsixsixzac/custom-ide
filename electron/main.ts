import { app, BrowserWindow, ipcMain } from 'electron';
import * as path from 'path';
import { registerFileSystemHandlers, disposeFileSystemWatchers } from './ipc/fileSystem';
import { registerTerminalHandlers, disposeAllTerminals } from './ipc/terminal';
import { registerSettingsHandlers } from './ipc/settings';
import { registerAIChatHandlers, disposeAIChatHandlers } from './ipc/aiChat';
import { registerGitHandlers } from './ipc/git';

const isDev = !app.isPackaged;

// Silence harmless Chromium DevTools warnings (Autofill.enable / Autofill.setAddresses)
// that are emitted as ERROR:CONSOLE noise in dev. These come from devtools' own CDP
// client, not from the app, and are unrelated to functionality.
app.commandLine.appendSwitch('log-level', '3');
app.commandLine.appendSwitch(
  'disable-features',
  'AutofillServerCommunication,AutofillShowTypePredictions',
);

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#1e1e1e',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#252526',
      symbolColor: '#cccccc',
      height: 35,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../out/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  registerFileSystemHandlers();
  registerTerminalHandlers();
  registerSettingsHandlers();
  registerAIChatHandlers();
  registerGitHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', async () => {
  disposeAllTerminals();
  disposeAIChatHandlers();
  await disposeFileSystemWatchers();
});

// Placeholder IPC handlers (UI-only phase)
ipcMain.handle('app:getVersion', () => app.getVersion());

ipcMain.handle('window:minimize', () => mainWindow?.minimize());
ipcMain.handle('window:maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.handle('window:close', () => mainWindow?.close());

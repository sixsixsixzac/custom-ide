import { app, BrowserWindow, ipcMain } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { registerFileSystemHandlers, disposeFileSystemWatchers } from './ipc/fileSystem';
import { registerTerminalHandlers, disposeAllTerminals } from './ipc/terminal';
import { registerSettingsHandlers } from './ipc/settings';
import { registerAIChatHandlers, disposeAIChatHandlers } from './ipc/aiChat';
import { registerGitHandlers } from './ipc/git';

const isDev = !app.isPackaged;

console.log('🚀 [ELECTRON] Main process starting...');
console.log('🔧 [ELECTRON] Development mode:', isDev);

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
  console.log('🪟 [ELECTRON] Creating main window...');

  const preloadPath = path.join(__dirname, 'preload.js');
  console.log('🔗 [ELECTRON] Resolved preload path:', preloadPath);
  console.log('🔗 [ELECTRON] Preload file exists:', fs.existsSync(preloadPath));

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
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  console.log('🌐 [ELECTRON] Window created, loading content...');

  mainWindow.webContents.on('preload-error', (_e, preloadPath, error) => {
    console.error('❌ [ELECTRON] preload-error at', preloadPath, '->', error);
  });
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    console.error('❌ [ELECTRON] render-process-gone:', details);
  });
  mainWindow.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    console.log(`[RENDERER ${level}] ${message} (${sourceId}:${line})`);
  });

  if (isDev) {
    console.log('🔧 [ELECTRON] Loading development server: http://localhost:3000');
    mainWindow.loadURL('http://localhost:3000');
    mainWindow.webContents.openDevTools();
  } else {
    console.log('📦 [ELECTRON] Loading production build:', path.join(__dirname, '../out/index.html'));
    mainWindow.loadFile(path.join(__dirname, '../out/index.html'));
  }

  mainWindow.on('closed', () => {
    console.log('❌ [ELECTRON] Main window closed');
    mainWindow = null;
  });
  
  console.log('✅ [ELECTRON] Main window setup complete');
}

app.whenReady().then(() => {
  console.log('⚡ [ELECTRON] App is ready, initializing handlers...');
  
  console.log('📁 [ELECTRON] Registering file system handlers...');
  registerFileSystemHandlers();
  
  console.log('🖥️ [ELECTRON] Registering terminal handlers...');
  registerTerminalHandlers();
  
  console.log('⚙️ [ELECTRON] Registering settings handlers...');
  registerSettingsHandlers();
  
  console.log('🤖 [ELECTRON] Registering AI chat handlers...');
  registerAIChatHandlers();
  
  console.log('🔀 [ELECTRON] Registering Git handlers...');
  registerGitHandlers();
  
  console.log('✅ [ELECTRON] All handlers registered successfully');
  
  createWindow();

  app.on('activate', () => {
    console.log('🔄 [ELECTRON] App activated');
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  console.log('🪟 [ELECTRON] All windows closed');
  if (process.platform !== 'darwin') {
    console.log('🚪 [ELECTRON] Quitting app (non-macOS)');
    app.quit();
  }
});

app.on('before-quit', async () => {
  console.log('🧹 [ELECTRON] Cleaning up before quit...');
  disposeAllTerminals();
  disposeAIChatHandlers();
  await disposeFileSystemWatchers();
  console.log('✅ [ELECTRON] Cleanup complete');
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

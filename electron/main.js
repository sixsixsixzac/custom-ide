"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const fileSystem_1 = require("./ipc/fileSystem");
const terminal_1 = require("./ipc/terminal");
const settings_1 = require("./ipc/settings");
const aiChat_1 = require("./ipc/aiChat");
const git_1 = require("./ipc/git");
const isDev = !electron_1.app.isPackaged;
console.log('🚀 [ELECTRON] Main process starting...');
console.log('🔧 [ELECTRON] Development mode:', isDev);
// Silence harmless Chromium DevTools warnings (Autofill.enable / Autofill.setAddresses)
// that are emitted as ERROR:CONSOLE noise in dev. These come from devtools' own CDP
// client, not from the app, and are unrelated to functionality.
electron_1.app.commandLine.appendSwitch('log-level', '3');
electron_1.app.commandLine.appendSwitch('disable-features', 'AutofillServerCommunication,AutofillShowTypePredictions');
let mainWindow = null;
function createWindow() {
    console.log('🪟 [ELECTRON] Creating main window...');
    const preloadPath = path.join(__dirname, 'preload.js');
    console.log('🔗 [ELECTRON] Resolved preload path:', preloadPath);
    console.log('🔗 [ELECTRON] Preload file exists:', fs.existsSync(preloadPath));
    mainWindow = new electron_1.BrowserWindow({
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
    }
    else {
        console.log('📦 [ELECTRON] Loading production build:', path.join(__dirname, '../out/index.html'));
        mainWindow.loadFile(path.join(__dirname, '../out/index.html'));
    }
    mainWindow.on('closed', () => {
        console.log('❌ [ELECTRON] Main window closed');
        mainWindow = null;
    });
    console.log('✅ [ELECTRON] Main window setup complete');
}
electron_1.app.whenReady().then(() => {
    console.log('⚡ [ELECTRON] App is ready, initializing handlers...');
    console.log('📁 [ELECTRON] Registering file system handlers...');
    (0, fileSystem_1.registerFileSystemHandlers)();
    console.log('🖥️ [ELECTRON] Registering terminal handlers...');
    (0, terminal_1.registerTerminalHandlers)();
    console.log('⚙️ [ELECTRON] Registering settings handlers...');
    (0, settings_1.registerSettingsHandlers)();
    console.log('🤖 [ELECTRON] Registering AI chat handlers...');
    (0, aiChat_1.registerAIChatHandlers)();
    console.log('🔀 [ELECTRON] Registering Git handlers...');
    (0, git_1.registerGitHandlers)();
    console.log('✅ [ELECTRON] All handlers registered successfully');
    createWindow();
    electron_1.app.on('activate', () => {
        console.log('🔄 [ELECTRON] App activated');
        if (electron_1.BrowserWindow.getAllWindows().length === 0)
            createWindow();
    });
});
electron_1.app.on('window-all-closed', () => {
    console.log('🪟 [ELECTRON] All windows closed');
    if (process.platform !== 'darwin') {
        console.log('🚪 [ELECTRON] Quitting app (non-macOS)');
        electron_1.app.quit();
    }
});
electron_1.app.on('before-quit', async () => {
    console.log('🧹 [ELECTRON] Cleaning up before quit...');
    (0, terminal_1.disposeAllTerminals)();
    (0, aiChat_1.disposeAIChatHandlers)();
    await (0, fileSystem_1.disposeFileSystemWatchers)();
    console.log('✅ [ELECTRON] Cleanup complete');
});
// Placeholder IPC handlers (UI-only phase)
electron_1.ipcMain.handle('app:getVersion', () => electron_1.app.getVersion());
electron_1.ipcMain.handle('window:minimize', () => mainWindow?.minimize());
electron_1.ipcMain.handle('window:maximize', () => {
    if (!mainWindow)
        return;
    if (mainWindow.isMaximized())
        mainWindow.unmaximize();
    else
        mainWindow.maximize();
});
electron_1.ipcMain.handle('window:close', () => mainWindow?.close());

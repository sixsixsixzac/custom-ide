import { ipcMain, dialog, BrowserWindow } from 'electron';
import * as fs from 'fs/promises';
import { Dirent } from 'fs';
import * as path from 'path';
import chokidar, { FSWatcher } from 'chokidar';

export interface DirEntry {
  name: string;
  path: string;
  type: 'file' | 'folder';
}

const watchers = new Map<string, FSWatcher>();

async function readDirectory(dirPath: string): Promise<DirEntry[]> {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const result = entries
    .filter((e) => !e.name.startsWith('.') && e.name !== 'node_modules')
    .map<DirEntry>((e) => ({
      name: e.name,
      path: path.join(dirPath, e.name),
      type: e.isDirectory() ? 'folder' : 'file',
    }));
  result.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return result;
}

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.turbo',
  '.cache',
  'out',
  'dist',
  'build',
  '.vscode',
  '.idea',
]);

const LIST_FILES_MAX = 5000;

async function walkFiles(
  root: string,
  dir: string,
  out: string[],
): Promise<void> {
  if (out.length >= LIST_FILES_MAX) return;
  let entries: Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (out.length >= LIST_FILES_MAX) return;
    if (e.name.startsWith('.') && e.name !== '.env') continue;
    if (e.isDirectory() && IGNORED_DIRS.has(e.name)) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) {
      await walkFiles(root, abs, out);
    } else if (e.isFile()) {
      out.push(path.relative(root, abs).split(path.sep).join('/'));
    }
  }
}

export function registerFileSystemHandlers(): void {
  console.log('📁 [IPC] Registering file system handlers...');
  
  ipcMain.handle('fs:openFolder', async (event) => {
    console.log('📂 [IPC] fs:openFolder called');
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return null;
    const result = await dialog.showOpenDialog(win, {
      properties: ['openDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const folderPath = result.filePaths[0];
    const entries = await readDirectory(folderPath);
    return { folderPath, entries };
  });

  ipcMain.handle('fs:readDir', async (_event, dirPath: string) => {
    return readDirectory(dirPath);
  });

  ipcMain.handle('fs:listFiles', async (_event, rootPath: string) => {
    const out: string[] = [];
    await walkFiles(rootPath, rootPath, out);
    out.sort((a, b) => a.localeCompare(b));
    return out;
  });

  ipcMain.handle('fs:readFile', async (_event, filePath: string) => {
    return fs.readFile(filePath, 'utf-8');
  });

  ipcMain.handle('fs:writeFile', async (_event, filePath: string, content: string) => {
    await fs.writeFile(filePath, content, 'utf-8');
    return true;
  });

  ipcMain.handle('fs:exists', async (_event, filePath: string) => {
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('fs:watch', (event, watchPath: string) => {
    if (watchers.has(watchPath)) return true;
    const watcher = chokidar.watch(watchPath, {
      ignored: /(^|[\\/])\.|node_modules/,
      ignoreInitial: true,
      depth: 99,
    });
    watcher.on('all', (eventName, changedPath) => {
      event.sender.send('fs:change', { event: eventName, path: changedPath });
    });
    watchers.set(watchPath, watcher);
    return true;
  });

  ipcMain.handle('fs:unwatch', async (_event, watchPath: string) => {
    const watcher = watchers.get(watchPath);
    if (watcher) {
      await watcher.close();
      watchers.delete(watchPath);
    }
    return true;
  });
  
  console.log('✅ [IPC] File system handlers registered successfully');
}

export async function disposeFileSystemWatchers(): Promise<void> {
  console.log('🧹 [IPC] Disposing file system watchers...');
  await Promise.all([...watchers.values()].map((w) => w.close()));
  watchers.clear();
  console.log('✅ [IPC] File system watchers disposed');
}

import { ipcMain, dialog, BrowserWindow } from 'electron';
import * as fs from 'fs/promises';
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

export function registerFileSystemHandlers(): void {
  ipcMain.handle('fs:openFolder', async (event) => {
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
}

export async function disposeFileSystemWatchers(): Promise<void> {
  await Promise.all([...watchers.values()].map((w) => w.close()));
  watchers.clear();
}

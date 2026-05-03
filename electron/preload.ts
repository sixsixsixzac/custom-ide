import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';

export interface DirEntry {
  name: string;
  path: string;
  type: 'file' | 'folder';
}

export interface OpenFolderResult {
  folderPath: string;
  entries: DirEntry[];
}

export interface FsChangeEvent {
  event: string;
  path: string;
}

const api = {
  getVersion: (): Promise<string> => ipcRenderer.invoke('app:getVersion'),
  window: {
    minimize: (): Promise<void> => ipcRenderer.invoke('window:minimize'),
    maximize: (): Promise<void> => ipcRenderer.invoke('window:maximize'),
    close: (): Promise<void> => ipcRenderer.invoke('window:close'),
  },
  fs: {
    openFolder: (): Promise<OpenFolderResult | null> =>
      ipcRenderer.invoke('fs:openFolder'),
    readDir: (dirPath: string): Promise<DirEntry[]> =>
      ipcRenderer.invoke('fs:readDir', dirPath),
    readFile: (filePath: string): Promise<string> =>
      ipcRenderer.invoke('fs:readFile', filePath),
    writeFile: (filePath: string, content: string): Promise<boolean> =>
      ipcRenderer.invoke('fs:writeFile', filePath, content),
    exists: (filePath: string): Promise<boolean> =>
      ipcRenderer.invoke('fs:exists', filePath),
    watch: (watchPath: string): Promise<boolean> =>
      ipcRenderer.invoke('fs:watch', watchPath),
    unwatch: (watchPath: string): Promise<boolean> =>
      ipcRenderer.invoke('fs:unwatch', watchPath),
    onChange: (cb: (e: FsChangeEvent) => void): (() => void) => {
      const listener = (_e: IpcRendererEvent, payload: FsChangeEvent) => cb(payload);
      ipcRenderer.on('fs:change', listener);
      return () => ipcRenderer.off('fs:change', listener);
    },
  },
  settings: {
    getRecentFolder: (): Promise<string | null> =>
      ipcRenderer.invoke('settings:getRecentFolder'),
    setRecentFolder: (folder: string | null): Promise<boolean> =>
      ipcRenderer.invoke('settings:setRecentFolder', folder),
    getUI: (): Promise<Record<string, unknown>> =>
      ipcRenderer.invoke('settings:getUI'),
    setUI: (ui: Record<string, unknown>): Promise<boolean> =>
      ipcRenderer.invoke('settings:setUI', ui),
    getAI: (): Promise<Record<string, unknown>> =>
      ipcRenderer.invoke('settings:getAI'),
    setAI: (ai: Record<string, unknown>): Promise<boolean> =>
      ipcRenderer.invoke('settings:setAI', ai),
  },
  terminal: {
    create: (options: { id: string; cwd?: string; cols?: number; rows?: number }): Promise<boolean> =>
      ipcRenderer.invoke('terminal:create', options),
    write: (id: string, data: string): Promise<boolean> =>
      ipcRenderer.invoke('terminal:write', id, data),
    resize: (id: string, cols: number, rows: number): Promise<boolean> =>
      ipcRenderer.invoke('terminal:resize', id, cols, rows),
    dispose: (id: string): Promise<boolean> =>
      ipcRenderer.invoke('terminal:dispose', id),
    onData: (id: string, cb: (data: string) => void): (() => void) => {
      const channel = `terminal:data:${id}`;
      const listener = (_e: IpcRendererEvent, data: string) => cb(data);
      ipcRenderer.on(channel, listener);
      return () => ipcRenderer.off(channel, listener);
    },
    onExit: (id: string, cb: (code: number) => void): (() => void) => {
      const channel = `terminal:exit:${id}`;
      const listener = (_e: IpcRendererEvent, code: number) => cb(code);
      ipcRenderer.on(channel, listener);
      return () => ipcRenderer.off(channel, listener);
    },
  },
};

contextBridge.exposeInMainWorld('electronAPI', api);

export type ElectronAPI = typeof api;

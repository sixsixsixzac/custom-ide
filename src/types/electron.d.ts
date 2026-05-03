export {};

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

export interface ElectronAPI {
  getVersion: () => Promise<string>;
  window: {
    minimize: () => Promise<void>;
    maximize: () => Promise<void>;
    close: () => Promise<void>;
  };
  fs: {
    openFolder: () => Promise<OpenFolderResult | null>;
    readDir: (dirPath: string) => Promise<DirEntry[]>;
    readFile: (filePath: string) => Promise<string>;
    writeFile: (filePath: string, content: string) => Promise<boolean>;
    exists: (filePath: string) => Promise<boolean>;
    watch: (watchPath: string) => Promise<boolean>;
    unwatch: (watchPath: string) => Promise<boolean>;
    onChange: (cb: (e: FsChangeEvent) => void) => () => void;
  };
  settings: {
    getRecentFolder: () => Promise<string | null>;
    setRecentFolder: (folder: string | null) => Promise<boolean>;
    getUI: () => Promise<Record<string, unknown>>;
    setUI: (ui: { [key: string]: unknown }) => Promise<boolean>;
    getAI: () => Promise<Record<string, unknown>>;
    setAI: (ai: { [key: string]: unknown }) => Promise<boolean>;
  };
  terminal: {
    create: (options: {
      id: string;
      cwd?: string;
      cols?: number;
      rows?: number;
    }) => Promise<boolean>;
    write: (id: string, data: string) => Promise<boolean>;
    resize: (id: string, cols: number, rows: number) => Promise<boolean>;
    dispose: (id: string) => Promise<boolean>;
    onData: (id: string, cb: (data: string) => void) => () => void;
    onExit: (id: string, cb: (code: number) => void) => () => void;
  };
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

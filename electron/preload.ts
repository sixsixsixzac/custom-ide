import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';

console.log('[PRELOAD] boot: preload.ts loading');

const w = globalThis as unknown as {
  addEventListener: (type: string, cb: (e: unknown) => void) => void;
};
w.addEventListener('error', (e: unknown) => {
  const ev = e as { message?: string; filename?: string; lineno?: number; error?: { stack?: string } };
  console.log('[PRELOAD] window.error:', ev.message, 'at', ev.filename + ':' + ev.lineno, ev.error?.stack);
});
w.addEventListener('unhandledrejection', (e: unknown) => {
  const ev = e as { reason?: unknown };
  const reason = ev.reason as { stack?: string } | undefined;
  console.log('[PRELOAD] unhandledrejection:', String(ev.reason), reason?.stack);
});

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

export interface GitStatusResult {
  current: string;
  tracking: string | null;
  ahead: number;
  behind: number;
  files: GitFile[];
}

export interface GitFile {
  path: string;
  index: string;
  working_tree: string;
}

export interface GitBranch {
  name: string;
  current: boolean;
  remote: string | null;
}

export interface GitCommit {
  hash: string;
  message: string;
  author: string;
  date: string;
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
    listFiles: (rootPath: string): Promise<string[]> =>
      ipcRenderer.invoke('fs:listFiles', rootPath),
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
    getProjectTabs: (
      rootPath: string,
    ): Promise<{
      tabs: Array<{ path: string; name: string; language: string }>;
      activeTabPath: string | null;
    }> => ipcRenderer.invoke('settings:getProjectTabs', rootPath),
    setProjectTabs: (
      rootPath: string,
      payload: {
        tabs: Array<{ path: string; name: string; language: string }>;
        activeTabPath: string | null;
      },
    ): Promise<boolean> => ipcRenderer.invoke('settings:setProjectTabs', rootPath, payload),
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
  ai: {
    stream: (req: {
      id: string;
      provider: string;
      apiKey: string;
      baseUrl: string;
      model: string;
      effort?: 'low' | 'medium' | 'high' | 'extra-high' | 'max';
      mode?: 'agent' | 'ask' | 'plan';
      rootPath?: string | null;
      messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
    }): Promise<boolean> => ipcRenderer.invoke('ai:stream', req),
    abort: (id: string): Promise<boolean> => ipcRenderer.invoke('ai:stream:abort', id),
    answerQuestion: (toolCallId: string, answer: string[]): Promise<boolean> =>
      ipcRenderer.invoke('ai:question:answer', { toolCallId, answer }),
    onData: (id: string, cb: (data: string) => void): (() => void) => {
      const channel = `ai:stream:data:${id}`;
      const listener = (_e: IpcRendererEvent, data: string) => cb(data);
      ipcRenderer.on(channel, listener);
      return () => ipcRenderer.off(channel, listener);
    },
    onUsage: (
      id: string,
      cb: (u: {
        inputTokens: number;
        outputTokens: number;
        cacheCreationTokens?: number;
        cacheReadTokens?: number;
      }) => void,
    ): (() => void) => {
      const channel = `ai:stream:usage:${id}`;
      const listener = (
        _e: IpcRendererEvent,
        u: {
          inputTokens: number;
          outputTokens: number;
          cacheCreationTokens?: number;
          cacheReadTokens?: number;
        },
      ) => cb(u);
      ipcRenderer.on(channel, listener);
      return () => ipcRenderer.off(channel, listener);
    },
    onToolStart: (
      id: string,
      cb: (p: { toolCallId: string; name: string; input: unknown }) => void,
    ): (() => void) => {
      const channel = `ai:stream:tool:start:${id}`;
      const listener = (
        _e: IpcRendererEvent,
        p: { toolCallId: string; name: string; input: unknown },
      ) => cb(p);
      ipcRenderer.on(channel, listener);
      return () => ipcRenderer.off(channel, listener);
    },
    onToolEnd: (
      id: string,
      cb: (p: {
        toolCallId: string;
        content: string;
        isError?: boolean;
        previousContent?: string | null;
      }) => void,
    ): (() => void) => {
      const channel = `ai:stream:tool:end:${id}`;
      const listener = (
        _e: IpcRendererEvent,
        p: {
          toolCallId: string;
          content: string;
          isError?: boolean;
          previousContent?: string | null;
        },
      ) => cb(p);
      ipcRenderer.on(channel, listener);
      return () => ipcRenderer.off(channel, listener);
    },
    onEnd: (id: string, cb: () => void): (() => void) => {
      const channel = `ai:stream:end:${id}`;
      const listener = () => cb();
      ipcRenderer.on(channel, listener);
      return () => ipcRenderer.off(channel, listener);
    },
    onError: (id: string, cb: (message: string) => void): (() => void) => {
      const channel = `ai:stream:error:${id}`;
      const listener = (_e: IpcRendererEvent, message: string) => cb(message);
      ipcRenderer.on(channel, listener);
      return () => ipcRenderer.off(channel, listener);
    },
  },
  git: {
    isRepo: (repoPath: string): Promise<boolean> =>
      ipcRenderer.invoke('git:isRepo', repoPath),
    status: (repoPath: string): Promise<GitStatusResult> =>
      ipcRenderer.invoke('git:status', repoPath),
    branches: (repoPath: string): Promise<GitBranch[]> =>
      ipcRenderer.invoke('git:branches', repoPath),
    commits: (repoPath: string, limit?: number): Promise<GitCommit[]> =>
      ipcRenderer.invoke('git:commits', repoPath, limit),
    stage: (repoPath: string, files: string[]): Promise<boolean> =>
      ipcRenderer.invoke('git:stage', repoPath, files),
    unstage: (repoPath: string, files: string[]): Promise<boolean> =>
      ipcRenderer.invoke('git:unstage', repoPath, files),
    commit: (repoPath: string, message: string): Promise<boolean> =>
      ipcRenderer.invoke('git:commit', repoPath, message),
    push: (repoPath: string, remote?: string, branch?: string): Promise<boolean> =>
      ipcRenderer.invoke('git:push', repoPath, remote, branch),
    pull: (repoPath: string, remote?: string, branch?: string): Promise<boolean> =>
      ipcRenderer.invoke('git:pull', repoPath, remote, branch),
    checkout: (repoPath: string, branch: string): Promise<boolean> =>
      ipcRenderer.invoke('git:checkout', repoPath, branch),
    createBranch: (repoPath: string, branch: string, checkout?: boolean): Promise<boolean> =>
      ipcRenderer.invoke('git:createBranch', repoPath, branch, checkout),
    discard: (repoPath: string, files: string[]): Promise<boolean> =>
      ipcRenderer.invoke('git:discard', repoPath, files),
  },
};

contextBridge.exposeInMainWorld('electronAPI', api);
console.log('[PRELOAD] exposed electronAPI on window');

export type ElectronAPI = typeof api;

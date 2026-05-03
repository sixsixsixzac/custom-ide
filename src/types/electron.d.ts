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
    listFiles: (rootPath: string) => Promise<string[]>;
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
    getProjectTabs: (
      rootPath: string,
    ) => Promise<{
      tabs: Array<{ path: string; name: string; language: string }>;
      activeTabPath: string | null;
    }>;
    setProjectTabs: (
      rootPath: string,
      payload: {
        tabs: Array<{ path: string; name: string; language: string }>;
        activeTabPath: string | null;
      },
    ) => Promise<boolean>;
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
    }) => Promise<boolean>;
    abort: (id: string) => Promise<boolean>;
    answerQuestion?: (toolCallId: string, answer: string[]) => Promise<boolean>;
    onData: (id: string, cb: (data: string) => void) => () => void;
    onUsage: (
      id: string,
      cb: (u: {
        inputTokens: number;
        outputTokens: number;
        cacheCreationTokens?: number;
        cacheReadTokens?: number;
      }) => void,
    ) => () => void;
    onToolStart?: (
      id: string,
      cb: (p: { toolCallId: string; name: string; input: unknown }) => void,
    ) => () => void;
    onToolEnd?: (
      id: string,
      cb: (p: {
        toolCallId: string;
        content: string;
        isError?: boolean;
        previousContent?: string | null;
      }) => void,
    ) => () => void;
    onEnd: (id: string, cb: () => void) => () => void;
    onError: (id: string, cb: (message: string) => void) => () => void;
  };
  git: {
    isRepo: (repoPath: string) => Promise<boolean>;
    status: (repoPath: string) => Promise<GitStatusResult>;
    branches: (repoPath: string) => Promise<GitBranch[]>;
    commits: (repoPath: string, limit?: number) => Promise<GitCommit[]>;
    stage: (repoPath: string, files: string[]) => Promise<boolean>;
    unstage: (repoPath: string, files: string[]) => Promise<boolean>;
    commit: (repoPath: string, message: string) => Promise<boolean>;
    push: (repoPath: string, remote?: string, branch?: string) => Promise<boolean>;
    pull: (repoPath: string, remote?: string, branch?: string) => Promise<boolean>;
    checkout: (repoPath: string, branch: string) => Promise<boolean>;
    createBranch: (repoPath: string, branch: string, checkout?: boolean) => Promise<boolean>;
    discard: (repoPath: string, files: string[]) => Promise<boolean>;
  };
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

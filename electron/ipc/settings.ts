import { app, ipcMain } from 'electron';
import * as fs from 'fs/promises';
import * as path from 'path';

interface PersistedTab {
  path: string;
  name: string;
  language: string;
}

interface PersistedProjectTabs {
  tabs: PersistedTab[];
  activeTabPath: string | null;
}

interface PersistedSettings {
  recentFolder?: string;
  projectTabs?: Record<string, PersistedProjectTabs>;
  ui?: {
    sidebarWidth?: number;
    fileTreeIconSize?: number;
    fileTreeFontSize?: string;
    fileTreeItemPadding?: string;
    fileTreeGap?: string;
    theme?: string;
    showFileTree?: boolean;
    showChatPanel?: boolean;
  };
  ai?: {
    provider?: string;
    apiKey?: string;
    baseUrl?: string;
    model?: string;
  };
}

let cache: PersistedSettings | null = null;

function settingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

async function load(): Promise<PersistedSettings> {
  if (cache) return cache;
  try {
    const raw = await fs.readFile(settingsPath(), 'utf-8');
    cache = JSON.parse(raw) as PersistedSettings;
  } catch {
    cache = {};
  }
  return cache;
}

async function save(next: PersistedSettings): Promise<void> {
  cache = next;
  await fs.mkdir(path.dirname(settingsPath()), { recursive: true });
  await fs.writeFile(settingsPath(), JSON.stringify(next, null, 2), 'utf-8');
}

export function registerSettingsHandlers(): void {
  console.log('⚙️ [IPC] Registering settings handlers...');
  
  ipcMain.handle('settings:getRecentFolder', async () => {
    const s = await load();
    if (!s.recentFolder) return null;
    try {
      await fs.access(s.recentFolder);
      return s.recentFolder;
    } catch {
      return null;
    }
  });

  ipcMain.handle('settings:setRecentFolder', async (_event, folder: string | null) => {
    const s = await load();
    if (folder) s.recentFolder = folder;
    else delete s.recentFolder;
    await save(s);
    return true;
  });

  ipcMain.handle('settings:getUI', async () => {
    const s = await load();
    return s.ui || {};
  });

  ipcMain.handle('settings:setUI', async (_event, ui: PersistedSettings['ui']) => {
    const s = await load();
    s.ui = { ...s.ui, ...ui };
    await save(s);
    return true;
  });

  ipcMain.handle('settings:getAI', async () => {
    const s = await load();
    return s.ai || {};
  });

  ipcMain.handle('settings:setAI', async (_event, ai: PersistedSettings['ai']) => {
    const s = await load();
    s.ai = { ...s.ai, ...ai };
    await save(s);
    return true;
  });

  ipcMain.handle('settings:getProjectTabs', async (_event, rootPath: string) => {
    const s = await load();
    const entry = s.projectTabs?.[rootPath];
    if (!entry) return { tabs: [], activeTabPath: null };
    return entry;
  });

  ipcMain.handle(
    'settings:setProjectTabs',
    async (_event, rootPath: string, payload: PersistedProjectTabs) => {
      const s = await load();
      const next = { ...(s.projectTabs ?? {}) };
      if (!payload || payload.tabs.length === 0) {
        delete next[rootPath];
      } else {
        next[rootPath] = payload;
      }
      s.projectTabs = next;
      await save(s);
      return true;
    },
  );
  
  console.log('✅ [IPC] Settings handlers registered successfully');
}

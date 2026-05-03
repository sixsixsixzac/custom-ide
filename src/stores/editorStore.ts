import { create } from 'zustand';
import type { OpenTab } from '@/types';

interface EditorState {
  tabs: OpenTab[];
  activeTabId: string | null;
  projectRoot: string | null;
  pendingReveal: { tabId: string; lineStart: number; lineEnd: number; nonce: number } | null;
  openTab: (tab: OpenTab) => void;
  openFile: (filePath: string, name: string, language: string) => Promise<void>;
  saveActive: () => Promise<boolean>;
  closeTab: (id: string) => void;
  setActiveTab: (id: string) => void;
  updateContent: (id: string, content: string) => void;
  requestReveal: (tabId: string, lineStart: number, lineEnd: number) => void;
  clearPendingReveal: () => void;
  loadProjectTabs: (rootPath: string) => Promise<void>;
  closeAllTabs: () => void;
}

function persistTabs(rootPath: string | null, tabs: OpenTab[], activeTabId: string | null): void {
  if (!rootPath) return;
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  if (!api?.settings.setProjectTabs) return;
  const payload = {
    tabs: tabs.map((t) => ({ path: t.path, name: t.name, language: t.language })),
    activeTabPath:
      activeTabId && tabs.find((t) => t.id === activeTabId)?.path
        ? tabs.find((t) => t.id === activeTabId)!.path
        : null,
  };
  api.settings.setProjectTabs(rootPath, payload).catch(() => undefined);
}

export const useEditorStore = create<EditorState>((set, get) => ({
  tabs: [],
  activeTabId: null,
  projectRoot: null,
  pendingReveal: null,

  openTab: (tab) =>
    set((state) => {
      const exists = state.tabs.find((t) => t.id === tab.id);
      const tabs = exists ? state.tabs : [...state.tabs, tab];
      const activeTabId = tab.id;
      persistTabs(state.projectRoot, tabs, activeTabId);
      return { tabs, activeTabId };
    }),

  closeTab: (id) =>
    set((state) => {
      const tabs = state.tabs.filter((t) => t.id !== id);
      const activeTabId =
        state.activeTabId === id ? tabs[tabs.length - 1]?.id ?? null : state.activeTabId;
      persistTabs(state.projectRoot, tabs, activeTabId);
      return { tabs, activeTabId };
    }),

  setActiveTab: (id) =>
    set((state) => {
      persistTabs(state.projectRoot, state.tabs, id);
      return { activeTabId: id };
    }),

  updateContent: (id, content) =>
    set((state) => ({
      tabs: state.tabs.map((t) => (t.id === id ? { ...t, content, dirty: true } : t)),
    })),

  openFile: async (filePath, name, language) => {
    const existing = get().tabs.find((t) => t.id === filePath);
    if (existing) {
      set((state) => {
        persistTabs(state.projectRoot, state.tabs, existing.id);
        return { activeTabId: existing.id };
      });
      return;
    }
    const api = window.electronAPI;
    let content = '';
    if (api) {
      try {
        content = await api.fs.readFile(filePath);
      } catch (err) {
        console.error('Failed to read file', filePath, err);
        content = `// Failed to read ${filePath}\n// ${String(err)}`;
      }
    } else {
      content = `// ${name}\n// (No Electron API — file system unavailable)`;
    }
    set((state) => {
      const tabs = [
        ...state.tabs,
        { id: filePath, name, path: filePath, language, content, dirty: false },
      ];
      persistTabs(state.projectRoot, tabs, filePath);
      return { tabs, activeTabId: filePath };
    });
  },

  saveActive: async () => {
    const { activeTabId, tabs } = get();
    const tab = tabs.find((t) => t.id === activeTabId);
    if (!tab) return false;
    const api = window.electronAPI;
    if (!api || !tab.path) return false;
    try {
      await api.fs.writeFile(tab.path, tab.content);
      set((state) => ({
        tabs: state.tabs.map((t) => (t.id === tab.id ? { ...t, dirty: false } : t)),
      }));
      return true;
    } catch (err) {
      console.error('Failed to save', tab.path, err);
      return false;
    }
  },

  requestReveal: (tabId, lineStart, lineEnd) =>
    set({ pendingReveal: { tabId, lineStart, lineEnd, nonce: Date.now() } }),

  clearPendingReveal: () => set({ pendingReveal: null }),

  loadProjectTabs: async (rootPath) => {
    set({ projectRoot: rootPath });
    const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
    if (!api?.settings.getProjectTabs) return;
    let saved: {
      tabs: Array<{ path: string; name: string; language: string }>;
      activeTabPath: string | null;
    };
    try {
      saved = await api.settings.getProjectTabs(rootPath);
    } catch (err) {
      console.warn('Failed to load project tabs', err);
      return;
    }
    if (!saved.tabs.length) {
      set({ tabs: [], activeTabId: null });
      return;
    }
    const restored: OpenTab[] = [];
    for (const t of saved.tabs) {
      try {
        const exists = await api.fs.exists(t.path);
        if (!exists) continue;
        const content = await api.fs.readFile(t.path);
        restored.push({
          id: t.path,
          name: t.name,
          path: t.path,
          language: t.language,
          content,
          dirty: false,
        });
      } catch (err) {
        console.warn('Skipping unreadable tab', t.path, err);
      }
    }
    const activeId =
      saved.activeTabPath && restored.find((t) => t.path === saved.activeTabPath)
        ? saved.activeTabPath
        : restored[restored.length - 1]?.id ?? null;
    set({ tabs: restored, activeTabId: activeId });
    persistTabs(rootPath, restored, activeId);
  },

  closeAllTabs: () => {
    set({ tabs: [], activeTabId: null, projectRoot: null });
  },
}));

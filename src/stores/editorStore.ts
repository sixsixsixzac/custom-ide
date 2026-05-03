import { create } from 'zustand';
import type { OpenTab } from '@/types';

interface EditorState {
  tabs: OpenTab[];
  activeTabId: string | null;
  openTab: (tab: OpenTab) => void;
  openFile: (filePath: string, name: string, language: string) => Promise<void>;
  saveActive: () => Promise<boolean>;
  closeTab: (id: string) => void;
  setActiveTab: (id: string) => void;
  updateContent: (id: string, content: string) => void;
}

const sampleContent = `// Welcome to Custom IDE
// Built with Electron + Next.js 16 + Monaco Editor

function greet(name: string): string {
  return \`Hello, \${name}!\`;
}

console.log(greet('Developer'));
`;

export const useEditorStore = create<EditorState>((set, get) => ({
  tabs: [
    {
      id: 'welcome',
      name: 'welcome.ts',
      path: '/welcome.ts',
      language: 'typescript',
      content: sampleContent,
      dirty: false,
    },
  ],
  activeTabId: 'welcome',
  openTab: (tab) =>
    set((state) => {
      if (state.tabs.find((t) => t.id === tab.id)) {
        return { activeTabId: tab.id };
      }
      return { tabs: [...state.tabs, tab], activeTabId: tab.id };
    }),
  closeTab: (id) =>
    set((state) => {
      const tabs = state.tabs.filter((t) => t.id !== id);
      const activeTabId =
        state.activeTabId === id ? tabs[tabs.length - 1]?.id ?? null : state.activeTabId;
      return { tabs, activeTabId };
    }),
  setActiveTab: (id) => set({ activeTabId: id }),
  updateContent: (id, content) =>
    set((state) => ({
      tabs: state.tabs.map((t) => (t.id === id ? { ...t, content, dirty: true } : t)),
    })),

  openFile: async (filePath, name, language) => {
    const existing = get().tabs.find((t) => t.id === filePath);
    if (existing) {
      set({ activeTabId: existing.id });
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
    set((state) => ({
      tabs: [
        ...state.tabs,
        { id: filePath, name, path: filePath, language, content, dirty: false },
      ],
      activeTabId: filePath,
    }));
  },

  saveActive: async () => {
    const { activeTabId, tabs } = get();
    const tab = tabs.find((t) => t.id === activeTabId);
    if (!tab) return false;
    const api = window.electronAPI;
    if (!api || !tab.path || tab.path.startsWith('/welcome')) return false;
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
}));

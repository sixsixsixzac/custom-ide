import { create } from 'zustand';
import type { FileNode } from '@/types';
import { useEditorStore } from './editorStore';

interface FileState {
  rootPath: string | null;
  rootName: string;
  tree: FileNode[];
  expanded: Record<string, boolean>;
  loading: Record<string, boolean>;
  fileIndex: string[];
  openFolder: () => Promise<void>;
  loadRecent: () => Promise<void>;
  closeFolder: () => Promise<void>;
  toggleExpand: (path: string) => Promise<void>;
  refresh: () => Promise<void>;
  refreshFileIndex: () => Promise<void>;
}

function entriesToNodes(entries: { name: string; path: string; type: 'file' | 'folder' }[]): FileNode[] {
  return entries.map((e) => ({
    id: e.path,
    name: e.name,
    path: e.path,
    type: e.type,
    children: e.type === 'folder' ? undefined : undefined,
  }));
}

function updateNodeChildren(
  nodes: FileNode[],
  targetPath: string,
  children: FileNode[],
): FileNode[] {
  return nodes.map((n) => {
    if (n.path === targetPath) return { ...n, children };
    if (n.children) return { ...n, children: updateNodeChildren(n.children, targetPath, children) };
    return n;
  });
}

export const useFileStore = create<FileState>((set, get) => ({
  rootPath: null,
  rootName: '',
  tree: [],
  expanded: {},
  loading: {},
  fileIndex: [],

  openFolder: async () => {
    const api = window.electronAPI;
    if (!api) {
      console.warn('electronAPI unavailable — file system requires Electron.');
      return;
    }
    const result = await api.fs.openFolder();
    if (!result) return;
    const rootName = result.folderPath.split(/[\\/]/).filter(Boolean).pop() ?? result.folderPath;
    const rootNode: FileNode = {
      id: result.folderPath,
      name: rootName,
      path: result.folderPath,
      type: 'folder',
      children: entriesToNodes(result.entries),
    };
    set({
      rootPath: result.folderPath,
      rootName,
      tree: [rootNode],
      expanded: { [result.folderPath]: true },
      loading: {},
      fileIndex: [],
    });
    api.fs.watch(result.folderPath).catch(() => undefined);
    api.settings.setRecentFolder(result.folderPath).catch(() => undefined);
    void useEditorStore.getState().loadProjectTabs(result.folderPath);
    void get().refreshFileIndex();
  },

  loadRecent: async () => {
    const api = window.electronAPI;
    if (!api) return;
    if (get().rootPath) return;
    try {
      const recent = await api.settings.getRecentFolder();
      if (!recent) return;
      const entries = await api.fs.readDir(recent);
      const rootName = recent.split(/[\\/]/).filter(Boolean).pop() ?? recent;
      const rootNode: FileNode = {
        id: recent,
        name: rootName,
        path: recent,
        type: 'folder',
        children: entriesToNodes(entries),
      };
      set({
        rootPath: recent,
        rootName,
        tree: [rootNode],
        expanded: { [recent]: true },
        loading: {},
        fileIndex: [],
      });
      api.fs.watch(recent).catch(() => undefined);
      void useEditorStore.getState().loadProjectTabs(recent);
      void get().refreshFileIndex();
    } catch (err) {
      console.warn('Could not restore recent folder', err);
      api.settings.setRecentFolder(null).catch(() => undefined);
    }
  },

  closeFolder: async () => {
    const api = window.electronAPI;
    const { rootPath } = get();
    if (api && rootPath) {
      await api.fs.unwatch(rootPath).catch(() => undefined);
      await api.settings.setRecentFolder(null).catch(() => undefined);
    }
    useEditorStore.getState().closeAllTabs();
    set({ rootPath: null, rootName: '', tree: [], expanded: {}, loading: {}, fileIndex: [] });
  },

  toggleExpand: async (path) => {
    const { expanded, tree, loading } = get();
    const isExpanded = expanded[path] ?? false;

    if (isExpanded) {
      set({ expanded: { ...expanded, [path]: false } });
      return;
    }

    set({ expanded: { ...expanded, [path]: true } });

    const findNode = (nodes: FileNode[]): FileNode | null => {
      for (const n of nodes) {
        if (n.path === path) return n;
        if (n.children) {
          const found = findNode(n.children);
          if (found) return found;
        }
      }
      return null;
    };
    const node = findNode(tree);
    if (!node || node.type !== 'folder' || node.children !== undefined) return;
    if (loading[path]) return;

    const api = window.electronAPI;
    if (!api) return;

    set({ loading: { ...loading, [path]: true } });
    try {
      const entries = await api.fs.readDir(path);
      set((state) => ({
        tree: updateNodeChildren(state.tree, path, entriesToNodes(entries)),
        loading: { ...state.loading, [path]: false },
      }));
    } catch (err) {
      console.error('Failed to read directory', path, err);
      set((state) => ({ loading: { ...state.loading, [path]: false } }));
    }
  },

  refresh: async () => {
    const { rootPath } = get();
    if (!rootPath) return;
    const api = window.electronAPI;
    if (!api) return;
    const entries = await api.fs.readDir(rootPath);
    set((state) => ({
      tree: updateNodeChildren(state.tree, rootPath, entriesToNodes(entries)),
    }));
    void get().refreshFileIndex();
  },

  refreshFileIndex: async () => {
    const api = window.electronAPI;
    const { rootPath } = get();
    if (!api || !rootPath || !api.fs.listFiles) return;
    try {
      const files = await api.fs.listFiles(rootPath);
      set({ fileIndex: files });
    } catch (err) {
      console.warn('Failed to build file index', err);
    }
  },
}));

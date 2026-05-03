import { create } from 'zustand';
import { GitStatusResult, GitBranch, GitCommit } from '@/types/electron';

interface GitState {
  isRepo: boolean;
  isLoading: boolean;
  error: string | null;
  status: GitStatusResult | null;
  branches: GitBranch[];
  commits: GitCommit[];
  currentPath: string | null;
}

interface GitActions {
  setIsRepo: (isRepo: boolean) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setStatus: (status: GitStatusResult | null) => void;
  setBranches: (branches: GitBranch[]) => void;
  setCommits: (commits: GitCommit[]) => void;
  setCurrentPath: (path: string | null) => void;
  refreshStatus: () => Promise<void>;
  refreshBranches: () => Promise<void>;
  refreshCommits: () => Promise<void>;
  stageFiles: (files: string[]) => Promise<void>;
  unstageFiles: (files: string[]) => Promise<void>;
  commit: (message: string) => Promise<void>;
  push: (remote?: string, branch?: string) => Promise<void>;
  pull: (remote?: string, branch?: string) => Promise<void>;
  checkout: (branch: string) => Promise<void>;
  createBranch: (branch: string, checkout?: boolean) => Promise<void>;
  discardChanges: (files: string[]) => Promise<void>;
  initialize: (path: string) => Promise<void>;
}

type GitStore = GitState & GitActions;

export const useGitStore = create<GitStore>((set, get) => ({
  isRepo: false,
  isLoading: false,
  error: null,
  status: null,
  branches: [],
  commits: [],
  currentPath: null,

  setIsRepo: (isRepo) => set({ isRepo }),
  setLoading: (loading) => set({ isLoading: loading }),
  setError: (error) => set({ error }),
  setStatus: (status) => set({ status }),
  setBranches: (branches) => set({ branches }),
  setCommits: (commits) => set({ commits }),
  setCurrentPath: (path) => set({ currentPath: path }),

  refreshStatus: async () => {
    const { currentPath, setLoading, setError, setStatus } = get();
    if (!currentPath || !window.electronAPI?.git) return;

    setLoading(true);
    setError(null);
    try {
      const status = await window.electronAPI.git.status(currentPath);
      setStatus(status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to get git status');
    } finally {
      setLoading(false);
    }
  },

  refreshBranches: async () => {
    const { currentPath, setLoading, setError, setBranches } = get();
    if (!currentPath || !window.electronAPI?.git) return;

    setLoading(true);
    setError(null);
    try {
      const branches = await window.electronAPI.git.branches(currentPath);
      setBranches(branches);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to get git branches');
    } finally {
      setLoading(false);
    }
  },

  refreshCommits: async () => {
    const { currentPath, setLoading, setError, setCommits } = get();
    if (!currentPath || !window.electronAPI?.git) return;

    setLoading(true);
    setError(null);
    try {
      const commits = await window.electronAPI.git.commits(currentPath, 10);
      setCommits(commits);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to get git commits');
    } finally {
      setLoading(false);
    }
  },

  stageFiles: async (files) => {
    const { currentPath, setLoading, setError, refreshStatus } = get();
    if (!currentPath || !window.electronAPI?.git) return;

    setLoading(true);
    setError(null);
    try {
      await window.electronAPI.git.stage(currentPath, files);
      await refreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stage files');
    } finally {
      setLoading(false);
    }
  },

  unstageFiles: async (files) => {
    const { currentPath, setLoading, setError, refreshStatus } = get();
    if (!currentPath || !window.electronAPI?.git) return;

    setLoading(true);
    setError(null);
    try {
      await window.electronAPI.git.unstage(currentPath, files);
      await refreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unstage files');
    } finally {
      setLoading(false);
    }
  },

  commit: async (message) => {
    const { currentPath, setLoading, setError, refreshStatus, refreshCommits } = get();
    if (!currentPath || !window.electronAPI?.git) return;

    setLoading(true);
    setError(null);
    try {
      await window.electronAPI.git.commit(currentPath, message);
      await refreshStatus();
      await refreshCommits();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to commit');
    } finally {
      setLoading(false);
    }
  },

  push: async (remote, branch) => {
    const { currentPath, setLoading, setError, refreshStatus } = get();
    if (!currentPath || !window.electronAPI?.git) return;

    setLoading(true);
    setError(null);
    try {
      await window.electronAPI.git.push(currentPath, remote, branch);
      await refreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to push');
    } finally {
      setLoading(false);
    }
  },

  pull: async (remote, branch) => {
    const { currentPath, setLoading, setError, refreshStatus } = get();
    if (!currentPath || !window.electronAPI?.git) return;

    setLoading(true);
    setError(null);
    try {
      await window.electronAPI.git.pull(currentPath, remote, branch);
      await refreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to pull');
    } finally {
      setLoading(false);
    }
  },

  checkout: async (branch) => {
    const { currentPath, setLoading, setError, refreshStatus, refreshBranches } = get();
    if (!currentPath || !window.electronAPI?.git) return;

    setLoading(true);
    setError(null);
    try {
      await window.electronAPI.git.checkout(currentPath, branch);
      await refreshStatus();
      await refreshBranches();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to checkout branch');
    } finally {
      setLoading(false);
    }
  },

  createBranch: async (branch, checkout) => {
    const { currentPath, setLoading, setError, refreshStatus, refreshBranches } = get();
    if (!currentPath || !window.electronAPI?.git) return;

    setLoading(true);
    setError(null);
    try {
      await window.electronAPI.git.createBranch(currentPath, branch, checkout);
      await refreshStatus();
      await refreshBranches();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create branch');
    } finally {
      setLoading(false);
    }
  },

  discardChanges: async (files) => {
    const { currentPath, setLoading, setError, refreshStatus } = get();
    if (!currentPath || !window.electronAPI?.git) return;

    setLoading(true);
    setError(null);
    try {
      await window.electronAPI.git.discard(currentPath, files);
      await refreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to discard changes');
    } finally {
      setLoading(false);
    }
  },

  initialize: async (path) => {
    const { setIsRepo, setLoading, setError, refreshStatus, refreshBranches, refreshCommits, setCurrentPath } = get();
    
    if (!window.electronAPI?.git) return;
    
    setLoading(true);
    setError(null);
    setCurrentPath(path);
    
    try {
      const isRepo = await window.electronAPI.git.isRepo(path);
      setIsRepo(isRepo);
      
      if (isRepo) {
        await Promise.all([
          refreshStatus(),
          refreshBranches(),
          refreshCommits(),
        ]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize git');
      setIsRepo(false);
    } finally {
      setLoading(false);
    }
  },
}));

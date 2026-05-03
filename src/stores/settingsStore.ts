import { create } from 'zustand';
import type { AISettings, UISettings } from '@/types';

interface SettingsState {
  ai: AISettings;
  ui: UISettings;
  isSettingsOpen: boolean;
  setAI: (ai: Partial<AISettings>) => void;
  setUI: (ui: Partial<UISettings>) => void;
  openSettings: () => void;
  closeSettings: () => void;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  ai: {
    provider: 'openai',
    apiKey: '',
    baseUrl: '',
    model: 'gpt-4o-mini',
    temperature: 0.7,
  },
  ui: {
    sidebarWidth: 35,
    fileTreeIconSize: 16,
    fileTreeFontSize: 'text-sm',
    fileTreeItemPadding: 'py-1',
    fileTreeGap: 'gap-2',
    theme: 'dark',
    showFileTree: true,
    showChatPanel: true,
    showTerminal: true,
  },
  isSettingsOpen: false,
  setAI: (ai) => set((state) => ({ ai: { ...state.ai, ...ai } })),
  setUI: (ui) => set((state) => ({ ui: { ...state.ui, ...ui } })),
  openSettings: () => set({ isSettingsOpen: true }),
  closeSettings: () => set({ isSettingsOpen: false }),
}));

import { create } from 'zustand';
import { providerModels } from '@/lib/providerModels';
import type { AISettings, UISettings } from '@/types';

interface SettingsState {
  ai: AISettings;
  ui: UISettings;
  isSettingsOpen: boolean;
  isHydrated: boolean;
  setAI: (ai: Partial<AISettings>) => void;
  setUI: (ui: Partial<UISettings>) => void;
  openSettings: () => void;
  closeSettings: () => void;
  hydrate: () => Promise<void>;
}

function sanitizeAI(raw: Partial<AISettings>, current: AISettings): AISettings {
  const merged = { ...current, ...raw };
  merged.provider = 'anthropic';
  const validModels = providerModels.anthropic;
  if (!validModels.includes(merged.model)) {
    merged.model = validModels[0];
  }
  return merged;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ai: {
    provider: 'anthropic',
    apiKey: '',
    baseUrl: '',
    model: 'claude-opus-4-7',
    effort: 'medium',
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
  isHydrated: false,
  setAI: (ai) => set((state) => ({ ai: sanitizeAI(ai, state.ai) })),
  setUI: (ui) => set((state) => ({ ui: { ...state.ui, ...ui } })),
  openSettings: () => set({ isSettingsOpen: true }),
  closeSettings: () => set({ isSettingsOpen: false }),
  hydrate: async () => {
    if (get().isHydrated) return;
    if (typeof window === 'undefined' || !window.electronAPI) {
      set({ isHydrated: true });
      return;
    }
    try {
      const [persistedUI, persistedAI] = await Promise.all([
        window.electronAPI.settings.getUI?.() ?? Promise.resolve({}),
        window.electronAPI.settings.getAI?.() ?? Promise.resolve({}),
      ]);
      set((state) => ({
        ui: { ...state.ui, ...(persistedUI as Partial<UISettings>) },
        ai: sanitizeAI(persistedAI as Partial<AISettings>, state.ai),
        isHydrated: true,
      }));
    } catch (error) {
      console.error('Failed to hydrate settings:', error);
      set({ isHydrated: true });
    }
  },
}));

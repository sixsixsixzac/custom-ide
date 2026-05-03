'use client';

import { useState, useEffect } from 'react';
import { X, Eye, EyeOff, Key, Layout, Palette } from 'lucide-react';
import { useSettingsStore } from '@/stores/settingsStore';
import type { AIProvider, Theme } from '@/types';

const providerModels: Record<AIProvider, string[]> = {
  openai: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'gpt-3.5-turbo'],
  anthropic: ['claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest', 'claude-3-opus-latest'],
  google: ['gemini-1.5-pro', 'gemini-1.5-flash'],
  local: ['llama3', 'qwen2.5-coder', 'codellama'],
};

const providerBaseUrlPlaceholder: Record<AIProvider, string> = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com',
  google: 'https://generativelanguage.googleapis.com',
  local: 'http://localhost:11434',
};

export function SettingsModal() {
  const isOpen = useSettingsStore((s) => s.isSettingsOpen);
  const close = useSettingsStore((s) => s.closeSettings);
  const ai = useSettingsStore((s) => s.ai);
  const setAI = useSettingsStore((s) => s.setAI);
  const ui = useSettingsStore((s) => s.ui);
  const setUI = useSettingsStore((s) => s.setUI);

  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    const loadPersisted = async () => {
      if (!window.electronAPI) return;
      try {
        if (window.electronAPI.settings.getUI) {
          const persistedUI = await window.electronAPI.settings.getUI();
          if (Object.keys(persistedUI).length > 0) {
            setUI(persistedUI);
          }
        }
        if (window.electronAPI.settings.getAI) {
          const persistedAI = await window.electronAPI.settings.getAI();
          if (Object.keys(persistedAI).length > 0) {
            setAI(persistedAI as Partial<typeof ai>);
          }
        }
      } catch (error) {
        console.error('Failed to load settings:', error);
      }
    };
    void loadPersisted();
  }, [setUI, setAI]);

  useEffect(() => {
    const { applyTheme } = require('@/lib/themes');
    applyTheme(ui.theme);
  }, [ui.theme]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-[560px] max-w-[90vw] rounded-lg border border-ide-border bg-ide-panel shadow-2xl">
        <div className="flex items-center justify-between border-b border-ide-border px-4 py-3">
          <h2 className="text-sm font-semibold text-white">Settings</h2>
          <button
            type="button"
            onClick={close}
            className="rounded p-1 hover:bg-ide-hover"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-5 p-5">
          <section>
            <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ide-muted">
              <Key size={12} /> AI Provider
            </h3>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-ide-text">Provider</label>
                <select
                  value={ai.provider}
                  onChange={(e) => {
                    const provider = e.target.value as AIProvider;
                    setAI({ provider, model: providerModels[provider][0] });
                  }}
                  className="w-full rounded border border-ide-border bg-ide-bg px-2 py-1.5 text-xs text-ide-text outline-none focus:border-ide-accent"
                >
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Anthropic (Claude)</option>
                  <option value="google">Google (Gemini)</option>
                  <option value="local">Local (Ollama)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs text-ide-text">Model</label>
                <select
                  value={ai.model}
                  onChange={(e) => setAI({ model: e.target.value })}
                  className="w-full rounded border border-ide-border bg-ide-bg px-2 py-1.5 text-xs text-ide-text outline-none focus:border-ide-accent"
                >
                  {providerModels[ai.provider].map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs text-ide-text">Base URL</label>
                <input
                  type="text"
                  value={ai.baseUrl}
                  onChange={(e) => setAI({ baseUrl: e.target.value })}
                  placeholder={providerBaseUrlPlaceholder[ai.provider]}
                  className="w-full rounded border border-ide-border bg-ide-bg px-2 py-1.5 text-xs text-ide-text outline-none placeholder:text-ide-muted focus:border-ide-accent"
                />
                <p className="mt-1 text-[11px] text-ide-muted">
                  Leave empty to use the provider default. Override for proxies or
                  self-hosted gateways.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs text-ide-text">API Key</label>
                <div className="flex items-center gap-2 rounded border border-ide-border bg-ide-bg px-2 focus-within:border-ide-accent">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={ai.apiKey}
                    onChange={(e) => setAI({ apiKey: e.target.value })}
                    placeholder="sk-..."
                    className="flex-1 bg-transparent py-1.5 text-xs text-ide-text outline-none placeholder:text-ide-muted"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="text-ide-muted hover:text-white"
                    aria-label="Toggle visibility"
                  >
                    {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-ide-muted">
                  Stored locally. Encrypted storage via electron-store will be enabled in
                  the next phase.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs text-ide-text">
                  Temperature: {ai.temperature.toFixed(1)}
                </label>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.1}
                  value={ai.temperature}
                  onChange={(e) => setAI({ temperature: Number(e.target.value) })}
                  className="w-full accent-ide-accent"
                />
              </div>
            </div>
          </section>

          <section>
            <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ide-muted">
              <Palette size={12} /> Theme
            </h3>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-ide-text">Color Theme</label>
                <select
                  value={ui.theme}
                  onChange={(e) => setUI({ theme: e.target.value as Theme })}
                  className="w-full rounded border border-ide-border bg-ide-bg px-2 py-1.5 text-xs text-ide-text outline-none focus:border-ide-accent"
                >
                  <option value="dark">Dark+ (default)</option>
                  <option value="light">Light+</option>
                  <option value="high-contrast">High Contrast</option>
                  <option value="monokai">Monokai</option>
                  <option value="dracula">Dracula</option>
                </select>
              </div>
            </div>
          </section>

          <section>
            <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ide-muted">
              <Layout size={12} /> Interface
            </h3>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-ide-text">
                  Sidebar Width: {ui.sidebarWidth}%
                </label>
                <input
                  type="range"
                  min={15}
                  max={50}
                  step={1}
                  value={ui.sidebarWidth}
                  onChange={(e) => setUI({ sidebarWidth: Number(e.target.value) })}
                  className="w-full accent-ide-accent"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-ide-text">
                  File Tree Icon Size: {ui.fileTreeIconSize}px
                </label>
                <input
                  type="range"
                  min={12}
                  max={24}
                  step={1}
                  value={ui.fileTreeIconSize}
                  onChange={(e) => setUI({ fileTreeIconSize: Number(e.target.value) })}
                  className="w-full accent-ide-accent"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-ide-text">Font Size</label>
                <select
                  value={ui.fileTreeFontSize}
                  onChange={(e) => setUI({ fileTreeFontSize: e.target.value })}
                  className="w-full rounded border border-ide-border bg-ide-bg px-2 py-1.5 text-xs text-ide-text outline-none focus:border-ide-accent"
                >
                  <option value="text-xs">Extra Small</option>
                  <option value="text-sm">Small</option>
                  <option value="text-base">Medium</option>
                  <option value="text-lg">Large</option>
                </select>
              </div>
            </div>
          </section>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-ide-border px-4 py-3">
          <button
            type="button"
            onClick={close}
            className="rounded px-3 py-1.5 text-xs text-ide-text hover:bg-ide-hover"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={async () => {
              if (window.electronAPI) {
                try {
                  if (window.electronAPI.settings.setUI) {
                    await window.electronAPI.settings.setUI(ui);
                  }
                  if (window.electronAPI.settings.setAI) {
                    await window.electronAPI.settings.setAI(ai);
                  }
                } catch (error) {
                  console.error('Failed to save settings:', error);
                }
              }
              close();
            }}
            className="rounded bg-ide-accent px-3 py-1.5 text-xs text-white hover:opacity-90"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

'use client';

import { Settings, Minus, Square, X, Code2 } from 'lucide-react';
import { useSettingsStore } from '@/stores/settingsStore';

interface HeaderProps {
  onToggleTerminal?: () => void;
}

export function Header({ onToggleTerminal }: HeaderProps) {
  const openSettings = useSettingsStore((s) => s.openSettings);

  const minimize = () => window.electronAPI?.window.minimize();
  const maximize = () => window.electronAPI?.window.maximize();
  const close = () => window.electronAPI?.window.close();

  return (
    <header className="titlebar-drag flex h-9 items-center justify-between border-b border-ide-border bg-ide-panel select-none">
      <div className="flex items-center gap-2 px-3">
        <Code2 size={16} className="text-ide-accent" />
        <span className="text-xs text-ide-text">Custom IDE</span>
      </div>

      <nav className="titlebar-no-drag flex items-center gap-4 text-xs text-ide-text">
        {['File', 'Edit', 'View', 'Run'].map((m) => (
          <button
            key={m}
            className="rounded px-2 py-1 hover:bg-ide-hover"
            type="button"
          >
            {m}
          </button>
        ))}
        <button
          onClick={onToggleTerminal}
          className="rounded px-2 py-1 hover:bg-ide-hover"
          type="button"
        >
          Terminal
        </button>
        <button
          className="rounded px-2 py-1 hover:bg-ide-hover"
          type="button"
        >
          Help
        </button>
      </nav>

      <div className="titlebar-no-drag flex items-center">
        <button
          onClick={openSettings}
          className="flex h-9 w-9 items-center justify-center hover:bg-ide-hover"
          title="Settings"
          type="button"
        >
          <Settings size={14} />
        </button>
        <button
          onClick={minimize}
          className="flex h-9 w-11 items-center justify-center hover:bg-ide-hover"
          type="button"
          aria-label="Minimize"
        >
          <Minus size={14} />
        </button>
        <button
          onClick={maximize}
          className="flex h-9 w-11 items-center justify-center hover:bg-ide-hover"
          type="button"
          aria-label="Maximize"
        >
          <Square size={12} />
        </button>
        <button
          onClick={close}
          className="flex h-9 w-11 items-center justify-center hover:bg-red-600"
          type="button"
          aria-label="Close"
        >
          <X size={14} />
        </button>
      </div>
    </header>
  );
}

'use client';

import { Files, Search, GitBranch, Bug, Package, MessageSquare, Settings, Terminal } from 'lucide-react';
import { useSettingsStore } from '@/stores/settingsStore';
import { cn } from '@/lib/utils';

interface ActivityBarProps {
  active: string;
  onChange: (id: string) => void;
  onToggleChat: () => void;
  onToggleFiles: () => void;
  onToggleTerminal: () => void;
  showChatPanel: boolean;
  showFileTree: boolean;
  showTerminal: boolean;
}

interface ActivityBarItem {
  id: string;
  icon: React.ComponentType<{ size?: number }>;
  label: string;
  isToggle?: boolean;
}

const items: ActivityBarItem[] = [
  { id: 'toggle-files', icon: Files, label: 'Toggle File Explorer', isToggle: true },
  { id: 'search', icon: Search, label: 'Search' },
  { id: 'git', icon: GitBranch, label: 'Source Control' },
  { id: 'debug', icon: Bug, label: 'Run & Debug' },
  { id: 'extensions', icon: Package, label: 'Extensions' },
  { id: 'toggle-chat', icon: MessageSquare, label: 'Toggle Chat Panel', isToggle: true },
  { id: 'toggle-terminal', icon: Terminal, label: 'Toggle Terminal', isToggle: true },
];

export function ActivityBar({ active, onChange, onToggleChat, onToggleFiles, onToggleTerminal, showChatPanel, showFileTree, showTerminal }: ActivityBarProps) {
  const openSettings = useSettingsStore((s) => s.openSettings);

  return (
    <div className="flex w-12 flex-col items-center justify-between bg-ide-activitybar py-2">
      <div className="flex flex-col items-center gap-1">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          const isToggleActive = 
            (item.id === 'toggle-chat' && showChatPanel) ||
            (item.id === 'toggle-files' && showFileTree) ||
            (item.id === 'toggle-terminal' && showTerminal);
          const handleToggle = () => {
            if (item.id === 'toggle-chat') onToggleChat();
            else if (item.id === 'toggle-files') onToggleFiles();
            else if (item.id === 'toggle-terminal') onToggleTerminal();
            else onChange(item.id);
          };
          return (
            <button
              key={item.id}
              onClick={handleToggle}
              title={item.label}
              type="button"
              className={cn(
                'relative flex h-10 w-10 items-center justify-center text-ide-muted transition-colors hover:text-white',
                (isActive || isToggleActive) && 'text-white',
              )}
            >
              {(isActive || isToggleActive) && (
                <span className="absolute left-0 top-0 h-full w-0.5 bg-white" />
              )}
              <Icon size={22} />
            </button>
          );
        })}
      </div>
      <button
        onClick={openSettings}
        title="Settings"
        type="button"
        className="flex h-10 w-10 items-center justify-center text-ide-muted hover:text-white"
      >
        <Settings size={22} />
      </button>
    </div>
  );
}

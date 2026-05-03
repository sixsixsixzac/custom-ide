'use client';

import { GitBranch, Bell, Check, AlertCircle } from 'lucide-react';
import { useEditorStore } from '@/stores/editorStore';
import { useGitStore } from '@/stores/gitStore';

export function StatusBar() {
  const activeTab = useEditorStore((s) => s.tabs.find((t) => t.id === s.activeTabId));
  const lines = activeTab?.content.split('\n').length ?? 0;
  const { status, isRepo } = useGitStore();

  const currentBranch = status?.current || (isRepo ? 'main' : null);

  return (
    <footer className="flex h-6 items-center justify-between bg-ide-statusbar px-2 text-[11px] text-white">
      <div className="flex items-center gap-3">
        {currentBranch && (
          <span className="flex items-center gap-1">
            <GitBranch size={12} /> {currentBranch}
          </span>
        )}
        <span className="flex items-center gap-1">
          <Check size={12} /> 0
        </span>
        <span className="flex items-center gap-1">
          <AlertCircle size={12} /> 0
        </span>
      </div>
      <div className="flex items-center gap-3">
        <span>Ln {lines}, Col 1</span>
        <span>Spaces: 2</span>
        <span>UTF-8</span>
        <span>{activeTab?.language ?? 'plaintext'}</span>
        <Bell size={12} />
      </div>
    </footer>
  );
}

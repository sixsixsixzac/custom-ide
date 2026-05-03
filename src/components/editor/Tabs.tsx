'use client';

import { X, Circle } from 'lucide-react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEditorStore } from '@/stores/editorStore';
import { cn } from '@/lib/utils';
import { getFileIconData } from '@/lib/fileIcons';

export function Tabs() {
  const tabs = useEditorStore((s) => s.tabs);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const setActiveTab = useEditorStore((s) => s.setActiveTab);
  const closeTab = useEditorStore((s) => s.closeTab);

  return (
    <div className="flex h-9 items-center overflow-x-auto border-b border-ide-border bg-ide-panel">
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        const iconData = getFileIconData(tab.name);
        return (
          <div
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              'group flex h-9 cursor-pointer items-center gap-2 border-r border-ide-border px-3 text-xs',
              isActive
                ? 'bg-ide-tabActive text-white'
                : 'bg-ide-tabInactive text-ide-muted hover:text-white',
            )}
          >
            {iconData && <FontAwesomeIcon icon={iconData.icon} className={iconData.color} style={{ fontSize: 12 }} />}
            <span className="flex-1 text-center leading-9">{tab.name}</span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                closeTab(tab.id);
              }}
              className="flex h-9 w-6 flex-shrink-0 items-center justify-center rounded hover:bg-ide-hover"
              type="button"
              aria-label="Close tab"
            >
              {tab.dirty ? (
                <Circle size={8} className="fill-current" />
              ) : (
                <X size={12} className={isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'} />
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}

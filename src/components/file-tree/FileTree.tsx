'use client';

import { useEffect } from 'react';
import {
  ChevronRight,
  ChevronDown,
  File as FileIcon,
  Folder,
  FolderOpen,
  FolderOpen as FolderOpenIcon,
  RefreshCw,
} from 'lucide-react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useFileStore } from '@/stores/fileStore';
import { useEditorStore } from '@/stores/editorStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { getLanguageFromFilename } from '@/lib/utils';
import { getFileIconData } from '@/lib/fileIcons';
import type { FileNode } from '@/types';

function TreeNode({ node, depth }: { node: FileNode; depth: number }) {
  const expanded = useFileStore((s) => s.expanded[node.path] ?? false);
  const loading = useFileStore((s) => s.loading[node.path] ?? false);
  const toggle = useFileStore((s) => s.toggleExpand);
  const openFile = useEditorStore((s) => s.openFile);
  const uiSettings = useSettingsStore((s) => s.ui);
  const iconData = getFileIconData(node.name);

  const handleClick = () => {
    if (node.type === 'folder') {
      void toggle(node.path);
    } else {
      void openFile(node.path, node.name, getLanguageFromFilename(node.name));
    }
  };

  return (
    <div>
      <button
        onClick={handleClick}
        type="button"
        className={`flex w-full items-center ${uiSettings.fileTreeGap} ${uiSettings.fileTreeItemPadding} text-left hover:bg-ide-hover`}
        style={{ paddingLeft: depth * 16 + 6 }}
      >
        {node.type === 'folder' ? (
          <>
            {expanded ? <ChevronDown size={uiSettings.fileTreeIconSize} /> : <ChevronRight size={uiSettings.fileTreeIconSize} />}
            {expanded ? (
              <FolderOpen size={uiSettings.fileTreeIconSize} className="text-yellow-500" />
            ) : (
              <Folder size={uiSettings.fileTreeIconSize} className="text-yellow-500" />
            )}
          </>
        ) : (
          <>
            <span className="w-4" />
            {iconData ? (
              <FontAwesomeIcon icon={iconData.icon} className={iconData.color} style={{ fontSize: uiSettings.fileTreeIconSize }} />
            ) : (
              <FileIcon size={uiSettings.fileTreeIconSize} className="text-blue-400" />
            )}
          </>
        )}
        <span className={`truncate ${uiSettings.fileTreeFontSize}`}>{node.name}</span>
        {loading && <span className="ml-auto pr-2 text-xs text-ide-muted">…</span>}
      </button>
      {node.type === 'folder' && expanded && node.children && (
        <div>
          {node.children.map((child) => (
            <TreeNode key={child.path} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

export function FileTree() {
  const tree = useFileStore((s) => s.tree);
  const rootPath = useFileStore((s) => s.rootPath);
  const rootName = useFileStore((s) => s.rootName);
  const openFolder = useFileStore((s) => s.openFolder);
  const loadRecent = useFileStore((s) => s.loadRecent);
  const refresh = useFileStore((s) => s.refresh);
  const uiSettings = useSettingsStore((s) => s.ui);

  useEffect(() => {
    void loadRecent();
  }, [loadRecent]);

  useEffect(() => {
    const api = window.electronAPI;
    if (!api || !rootPath) return;
    const off = api.fs.onChange(() => {
      void refresh();
    });
    return off;
  }, [rootPath, refresh]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-10 items-center justify-between border-b border-ide-border px-4 text-xs font-semibold uppercase tracking-wide text-ide-muted">
        <span className="truncate">{rootName || 'Explorer'}</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void openFolder()}
            className="rounded p-1 hover:bg-ide-hover"
            title="Open folder"
          >
            <FolderOpenIcon size={uiSettings.fileTreeIconSize} />
          </button>
          {rootPath && (
            <button
              type="button"
              onClick={() => void refresh()}
              className="rounded p-1 hover:bg-ide-hover"
              title="Refresh"
            >
              <RefreshCw size={uiSettings.fileTreeIconSize} />
            </button>
          )}
        </div>
      </div>
      <div className="flex-1 overflow-auto py-1">
        {tree.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-6 text-center text-sm text-ide-muted">
            <p>No folder opened</p>
            <button
              type="button"
              onClick={() => void openFolder()}
              className="rounded bg-ide-accent px-4 py-2 text-sm text-white hover:opacity-90"
            >
              Open Folder
            </button>
          </div>
        ) : (
          tree.map((node) => <TreeNode key={node.path} node={node} depth={0} />)
        )}
      </div>
    </div>
  );
}

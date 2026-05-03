'use client';

import { useEffect } from 'react';
import { GitStatus } from './GitStatus';
import { GitBranches } from './GitBranches';
import { GitActions } from './GitActions';
import { useGitStore } from '@/stores/gitStore';
import { useFileStore } from '@/stores/fileStore';

export function GitPanel() {
  const { isRepo, isLoading, error, initialize } = useGitStore();
  const rootPath = useFileStore((s) => s.rootPath);

  useEffect(() => {
    if (rootPath) {
      void initialize(rootPath);
    }
  }, [rootPath, initialize]);

  if (!rootPath) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-center text-xs text-ide-muted">
        No folder opened
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-center text-xs text-ide-muted">
        Loading git status...
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-center text-xs text-red-400">
        {error}
      </div>
    );
  }

  if (!isRepo) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-center text-xs text-ide-muted">
        Not a git repository
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-ide-border p-3">
        <h3 className="text-sm font-medium text-ide-text">Source Control</h3>
      </div>
      
      <div className="flex-1 overflow-auto">
        <GitActions />
        <GitStatus />
        <GitBranches />
      </div>
    </div>
  );
}

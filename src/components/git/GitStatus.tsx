'use client';

import { useState } from 'react';
import { Plus, Minus, RotateCcw, FileText } from 'lucide-react';
import { useGitStore } from '@/stores/gitStore';
import { GitFile } from '@/types/electron';

export function GitStatus() {
  const { status, stageFiles, unstageFiles, discardChanges, isLoading } = useGitStore();
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set());

  if (!status || status.files.length === 0) {
    return (
      <div className="p-3">
        <div className="text-xs text-ide-muted">No changes</div>
      </div>
    );
  }

  const handleFileSelect = (filePath: string) => {
    const newSelected = new Set(selectedFiles);
    if (newSelected.has(filePath)) {
      newSelected.delete(filePath);
    } else {
      newSelected.add(filePath);
    }
    setSelectedFiles(newSelected);
  };

  const handleSelectAll = () => {
    if (selectedFiles.size === status.files.length) {
      setSelectedFiles(new Set());
    } else {
      setSelectedFiles(new Set(status.files.map(f => f.path)));
    }
  };

  const handleStage = () => {
    if (selectedFiles.size > 0) {
      void stageFiles(Array.from(selectedFiles));
      setSelectedFiles(new Set());
    }
  };

  const handleUnstage = () => {
    if (selectedFiles.size > 0) {
      void unstageFiles(Array.from(selectedFiles));
      setSelectedFiles(new Set());
    }
  };

  const handleDiscard = () => {
    if (selectedFiles.size > 0) {
      void discardChanges(Array.from(selectedFiles));
      setSelectedFiles(new Set());
    }
  };

  const getFileIcon = (file: GitFile) => {
    if (file.index === '?' || file.working_tree === '?') {
      return <Plus size={14} className="text-green-400" />;
    }
    if (file.index === 'M' || file.working_tree === 'M') {
      return <FileText size={14} className="text-yellow-400" />;
    }
    if (file.index === 'D' || file.working_tree === 'D') {
      return <Minus size={14} className="text-red-400" />;
    }
    return <FileText size={14} className="text-ide-muted" />;
  };

  const getFileStatus = (file: GitFile) => {
    if (file.index === '?' || file.working_tree === '?') {
      return 'Untracked';
    }
    if (file.index === 'M' && file.working_tree === ' ') {
      return 'Staged';
    }
    if (file.index === ' ' && file.working_tree === 'M') {
      return 'Modified';
    }
    if (file.index === 'M' && file.working_tree === 'M') {
      return 'Modified (staged + working)';
    }
    if (file.index === 'D' || file.working_tree === 'D') {
      return 'Deleted';
    }
    return 'Unknown';
  };

  const stagedFiles = status.files.filter(f => f.index !== ' ' && f.index !== '?');
  const unstagedFiles = status.files.filter(f => f.working_tree !== ' ' && f.working_tree !== '?');

  return (
    <div className="p-3">
      {stagedFiles.length > 0 && (
        <div className="mb-4">
          <div className="mb-2 text-xs font-medium text-ide-text">Staged Changes ({stagedFiles.length})</div>
          <div className="space-y-1">
            {stagedFiles.map((file) => (
              <div
                key={file.path}
                className={`flex items-center gap-2 rounded px-2 py-1 text-xs cursor-pointer hover:bg-ide-sidebar ${
                  selectedFiles.has(file.path) ? 'bg-ide-sidebar' : ''
                }`}
                onClick={() => handleFileSelect(file.path)}
              >
                <input
                  type="checkbox"
                  checked={selectedFiles.has(file.path)}
                  onChange={() => handleFileSelect(file.path)}
                  className="rounded border-ide-border bg-ide-bg text-ide-accent focus:outline-none"
                />
                {getFileIcon(file)}
                <span className="flex-1 truncate text-ide-text">{file.path}</span>
                <span className="text-ide-muted">{getFileStatus(file)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {unstagedFiles.length > 0 && (
        <div className="mb-4">
          <div className="mb-2 text-xs font-medium text-ide-text">Changes ({unstagedFiles.length})</div>
          <div className="space-y-1">
            {unstagedFiles.map((file) => (
              <div
                key={file.path}
                className={`flex items-center gap-2 rounded px-2 py-1 text-xs cursor-pointer hover:bg-ide-sidebar ${
                  selectedFiles.has(file.path) ? 'bg-ide-sidebar' : ''
                }`}
                onClick={() => handleFileSelect(file.path)}
              >
                <input
                  type="checkbox"
                  checked={selectedFiles.has(file.path)}
                  onChange={() => handleFileSelect(file.path)}
                  className="rounded border-ide-border bg-ide-bg text-ide-accent focus:outline-none"
                />
                {getFileIcon(file)}
                <span className="flex-1 truncate text-ide-text">{file.path}</span>
                <span className="text-ide-muted">{getFileStatus(file)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {selectedFiles.size > 0 && (
        <div className="flex gap-2 border-t border-ide-border pt-2">
          <button
            onClick={handleStage}
            disabled={isLoading}
            className="flex items-center gap-1 rounded bg-ide-accent px-2 py-1 text-xs text-white hover:bg-ide-accent/80 disabled:opacity-50"
          >
            <Plus size={12} />
            Stage
          </button>
          <button
            onClick={handleUnstage}
            disabled={isLoading}
            className="flex items-center gap-1 rounded bg-ide-sidebar px-2 py-1 text-xs text-ide-text hover:bg-ide-sidebar/80 disabled:opacity-50"
          >
            <Minus size={12} />
            Unstage
          </button>
          <button
            onClick={handleDiscard}
            disabled={isLoading}
            className="flex items-center gap-1 rounded bg-red-600 px-2 py-1 text-xs text-white hover:bg-red-700 disabled:opacity-50"
          >
            <RotateCcw size={12} />
            Discard
          </button>
          <button
            onClick={handleSelectAll}
            className="flex items-center gap-1 rounded bg-ide-sidebar px-2 py-1 text-xs text-ide-text hover:bg-ide-sidebar/80"
          >
            {selectedFiles.size === status.files.length ? 'Deselect All' : 'Select All'}
          </button>
        </div>
      )}
    </div>
  );
}

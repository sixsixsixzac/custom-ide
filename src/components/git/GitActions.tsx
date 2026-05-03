'use client';

import { useState } from 'react';
import { GitCommit, ArrowUp, ArrowDown, Plus } from 'lucide-react';
import { useGitStore } from '@/stores/gitStore';

export function GitActions() {
  const { status, commit, push, pull, isLoading } = useGitStore();
  const [commitMessage, setCommitMessage] = useState('');
  const [isCommitting, setIsCommitting] = useState(false);

  const handleCommit = async () => {
    if (!commitMessage.trim()) return;
    
    setIsCommitting(true);
    try {
      await commit(commitMessage.trim());
      setCommitMessage('');
    } finally {
      setIsCommitting(false);
    }
  };

  const handlePush = async () => {
    await push();
  };

  const handlePull = async () => {
    await pull();
  };

  const hasChanges = status && status.files.length > 0;
  const hasStagedChanges = status && status.files.some(f => f.index !== ' ' && f.index !== '?');

  return (
    <div className="border-b border-ide-border p-3">
      <div className="mb-3">
        <div className="mb-2 text-xs font-medium text-ide-text">Commit</div>
        <div className="space-y-2">
          <textarea
            value={commitMessage}
            onChange={(e) => setCommitMessage(e.target.value)}
            placeholder="Commit message"
            className="w-full resize-none rounded border border-ide-border bg-ide-bg px-2 py-1 text-xs text-ide-text placeholder-ide-muted focus:outline-none focus:ring-1 focus:ring-ide-accent"
            rows={2}
            disabled={isLoading || isCommitting}
          />
          <button
            onClick={handleCommit}
            disabled={!commitMessage.trim() || !hasStagedChanges || isLoading || isCommitting}
            className="flex items-center gap-2 rounded bg-ide-accent px-3 py-1.5 text-xs text-white hover:bg-ide-accent/80 disabled:opacity-50"
          >
            <GitCommit size={12} />
            {isCommitting ? 'Committing...' : 'Commit'}
          </button>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          onClick={handlePush}
          disabled={isLoading}
          className="flex items-center gap-1 rounded bg-ide-sidebar px-2 py-1 text-xs text-ide-text hover:bg-ide-sidebar/80 disabled:opacity-50"
          title="Push to remote"
        >
          <ArrowUp size={12} />
          Push
        </button>
        <button
          onClick={handlePull}
          disabled={isLoading}
          className="flex items-center gap-1 rounded bg-ide-sidebar px-2 py-1 text-xs text-ide-text hover:bg-ide-sidebar/80 disabled:opacity-50"
          title="Pull from remote"
        >
          <ArrowDown size={12} />
          Pull
        </button>
      </div>

      {status && (
        <div className="mt-3 text-xs text-ide-muted">
          <div>Branch: {status.current}</div>
          {status.tracking && (
            <div>Remote: {status.tracking}</div>
          )}
          {(status.ahead > 0 || status.behind > 0) && (
            <div className="flex gap-2">
              {status.ahead > 0 && <span className="text-green-400">↑{status.ahead}</span>}
              {status.behind > 0 && <span className="text-red-400">↓{status.behind}</span>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

'use client';

import { useState } from 'react';
import { GitBranch, Plus, ChevronRight } from 'lucide-react';
import { useGitStore } from '@/stores/gitStore';

export function GitBranches() {
  const { branches, status, checkout, createBranch, isLoading } = useGitStore();
  const [showCreateBranch, setShowCreateBranch] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');

  const handleCheckout = (branchName: string) => {
    void checkout(branchName);
  };

  const handleCreateBranch = async () => {
    if (!newBranchName.trim()) return;
    
    await createBranch(newBranchName.trim(), true);
    setNewBranchName('');
    setShowCreateBranch(false);
  };

  const localBranches = branches.filter(b => !b.remote);
  const remoteBranches = branches.filter(b => b.remote);

  if (branches.length === 0) {
    return null;
  }

  return (
    <div className="border-t border-ide-border p-3">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-xs font-medium text-ide-text">Branches</div>
        <button
          onClick={() => setShowCreateBranch(!showCreateBranch)}
          disabled={isLoading}
          className="flex items-center gap-1 rounded p-1 text-xs text-ide-text hover:bg-ide-sidebar disabled:opacity-50"
        >
          <Plus size={12} />
        </button>
      </div>

      {showCreateBranch && (
        <div className="mb-3 flex gap-2">
          <input
            type="text"
            value={newBranchName}
            onChange={(e) => setNewBranchName(e.target.value)}
            placeholder="Branch name"
            className="flex-1 rounded border border-ide-border bg-ide-bg px-2 py-1 text-xs text-ide-text placeholder-ide-muted focus:outline-none focus:ring-1 focus:ring-ide-accent"
            disabled={isLoading}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void handleCreateBranch();
              } else if (e.key === 'Escape') {
                setShowCreateBranch(false);
                setNewBranchName('');
              }
            }}
          />
          <button
            onClick={handleCreateBranch}
            disabled={!newBranchName.trim() || isLoading}
            className="rounded bg-ide-accent px-2 py-1 text-xs text-white hover:bg-ide-accent/80 disabled:opacity-50"
          >
            Create
          </button>
        </div>
      )}

      {localBranches.length > 0 && (
        <div className="mb-3">
          <div className="mb-1 text-xs text-ide-muted">Local</div>
          <div className="space-y-1">
            {localBranches.map((branch) => (
              <div
                key={branch.name}
                className={`flex items-center gap-2 rounded px-2 py-1 text-xs cursor-pointer ${
                  branch.current 
                    ? 'bg-ide-accent/20 text-ide-accent' 
                    : 'text-ide-text hover:bg-ide-sidebar'
                }`}
                onClick={() => !branch.current && handleCheckout(branch.name)}
              >
                <GitBranch size={12} />
                <span className="flex-1">{branch.name}</span>
                {branch.current && (
                  <span className="text-ide-muted text-xs">current</span>
                )}
                {!branch.current && (
                  <ChevronRight size={10} className="text-ide-muted" />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {remoteBranches.length > 0 && (
        <div>
          <div className="mb-1 text-xs text-ide-muted">Remote</div>
          <div className="space-y-1">
            {remoteBranches.slice(0, 5).map((branch) => (
              <div
                key={branch.name}
                className="flex items-center gap-2 rounded px-2 py-1 text-xs text-ide-muted"
              >
                <GitBranch size={12} />
                <span className="flex-1">{branch.name}</span>
              </div>
            ))}
            {remoteBranches.length > 5 && (
              <div className="px-2 py-1 text-xs text-ide-muted">
                ... and {remoteBranches.length - 5} more
              </div>
            )}
          </div>
        </div>
      )}

      {status && status.tracking && (
        <div className="mt-3 text-xs text-ide-muted border-t border-ide-border pt-2">
          Tracking: {status.tracking}
        </div>
      )}
    </div>
  );
}

'use client';

import { useRef, useState } from 'react';
import { TerminalSquare, Plus, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TerminalSession, type TerminalSessionHandle } from './TerminalSession';

interface SessionTab {
  id: string;
  name: string;
}

function makeSession(index: number): SessionTab {
  return { id: `term-${Date.now()}-${index}`, name: `Terminal ${index}` };
}

export function Terminal() {
  const [sessions, setSessions] = useState<SessionTab[]>(() => [makeSession(1)]);
  const [activeId, setActiveId] = useState<string>(() => sessions[0].id);
  const counterRef = useRef(1);
  const handlesRef = useRef<Map<string, TerminalSessionHandle>>(new Map());

  const addTerminal = () => {
    counterRef.current += 1;
    const next = makeSession(counterRef.current);
    setSessions((prev) => [...prev, next]);
    setActiveId(next.id);
  };

  const closeTerminal = (id: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      handlesRef.current.delete(id);
      if (next.length === 0) {
        counterRef.current = 1;
        const fresh = makeSession(1);
        setActiveId(fresh.id);
        return [fresh];
      }
      if (id === activeId) {
        setActiveId(next[next.length - 1].id);
      }
      return next;
    });
  };

  const clearActive = () => {
    handlesRef.current.get(activeId)?.clear();
  };

  return (
    <div className="flex h-full flex-col bg-ide-terminal">
      <div className="flex h-9 items-center justify-between border-b border-ide-border bg-ide-panel px-3 text-[11px] uppercase tracking-wide text-ide-muted">
        <div className="flex items-center gap-2">
          <TerminalSquare size={14} />
          <span>Terminal</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={addTerminal}
            title="New terminal"
            className="rounded p-1 hover:bg-ide-hover"
            aria-label="New terminal"
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            onClick={clearActive}
            title="Clear terminal"
            className="rounded p-1 hover:bg-ide-hover"
            aria-label="Clear"
          >
            <Trash2 size={14} />
          </button>
          <button
            type="button"
            onClick={() => closeTerminal(activeId)}
            title="Close terminal"
            className="rounded p-1 hover:bg-ide-hover"
            aria-label="Close"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="flex h-7 items-center gap-1 overflow-x-auto border-b border-ide-border bg-ide-panel px-2">
        {sessions.map((s) => {
          const isActive = s.id === activeId;
          return (
            <div
              key={s.id}
              onClick={() => setActiveId(s.id)}
              className={cn(
                'group flex h-6 cursor-pointer items-center gap-1.5 rounded px-2 text-[11px]',
                isActive
                  ? 'bg-ide-tabActive text-white'
                  : 'text-ide-muted hover:bg-ide-hover hover:text-white',
              )}
            >
              <span>{s.name}</span>
              {sessions.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTerminal(s.id);
                  }}
                  className="flex h-4 w-4 items-center justify-center rounded hover:bg-ide-hover"
                  aria-label={`Close ${s.name}`}
                >
                  <X size={10} />
                </button>
              )}
            </div>
          );
        })}
        <button
          type="button"
          onClick={addTerminal}
          title="New terminal"
          className="flex h-6 w-6 items-center justify-center rounded text-ide-muted hover:bg-ide-hover hover:text-white"
          aria-label="New terminal"
        >
          <Plus size={12} />
        </button>
      </div>

      <div className="relative flex-1 overflow-hidden">
        {sessions.map((s) => {
          const isActive = s.id === activeId;
          return (
            <div
              key={s.id}
              className={cn('absolute inset-0', !isActive && 'invisible')}
              aria-hidden={!isActive}
            >
              <TerminalSession
                sessionId={s.id}
                active={isActive}
                onHandle={(h) => {
                  if (h) handlesRef.current.set(s.id, h);
                  else handlesRef.current.delete(s.id);
                }}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

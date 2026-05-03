'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { useFileStore } from '@/stores/fileStore';
import { useChatStore } from '@/stores/chatStore';
import { useSettingsStore } from '@/stores/settingsStore';

export interface TerminalSessionHandle {
  clear: () => void;
  fit: () => void;
}

interface TerminalSessionProps {
  sessionId: string;
  active: boolean;
  onHandle?: (handle: TerminalSessionHandle | null) => void;
}

interface SelectionState {
  text: string;
  x: number;
  y: number;
}

interface XTermInstance {
  cols: number;
  rows: number;
  write: (data: string) => void;
  writeln: (data: string) => void;
  clear: () => void;
  reset: () => void;
  focus: () => void;
  paste: (data: string) => void;
  getSelection: () => string;
  hasSelection: () => boolean;
  clearSelection: () => void;
  onData: (cb: (data: string) => void) => void;
  onResize: (cb: (size: { cols: number; rows: number }) => void) => void;
  open: (el: HTMLElement) => void;
  loadAddon: (addon: unknown) => void;
  attachCustomKeyEventHandler: (handler: (event: KeyboardEvent) => boolean) => void;
  dispose: () => void;
}

export function TerminalSession({ sessionId, active, onHandle }: TerminalSessionProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<XTermInstance | null>(null);
  const fitRef = useRef<{ fit: () => void } | null>(null);
  const lineBufferRef = useRef<string>('');

  const rootPath = useFileStore((s) => s.rootPath);
  const addMessage = useChatStore((s) => s.addMessageToActive);
  const setUI = useSettingsStore((s) => s.setUI);
  const showChatPanel = useSettingsStore((s) => s.ui.showChatPanel);
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [ready, setReady] = useState<boolean>(() => rootPath !== null);
  const rootPathRef = useRef(rootPath);
  rootPathRef.current = rootPath;
  const onHandleRef = useRef(onHandle);
  onHandleRef.current = onHandle;

  // If rootPath isn't ready yet, wait briefly for fileStore.loadRecent() to resolve.
  // After grace period (no recent folder), fall back to homedir.
  useEffect(() => {
    if (ready) return;
    if (rootPath !== null) {
      setReady(true);
      return;
    }
    const t = window.setTimeout(() => setReady(true), 400);
    return () => window.clearTimeout(t);
  }, [ready, rootPath]);

  const sendSelectionToChat = useCallback(() => {
    if (!selection) return;
    addMessage({
      id: `term-sel-${Date.now()}`,
      role: 'user',
      content: `From terminal:\n\n\`\`\`\n${selection.text}\n\`\`\``,
      timestamp: Date.now(),
    });
    if (!showChatPanel) setUI({ showChatPanel: true });
    setSelection(null);
  }, [selection, addMessage, showChatPanel, setUI]);

  useEffect(() => {
    if (!ready) return;
    if (!containerRef.current) return;

    let disposed = false;
    let localTerm: XTermInstance | null = null;
    const cleanups: (() => void)[] = [];

    (async () => {
      const { Terminal: XTerm } = await import('@xterm/xterm');
      const { FitAddon } = await import('@xterm/addon-fit');

      if (disposed || !containerRef.current) return;

      const term = new XTerm({
        theme: { background: '#1e1e1e', foreground: '#cccccc', cursor: '#ffffff' },
        fontFamily: 'Consolas, Menlo, Monaco, monospace',
        fontSize: 13,
        cursorBlink: true,
        convertEol: true,
      }) as unknown as XTermInstance;
      const fit = new FitAddon();
      term.loadAddon(fit);
      term.open(containerRef.current);
      fit.fit();
      localTerm = term;
      termRef.current = term;
      fitRef.current = fit;
      try {
        term.focus();
      } catch {
        /* ignore */
      }

      // Copy on Ctrl+C (when text is selected) / Ctrl+Shift+C, paste on Ctrl+V / Ctrl+Shift+V.
      // Returning false prevents xterm from also handling the key.
      term.attachCustomKeyEventHandler((event) => {
        if (event.type !== 'keydown') return true;
        const ctrl = event.ctrlKey || event.metaKey;
        if (!ctrl) return true;
        const key = event.key.toLowerCase();

        if (key === 'c') {
          if (term.hasSelection()) {
            const text = term.getSelection();
            void navigator.clipboard.writeText(text).catch(() => undefined);
            term.clearSelection();
            return false;
          }
          // No selection → fall through so onData receives \u0003 (cancel line)
          return true;
        }
        if (key === 'v') {
          navigator.clipboard
            .readText()
            .then((text) => {
              if (text) term.paste(text);
            })
            .catch(() => undefined);
          return false;
        }
        return true;
      });

      const api = window.electronAPI;

      term.writeln('\x1b[1;34mCustom IDE Terminal\x1b[0m');
      if (api) {
        term.writeln('\x1b[2mNo-PTY mode — line-buffered shell.\x1b[0m\r\n');
      } else {
        term.writeln('\x1b[2mElectron API unavailable — echo only.\x1b[0m\r\n');
      }

      if (api) {
        await api.terminal.create({
          id: sessionId,
          cwd: rootPathRef.current ?? undefined,
          cols: term.cols,
          rows: term.rows,
        });
        if (disposed) {
          api.terminal.dispose(sessionId).catch(() => undefined);
          try {
            term.dispose();
          } catch {
            /* ignore */
          }
          return;
        }

        const offData = api.terminal.onData(sessionId, (data) => {
          term.write(data);
        });
        const offExit = api.terminal.onExit(sessionId, (code) => {
          term.writeln(`\r\n\x1b[33m[process exited with code ${code}]\x1b[0m`);
        });
        cleanups.push(offData, offExit);

        term.onData((data) => {
          // Line-buffered local echo because we have no real PTY.
          for (const ch of data) {
            const code = ch.charCodeAt(0);
            if (ch === '\r' || ch === '\n') {
              term.write('\r\n');
              const line = lineBufferRef.current.trim();
              lineBufferRef.current = '';
              // Intercept clear-screen commands locally (no TTY = no visible effect from shell).
              if (line === 'clear' || line === 'cls' || line === 'Clear-Host') {
                term.clear();
                void api.terminal.write(sessionId, '\r\n');
                continue;
              }
              if (line === 'exit') {
                term.writeln('\x1b[33m[use the X button to close this terminal]\x1b[0m');
                void api.terminal.write(sessionId, '\r\n');
                continue;
              }
              void api.terminal.write(sessionId, line + '\r\n');
            } else if (ch === '\u007f' || code === 8) {
              if (lineBufferRef.current.length > 0) {
                lineBufferRef.current = lineBufferRef.current.slice(0, -1);
                term.write('\b \b');
              }
            } else if (ch === '\u0003') {
              // Ctrl+C with no selection: cancel current line locally
              term.write('^C\r\n');
              lineBufferRef.current = '';
            } else if (code >= 32) {
              lineBufferRef.current += ch;
              term.write(ch);
            }
          }
        });

        cleanups.push(() => {
          void api.terminal.dispose(sessionId);
        });
      } else {
        term.write('$ ');
        term.onData((data) => {
          if (data === '\r') term.write('\r\n$ ');
          else if (data === '\u007f') term.write('\b \b');
          else term.write(data);
        });
      }

      const safeFit = () => {
        try {
          fit.fit();
        } catch {
          /* ignore */
        }
      };
      // Multiple fit attempts to handle the case where panels haven't settled yet
      requestAnimationFrame(() => {
        safeFit();
        requestAnimationFrame(safeFit);
      });
      // Auto-refit whenever the container actually resizes
      const ro = new ResizeObserver(() => safeFit());
      if (containerRef.current) ro.observe(containerRef.current);
      cleanups.push(() => ro.disconnect());

      window.addEventListener('resize', safeFit);
      cleanups.push(() => window.removeEventListener('resize', safeFit));
    })();

    return () => {
      disposed = true;
      if (termRef.current === localTerm) {
        termRef.current = null;
        fitRef.current = null;
      }
      cleanups.forEach((fn) => {
        try {
          fn();
        } catch {
          /* ignore */
        }
      });
      if (localTerm) {
        try {
          localTerm.dispose();
        } catch {
          /* ignore */
        }
      }
    };
  }, [sessionId, ready]);

  // Re-fit + refocus when this session becomes visible.
  // Retries until xterm async import finishes, otherwise newly-mounted
  // active tabs miss focus because refs are still null at first attempt.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let attempts = 0;
    const tryActivate = () => {
      if (cancelled) return;
      const term = termRef.current;
      const fit = fitRef.current;
      if (term && fit) {
        try {
          fit.fit();
          term.focus();
        } catch {
          /* ignore */
        }
        return;
      }
      if (attempts++ < 40) {
        window.setTimeout(tryActivate, 50);
      }
    };
    const id = window.setTimeout(tryActivate, 30);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [active]);

  // Expose imperative handle for clear/fit
  useEffect(() => {
    onHandleRef.current?.({
      clear: () => {
        try {
          termRef.current?.clear();
        } catch {
          /* ignore */
        }
      },
      fit: () => {
        try {
          fitRef.current?.fit();
        } catch {
          /* ignore */
        }
      },
    });
    return () => onHandleRef.current?.(null);
  }, []);

  // Selection popup tracking
  useEffect(() => {
    const wrapper = wrapperRef.current;
    const container = containerRef.current;
    if (!wrapper || !container) return;

    const handleMouseUp = (e: MouseEvent) => {
      window.setTimeout(() => {
        const term = termRef.current;
        if (!term || !term.hasSelection()) return;
        const text = term.getSelection();
        if (!text || !text.trim()) return;
        const rect = wrapper.getBoundingClientRect();
        setSelection({ text, x: e.clientX - rect.left, y: e.clientY - rect.top });
      }, 0);
    };
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-terminal-popup]')) return;
      setSelection(null);
    };

    container.addEventListener('mouseup', handleMouseUp);
    container.addEventListener('mousedown', handleMouseDown);
    return () => {
      container.removeEventListener('mouseup', handleMouseUp);
      container.removeEventListener('mousedown', handleMouseDown);
    };
  }, []);

  return (
    <div
      ref={wrapperRef}
      className="relative h-full w-full overflow-hidden"
      onMouseDown={() => {
        try {
          termRef.current?.focus();
        } catch {
          /* ignore */
        }
      }}
    >
      <div ref={containerRef} className="absolute inset-0 p-2" />
      {selection && (
        <div
          data-terminal-popup
          className="pointer-events-auto absolute z-50"
          style={{
            left: Math.max(4, Math.min(selection.x + 8, (wrapperRef.current?.clientWidth ?? 0) - 180)),
            top: Math.max(4, selection.y + 8),
          }}
        >
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={sendSelectionToChat}
            className="flex items-center gap-1.5 rounded-md border border-ide-border bg-ide-panel px-2.5 py-1.5 text-xs text-ide-text shadow-lg hover:bg-ide-hover hover:text-white"
            title="Send selection to AI Chat"
          >
            <Send size={12} />
            <span>Send to AI Chat</span>
          </button>
        </div>
      )}
    </div>
  );
}

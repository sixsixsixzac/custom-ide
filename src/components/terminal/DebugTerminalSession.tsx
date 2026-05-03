'use client';

import { useEffect, useRef } from 'react';

interface XTermInstance {
  write: (data: string) => void;
  writeln: (data: string) => void;
  clear: () => void;
  open: (el: HTMLElement) => void;
  loadAddon: (addon: unknown) => void;
  dispose: () => void;
}

declare global {
  interface Window {
    __debugLog?: (level: 'info' | 'warn' | 'error', ...args: unknown[]) => void;
  }
}

function formatArgs(args: unknown[]): string {
  return args
    .map((a) => {
      if (a instanceof Error) return `${a.message}${a.stack ? `\n${a.stack}` : ''}`;
      if (typeof a === 'object' && a !== null) {
        try {
          return JSON.stringify(a);
        } catch {
          return String(a);
        }
      }
      return String(a);
    })
    .join(' ');
}

interface DebugTerminalSessionProps {
  active: boolean;
}

export function DebugTerminalSession({ active }: DebugTerminalSessionProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<XTermInstance | null>(null);
  const fitRef = useRef<{ fit: () => void } | null>(null);
  const pendingRef = useRef<string[]>([]);

  useEffect(() => {
    if (!containerRef.current) return;
    let disposed = false;

    (async () => {
      const { Terminal: XTerm } = await import('@xterm/xterm');
      const { FitAddon } = await import('@xterm/addon-fit');

      if (disposed || !containerRef.current) return;

      const term = new XTerm({
        theme: { background: '#0d0d0d', foreground: '#cccccc', cursor: '#ffffff' },
        fontFamily: 'Consolas, Menlo, Monaco, monospace',
        fontSize: 12,
        cursorBlink: false,
        convertEol: true,
        disableStdin: true,
      }) as unknown as XTermInstance;

      const fit = new FitAddon();
      term.loadAddon(fit);
      term.open(containerRef.current);
      try { fit.fit(); } catch { /* ignore */ }

      termRef.current = term;
      fitRef.current = fit;

      term.writeln('\x1b[1;36m[DEBUG TERMINAL]\x1b[0m');
      term.writeln('\x1b[2mSystem debug log — read only\x1b[0m\r\n');

      for (const line of pendingRef.current) {
        term.writeln(line);
      }
      pendingRef.current = [];

      const ro = new ResizeObserver(() => { try { fit.fit(); } catch { /* ignore */ } });
      if (containerRef.current) ro.observe(containerRef.current);

      return () => ro.disconnect();
    })();

    return () => {
      disposed = true;
      if (termRef.current) {
        try { termRef.current.dispose(); } catch { /* ignore */ }
        termRef.current = null;
        fitRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const fit = fitRef.current;
    if (fit) try { fit.fit(); } catch { /* ignore */ }
  }, [active]);

  useEffect(() => {
    const write = (level: 'info' | 'warn' | 'error', ...args: unknown[]) => {
      const ts = new Date().toISOString().slice(11, 23);
      const color = level === 'error' ? '\x1b[31m' : level === 'warn' ? '\x1b[33m' : '\x1b[37m';
      const tag = level === 'error' ? 'ERR ' : level === 'warn' ? 'WARN' : 'INFO';
      const msg = formatArgs(args);
      const line = `\x1b[2m${ts}\x1b[0m ${color}[${tag}]\x1b[0m ${msg}`;

      if (termRef.current) {
        termRef.current.writeln(line);
      } else {
        pendingRef.current.push(line);
      }
    };

    window.__debugLog = write;

    if (process.env.NODE_ENV === 'development') {
      const origError = console.error.bind(console);
      const origWarn = console.warn.bind(console);

      console.error = (...args: unknown[]) => {
        write('error', ...args);
        origError(...args);
      };
      console.warn = (...args: unknown[]) => {
        write('warn', ...args);
        origWarn(...args);
      };

      return () => {
        console.error = origError;
        console.warn = origWarn;
        window.__debugLog = undefined;
      };
    }

    return () => {
      window.__debugLog = undefined;
    };
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={containerRef} className="absolute inset-0 p-2" />
    </div>
  );
}

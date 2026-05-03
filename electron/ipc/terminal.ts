import { ipcMain } from 'electron';
import * as os from 'os';
import { spawn, ChildProcessWithoutNullStreams } from 'child_process';

interface TerminalSession {
  id: string;
  proc: ChildProcessWithoutNullStreams;
}

const sessions = new Map<string, TerminalSession>();

function defaultShell(): { command: string; args: string[] } {
  if (process.platform === 'win32') {
    const ps =
      process.env.PSModulePath !== undefined
        ? 'powershell.exe'
        : process.env.COMSPEC ?? 'cmd.exe';
    return { command: ps, args: ps.toLowerCase().includes('powershell') ? ['-NoLogo'] : [] };
  }
  return { command: process.env.SHELL ?? '/bin/bash', args: ['-l'] };
}

export function registerTerminalHandlers(): void {
  ipcMain.handle(
    'terminal:create',
    (event, options: { id: string; cwd?: string }) => {
      const { id, cwd } = options;
      if (sessions.has(id)) return true;

      const { command, args } = defaultShell();
      const proc = spawn(command, args, {
        cwd: cwd ?? os.homedir(),
        env: { ...process.env, TERM: 'xterm-256color' },
        windowsHide: true,
      });

      proc.stdout.setEncoding('utf-8');
      proc.stderr.setEncoding('utf-8');

      const webContents = event.sender;

      proc.stdout.on('data', (data: string) => {
        if (!webContents.isDestroyed()) {
          webContents.send(`terminal:data:${id}`, data);
        }
      });
      proc.stderr.on('data', (data: string) => {
        if (!webContents.isDestroyed()) {
          webContents.send(`terminal:data:${id}`, data);
        }
      });

      proc.on('exit', (code) => {
        if (!webContents.isDestroyed()) {
          webContents.send(`terminal:exit:${id}`, code ?? 0);
        }
        sessions.delete(id);
      });

      proc.on('error', (err) => {
        if (!webContents.isDestroyed()) {
          webContents.send(`terminal:data:${id}`, `\r\n[error] ${err.message}\r\n`);
        }
      });

      sessions.set(id, { id, proc });
      return true;
    },
  );

  ipcMain.handle('terminal:write', (_event, id: string, data: string) => {
    const session = sessions.get(id);
    if (session && !session.proc.stdin.destroyed) {
      session.proc.stdin.write(data);
    }
    return true;
  });

  // Resize is a no-op without pty support; kept for API compatibility.
  ipcMain.handle('terminal:resize', (_event, _id: string, _cols: number, _rows: number) => {
    return true;
  });

  ipcMain.handle('terminal:dispose', (_event, id: string) => {
    const session = sessions.get(id);
    if (session) {
      try {
        session.proc.kill();
      } catch {
        /* ignore */
      }
      sessions.delete(id);
    }
    return true;
  });
}

export function disposeAllTerminals(): void {
  for (const session of sessions.values()) {
    try {
      session.proc.kill();
    } catch {
      /* ignore */
    }
  }
  sessions.clear();
}

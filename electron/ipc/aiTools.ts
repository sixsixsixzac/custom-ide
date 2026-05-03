import * as fs from 'fs/promises';
import * as path from 'path';
import { Dirent } from 'fs';
import { spawn } from 'child_process';

export type ToolMode = 'agent' | 'ask' | 'plan';

export interface ToolSchema {
  name: string;
  description: string;
  input_schema: {
    type: 'object';
    properties: Record<string, unknown>;
    required: string[];
  };
}

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}

export interface ToolResultMeta {
  previousContent?: string | null;
}

export interface ToolResult {
  tool_use_id: string;
  content: string;
  is_error?: boolean;
  meta?: ToolResultMeta;
}

const READ_TOOLS: ToolSchema[] = [
  {
    name: 'read_file',
    description:
      'Read the full contents of a text file in the project. Path is relative to the project root and must use forward slashes (e.g. "src/components/chat/ChatPanel.tsx"). Returns the file contents as text. Fails for binary files or files outside the project root.',
    input_schema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Path relative to the project root, using forward slashes.',
        },
      },
      required: ['path'],
    },
  },
  {
    name: 'list_dir',
    description:
      'List entries in a directory inside the project. Use empty string "" or "." for the project root. Returns names with type markers (folders end with "/"). Skips node_modules, .git, build outputs.',
    input_schema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Directory path relative to the project root. Empty string for root.',
        },
      },
      required: ['path'],
    },
  },
  {
    name: 'grep',
    description:
      'Search the project for a regex pattern (JavaScript regex syntax, case-insensitive). Returns up to 80 matching lines prefixed with "path:line:". Useful for finding symbols, callsites, or text across the codebase. Skips node_modules, .git, build outputs.',
    input_schema: {
      type: 'object',
      properties: {
        pattern: {
          type: 'string',
          description: 'Regex pattern to search for.',
        },
        path: {
          type: 'string',
          description:
            'Optional subdirectory or single file (relative to root) to limit the search. Empty string searches the whole project.',
        },
      },
      required: ['pattern'],
    },
  },
];

const WRITE_TOOLS: ToolSchema[] = [
  {
    name: 'edit_file',
    description:
      'Replace an exact substring in a file. The "old_string" must appear EXACTLY ONCE in the file (preserve all whitespace and indentation). Use this for targeted edits. For new files or full rewrites use write_file instead.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path relative to project root.' },
        old_string: {
          type: 'string',
          description: 'The exact text to replace. Must match once and only once.',
        },
        new_string: {
          type: 'string',
          description: 'The replacement text.',
        },
      },
      required: ['path', 'old_string', 'new_string'],
    },
  },
  {
    name: 'write_file',
    description:
      'Create a new file or completely overwrite an existing file with the given content. Parent directories are created automatically. Use edit_file for small changes to existing files.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path relative to project root.' },
        content: { type: 'string', description: 'Full file contents to write.' },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'run_command',
    description:
      'Run a shell command in the project. The command runs through the system shell (PowerShell/cmd on Windows, $SHELL on macOS/Linux) with cwd set to the project root unless "cwd" is provided. Returns the combined stdout/stderr along with the exit code. Use for build/test/lint/git/package-manager commands. Avoid long-running or interactive processes — they will be killed at the timeout. Default timeout is 60s (max 5min).',
    input_schema: {
      type: 'object',
      properties: {
        command: {
          type: 'string',
          description: 'Shell command line to execute (e.g. "npm run typecheck", "git status").',
        },
        cwd: {
          type: 'string',
          description:
            'Optional working directory relative to project root. Defaults to the project root. Must stay inside the project.',
        },
        timeout_ms: {
          type: 'number',
          description: 'Optional timeout in milliseconds (capped at 300000). Defaults to 60000.',
        },
      },
      required: ['command'],
    },
  },
];

const INTERACTIVE_TOOLS: ToolSchema[] = [
  {
    name: 'ask_user_question',
    description:
      'Pause and ask the user a multiple-choice question when you genuinely need their decision before proceeding (ambiguous intent, destructive operation, choice between approaches). Do NOT use this for trivial questions you can answer yourself. Provide 2-4 concrete options. NEVER include "other" — the user can always type a custom reply if none of the options fit. Set allowMultiple=true only when several options can apply at once.',
    input_schema: {
      type: 'object',
      properties: {
        question: {
          type: 'string',
          description: 'A clear, specific question for the user.',
        },
        options: {
          type: 'array',
          description: 'Up to 4 options, each with a short label and a longer description.',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string', description: 'Short label shown on the button.' },
              description: {
                type: 'string',
                description: 'Longer explanation of the option.',
              },
            },
            required: ['label', 'description'],
          },
        },
        allowMultiple: {
          type: 'boolean',
          description:
            'Whether the user can select more than one option. Defaults to false.',
        },
      },
      required: ['question', 'options'],
    },
  },
];

export function toolsForMode(mode: ToolMode): ToolSchema[] {
  if (mode === 'ask') return [...READ_TOOLS, ...INTERACTIVE_TOOLS];
  return [...READ_TOOLS, ...WRITE_TOOLS, ...INTERACTIVE_TOOLS];
}

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.turbo',
  '.cache',
  'out',
  'dist',
  'build',
  '.vscode',
  '.idea',
]);

const READ_FILE_MAX_BYTES = 200_000;
const GREP_MAX_MATCHES = 80;
const GREP_MAX_FILES = 2000;
const GREP_MAX_LINE_LEN = 400;
const RUN_COMMAND_DEFAULT_TIMEOUT = 60_000;
const RUN_COMMAND_MAX_TIMEOUT = 300_000;
const RUN_COMMAND_MAX_OUTPUT = 100_000;

function safeResolve(rootPath: string, rel: string): string {
  const normalized = rel.replace(/^[./\\]+/, '').replace(/\\/g, '/');
  const abs = path.resolve(rootPath, normalized);
  const rootResolved = path.resolve(rootPath);
  if (!abs.startsWith(rootResolved)) {
    throw new Error(`Path "${rel}" is outside the project root.`);
  }
  return abs;
}

async function execReadFile(rootPath: string, input: unknown): Promise<string> {
  const rel = (input as { path?: string })?.path;
  if (typeof rel !== 'string') throw new Error('read_file: "path" is required.');
  const abs = safeResolve(rootPath, rel);
  const stat = await fs.stat(abs);
  if (stat.isDirectory()) throw new Error(`"${rel}" is a directory.`);
  if (stat.size > READ_FILE_MAX_BYTES) {
    const buf = await fs.readFile(abs);
    const text = buf.subarray(0, READ_FILE_MAX_BYTES).toString('utf-8');
    return `${text}\n\n[truncated: file is ${stat.size} bytes, showing first ${READ_FILE_MAX_BYTES}]`;
  }
  return fs.readFile(abs, 'utf-8');
}

async function execListDir(rootPath: string, input: unknown): Promise<string> {
  const rel = (input as { path?: string })?.path ?? '';
  const abs = safeResolve(rootPath, rel);
  const entries = await fs.readdir(abs, { withFileTypes: true });
  const filtered = entries
    .filter((e) => {
      if (e.name.startsWith('.') && e.name !== '.env') return false;
      if (e.isDirectory() && IGNORED_DIRS.has(e.name)) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  if (filtered.length === 0) return '(empty)';
  return filtered.map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).join('\n');
}

async function* walkProject(
  root: string,
  current: string,
  count: { n: number },
): AsyncGenerator<string> {
  if (count.n >= GREP_MAX_FILES) return;
  let entries: Dirent[];
  try {
    entries = await fs.readdir(current, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (count.n >= GREP_MAX_FILES) return;
    if (e.name.startsWith('.') && e.name !== '.env') continue;
    if (e.isDirectory() && IGNORED_DIRS.has(e.name)) continue;
    const abs = path.join(current, e.name);
    if (e.isDirectory()) {
      yield* walkProject(root, abs, count);
    } else if (e.isFile()) {
      count.n++;
      yield abs;
    }
  }
}

const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.tif', '.tiff',
  '.mp3', '.mp4', '.mov', '.avi', '.wav', '.ogg', '.webm',
  '.zip', '.gz', '.tar', '.7z', '.rar',
  '.pdf', '.exe', '.dll', '.so', '.dylib',
  '.woff', '.woff2', '.ttf', '.eot', '.otf',
]);

function isLikelyBinary(filePath: string): boolean {
  return BINARY_EXTS.has(path.extname(filePath).toLowerCase());
}

async function execGrep(rootPath: string, input: unknown): Promise<string> {
  const args = (input ?? {}) as { pattern?: string; path?: string };
  if (typeof args.pattern !== 'string' || args.pattern.length === 0) {
    throw new Error('grep: "pattern" is required.');
  }
  let regex: RegExp;
  try {
    regex = new RegExp(args.pattern, 'i');
  } catch (err) {
    throw new Error(`grep: invalid regex — ${err instanceof Error ? err.message : String(err)}`);
  }

  const startRel = args.path ?? '';
  const startAbs = safeResolve(rootPath, startRel);
  const startStat = await fs.stat(startAbs).catch(() => null);
  if (!startStat) throw new Error(`grep: path "${startRel}" not found.`);

  const matches: string[] = [];
  const targets: string[] = [];

  if (startStat.isFile()) {
    targets.push(startAbs);
  } else {
    const count = { n: 0 };
    for await (const file of walkProject(rootPath, startAbs, count)) {
      targets.push(file);
    }
  }

  for (const file of targets) {
    if (matches.length >= GREP_MAX_MATCHES) break;
    if (isLikelyBinary(file)) continue;
    let content: string;
    try {
      content = await fs.readFile(file, 'utf-8');
    } catch {
      continue;
    }
    const lines = content.split(/\r?\n/);
    const rel = path.relative(rootPath, file).split(path.sep).join('/');
    for (let i = 0; i < lines.length; i++) {
      if (matches.length >= GREP_MAX_MATCHES) break;
      const line = lines[i];
      if (regex.test(line)) {
        const trimmed = line.length > GREP_MAX_LINE_LEN
          ? `${line.slice(0, GREP_MAX_LINE_LEN)}…`
          : line;
        matches.push(`${rel}:${i + 1}: ${trimmed}`);
      }
    }
  }

  if (matches.length === 0) return `(no matches for /${args.pattern}/i)`;
  const header = matches.length >= GREP_MAX_MATCHES
    ? `(showing first ${GREP_MAX_MATCHES} matches)\n`
    : '';
  return header + matches.join('\n');
}

async function execEditFile(rootPath: string, input: unknown): Promise<string> {
  const args = (input ?? {}) as { path?: string; old_string?: string; new_string?: string };
  if (!args.path || typeof args.old_string !== 'string' || typeof args.new_string !== 'string') {
    throw new Error('edit_file: "path", "old_string", and "new_string" are required.');
  }
  if (args.old_string === args.new_string) {
    throw new Error('edit_file: old_string and new_string are identical (no-op).');
  }
  const abs = safeResolve(rootPath, args.path);
  const original = await fs.readFile(abs, 'utf-8');
  const idx = original.indexOf(args.old_string);
  if (idx === -1) {
    throw new Error(
      `edit_file: old_string not found in ${args.path}. Read the file first to copy the exact text (whitespace matters).`,
    );
  }
  const second = original.indexOf(args.old_string, idx + 1);
  if (second !== -1) {
    throw new Error(
      `edit_file: old_string appears multiple times in ${args.path}. Add more surrounding context to make it unique.`,
    );
  }
  const updated = original.slice(0, idx) + args.new_string + original.slice(idx + args.old_string.length);
  await fs.writeFile(abs, updated, 'utf-8');
  const oldLines = args.old_string.split('\n').length;
  const newLines = args.new_string.split('\n').length;
  return `Edited ${args.path} (-${oldLines} +${newLines} lines).`;
}

async function execWriteFile(
  rootPath: string,
  input: unknown,
): Promise<{ message: string; previousContent: string | null }> {
  const args = (input ?? {}) as { path?: string; content?: string };
  if (!args.path || typeof args.content !== 'string') {
    throw new Error('write_file: "path" and "content" are required.');
  }
  const abs = safeResolve(rootPath, args.path);
  let previousContent: string | null = null;
  try {
    previousContent = await fs.readFile(abs, 'utf-8');
  } catch {
    previousContent = null;
  }
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, args.content, 'utf-8');
  const lines = args.content.split('\n').length;
  const verb = previousContent === null ? 'Created' : 'Overwrote';
  return {
    message: `${verb} ${args.path} (${args.content.length} bytes, ${lines} lines).`,
    previousContent,
  };
}

interface RunCommandResult {
  output: string;
  isError: boolean;
}

async function execRunCommand(rootPath: string, input: unknown): Promise<RunCommandResult> {
  const args = (input ?? {}) as { command?: string; cwd?: string; timeout_ms?: number };
  if (typeof args.command !== 'string' || args.command.trim().length === 0) {
    throw new Error('run_command: "command" is required.');
  }
  const cwdAbs = args.cwd ? safeResolve(rootPath, args.cwd) : path.resolve(rootPath);
  const cwdStat = await fs.stat(cwdAbs).catch(() => null);
  if (!cwdStat || !cwdStat.isDirectory()) {
    throw new Error(`run_command: cwd "${args.cwd ?? '.'}" is not a directory.`);
  }
  const timeout =
    typeof args.timeout_ms === 'number' && args.timeout_ms > 0
      ? Math.min(args.timeout_ms, RUN_COMMAND_MAX_TIMEOUT)
      : RUN_COMMAND_DEFAULT_TIMEOUT;

  return new Promise<RunCommandResult>((resolve) => {
    const isWindows = process.platform === 'win32';
    const child = spawn(args.command as string, {
      cwd: cwdAbs,
      shell: isWindows ? 'powershell.exe' : (process.env.SHELL || true),
      windowsHide: true,
      env: process.env,
    });

    let stdout = '';
    let stderr = '';
    let truncated = false;
    let timedOut = false;
    let killedByLimit = false;

    const appendCapped = (chunk: string, target: 'out' | 'err'): void => {
      const total = stdout.length + stderr.length;
      const remaining = RUN_COMMAND_MAX_OUTPUT - total;
      if (remaining <= 0) {
        if (!killedByLimit) {
          killedByLimit = true;
          truncated = true;
          child.kill();
        }
        return;
      }
      const slice = chunk.length > remaining ? chunk.slice(0, remaining) : chunk;
      if (target === 'out') stdout += slice;
      else stderr += slice;
      if (chunk.length > remaining) {
        truncated = true;
        if (!killedByLimit) {
          killedByLimit = true;
          child.kill();
        }
      }
    };

    child.stdout?.on('data', (d: Buffer) => appendCapped(d.toString('utf-8'), 'out'));
    child.stderr?.on('data', (d: Buffer) => appendCapped(d.toString('utf-8'), 'err'));

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeout);

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        output: `Failed to start command: ${err.message}`,
        isError: true,
      });
    });

    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const header: string[] = [];
      if (timedOut) header.push(`timed out after ${timeout}ms`);
      else if (killedByLimit) header.push(`output exceeded ${RUN_COMMAND_MAX_OUTPUT} chars; process killed`);
      header.push(`exit code: ${code ?? 'null'}`);
      if (signal) header.push(`signal: ${signal}`);

      const parts: string[] = [header.join(' | ')];
      if (stdout) parts.push(`--- stdout ---\n${stdout.replace(/\s+$/, '')}`);
      if (stderr) parts.push(`--- stderr ---\n${stderr.replace(/\s+$/, '')}`);
      if (!stdout && !stderr) parts.push('(no output)');
      if (truncated) parts.push('[output truncated]');

      resolve({
        output: parts.join('\n'),
        isError: timedOut || (code !== 0 && code !== null) || killedByLimit,
      });
    });
  });
}

export async function executeTool(
  rootPath: string | null,
  call: ToolCall,
  mode: ToolMode,
): Promise<ToolResult> {
  const allowed = toolsForMode(mode).some((t) => t.name === call.name);
  if (!allowed) {
    return {
      tool_use_id: call.id,
      content: `Error: tool "${call.name}" is not available in ${mode} mode.`,
      is_error: true,
    };
  }
  if (!rootPath) {
    return {
      tool_use_id: call.id,
      content:
        'Error: no project folder is open. Ask the user to open a folder before using file tools.',
      is_error: true,
    };
  }
  try {
    let output: string;
    let meta: ToolResultMeta | undefined;
    switch (call.name) {
      case 'read_file':
        output = await execReadFile(rootPath, call.input);
        break;
      case 'list_dir':
        output = await execListDir(rootPath, call.input);
        break;
      case 'grep':
        output = await execGrep(rootPath, call.input);
        break;
      case 'edit_file':
        output = await execEditFile(rootPath, call.input);
        break;
      case 'write_file': {
        const wf = await execWriteFile(rootPath, call.input);
        output = wf.message;
        meta = { previousContent: wf.previousContent };
        break;
      }
      case 'run_command': {
        const rc = await execRunCommand(rootPath, call.input);
        if (rc.isError) {
          return { tool_use_id: call.id, content: rc.output, is_error: true };
        }
        output = rc.output;
        break;
      }
      default:
        throw new Error(`Unknown tool: ${call.name}`);
    }
    return { tool_use_id: call.id, content: output, ...(meta ? { meta } : {}) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { tool_use_id: call.id, content: `Error: ${message}`, is_error: true };
  }
}

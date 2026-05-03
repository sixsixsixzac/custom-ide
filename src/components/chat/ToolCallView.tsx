'use client';

import { memo, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronRight,
  FileEdit,
  FilePlus,
  FileText,
  FolderTree,
  HelpCircle,
  Loader2,
  Maximize2,
  Search,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { diffLines, diffStats, type DiffLine } from '@/lib/diff';
import type { ToolCallDisplay } from '@/types';

const TOOL_ICONS: Record<string, typeof Wrench> = {
  read_file: FileText,
  list_dir: FolderTree,
  grep: Search,
  edit_file: FileEdit,
  write_file: FilePlus,
  run_command: Terminal,
  ask_user_question: HelpCircle,
};

function summarizeToolInput(name: string, input: unknown): string {
  if (!input || typeof input !== 'object') return '';
  const obj = input as Record<string, unknown>;
  if (name === 'read_file' || name === 'list_dir' || name === 'edit_file' || name === 'write_file') {
    return typeof obj.path === 'string' ? obj.path : '';
  }
  if (name === 'grep') {
    const pat = typeof obj.pattern === 'string' ? obj.pattern : '';
    const path = typeof obj.path === 'string' && obj.path ? ` in ${obj.path}` : '';
    return `/${pat}/${path}`;
  }
  if (name === 'run_command') {
    const cmd = typeof obj.command === 'string' ? obj.command : '';
    const cwd = typeof obj.cwd === 'string' && obj.cwd ? ` (cwd: ${obj.cwd})` : '';
    return `${cmd}${cwd}`;
  }
  if (name === 'ask_user_question') {
    return typeof obj.question === 'string' ? obj.question : '';
  }
  return '';
}

interface QuestionOption {
  label: string;
  description?: string;
}

interface QuestionInput {
  question: string;
  options: QuestionOption[];
  allowMultiple: boolean;
}

function parseQuestionInput(input: unknown): QuestionInput | null {
  if (!input || typeof input !== 'object') return null;
  const obj = input as { question?: unknown; options?: unknown; allowMultiple?: unknown };
  if (typeof obj.question !== 'string' || !Array.isArray(obj.options)) return null;
  const options: QuestionOption[] = [];
  for (const o of obj.options) {
    if (o && typeof o === 'object') {
      const opt = o as { label?: unknown; description?: unknown };
      if (typeof opt.label === 'string') {
        options.push({
          label: opt.label,
          description: typeof opt.description === 'string' ? opt.description : undefined,
        });
      }
    }
  }
  if (options.length === 0) return null;
  return {
    question: obj.question,
    options,
    allowMultiple: obj.allowMultiple === true,
  };
}

function parseAnswerLabels(result: string): string[] {
  const m = result.match(/^User selected:\s*(.+)$/);
  if (!m) return [];
  return m[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

interface EditFileInput {
  path?: string;
  old_string?: string;
  new_string?: string;
}

function isEditFileInput(input: unknown): input is EditFileInput {
  return (
    !!input &&
    typeof input === 'object' &&
    typeof (input as EditFileInput).old_string === 'string' &&
    typeof (input as EditFileInput).new_string === 'string'
  );
}

function statusColor(status: ToolCallDisplay['status']): string {
  switch (status) {
    case 'running':
      return 'text-ide-accent';
    case 'error':
      return 'text-red-400';
    default:
      return 'text-emerald-400';
  }
}

function statusIcon(status: ToolCallDisplay['status']): typeof Wrench {
  if (status === 'running') return Loader2;
  if (status === 'error') return AlertTriangle;
  return Wrench;
}

function DiffView({
  oldText,
  newText,
  compact = false,
}: {
  oldText: string;
  newText: string;
  compact?: boolean;
}) {
  const lines = diffLines(oldText, newText);
  const { additions, deletions } = diffStats(lines);
  const display: ExtendedDiffLine[] = compact ? collapseEqualRuns(lines, 2) : lines;

  return (
    <div className="overflow-hidden rounded-md border border-ide-border bg-ide-bg">
      <div className="flex items-center justify-between border-b border-ide-border bg-ide-panel px-2 py-1 text-[10px]">
        <span className="font-mono uppercase tracking-wide text-ide-muted">diff</span>
        <span className="flex items-center gap-2 font-mono">
          <span className="text-emerald-400">+{additions}</span>
          <span className="text-red-400">-{deletions}</span>
        </span>
      </div>
      <div className="max-h-[60vh] overflow-auto font-mono text-[11px] leading-snug">
        {display.map((line, idx) => (
          <DiffRow key={idx} line={line} />
        ))}
      </div>
    </div>
  );
}

function DiffRow({ line }: { line: ExtendedDiffLine }) {
  if (line.op === 'placeholder') {
    return (
      <div className="bg-ide-panel/50 px-2 py-0.5 text-center text-ide-muted">
        ⋯ {line.text}
      </div>
    );
  }

  const bg =
    line.op === 'add'
      ? 'bg-emerald-500/10'
      : line.op === 'remove'
      ? 'bg-red-500/10'
      : 'bg-transparent';
  const marker =
    line.op === 'add' ? '+' : line.op === 'remove' ? '-' : ' ';
  const markerColor =
    line.op === 'add'
      ? 'text-emerald-400'
      : line.op === 'remove'
      ? 'text-red-400'
      : 'text-ide-muted';

  return (
    <div className={cn('flex items-start gap-2 px-2 py-px', bg)}>
      <span className="w-8 shrink-0 select-none text-right text-[10px] text-ide-muted/70">
        {line.oldNumber ?? ''}
      </span>
      <span className="w-8 shrink-0 select-none text-right text-[10px] text-ide-muted/70">
        {line.newNumber ?? ''}
      </span>
      <span className={cn('w-3 shrink-0 select-none', markerColor)}>{marker}</span>
      <span className="whitespace-pre-wrap break-all text-ide-text">{line.text || ' '}</span>
    </div>
  );
}

type ExtendedDiffLine = DiffLine | { op: 'placeholder'; text: string; oldNumber?: undefined; newNumber?: undefined };

function collapseEqualRuns(lines: DiffLine[], context: number): ExtendedDiffLine[] {
  const out: ExtendedDiffLine[] = [];
  let i = 0;
  while (i < lines.length) {
    if (lines[i].op !== 'equal') {
      out.push(lines[i]);
      i++;
      continue;
    }
    let j = i;
    while (j < lines.length && lines[j].op === 'equal') j++;
    const runLen = j - i;
    const isStart = i === 0;
    const isEnd = j === lines.length;
    if (runLen <= context * 2 || (isStart && runLen <= context) || (isEnd && runLen <= context)) {
      for (let k = i; k < j; k++) out.push(lines[k]);
    } else {
      const prefix = isStart ? 0 : context;
      const suffix = isEnd ? 0 : context;
      for (let k = i; k < i + prefix; k++) out.push(lines[k]);
      const hidden = runLen - prefix - suffix;
      if (hidden > 0) {
        out.push({ op: 'placeholder', text: `${hidden} unchanged line${hidden === 1 ? '' : 's'}` });
      }
      for (let k = j - suffix; k < j; k++) out.push(lines[k]);
    }
    i = j;
  }
  return out as ExtendedDiffLine[];
}

function QuestionPrompt({
  call,
  question,
}: {
  call: ToolCallDisplay;
  question: QuestionInput;
}) {
  const isPending = call.status === 'running';
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const answeredLabels = isPending ? [] : parseAnswerLabels(call.result ?? '');

  const submit = async (labels: string[]) => {
    if (!isPending || submitting) return;
    const api = typeof window !== 'undefined' ? window.electronAPI?.ai : undefined;
    if (!api?.answerQuestion) return;
    setSubmitting(true);
    try {
      await api.answerQuestion(call.id, labels);
    } catch (err) {
      console.error('Failed to answer question:', err);
      setSubmitting(false);
    }
  };

  const toggle = (label: string) => {
    if (!question.allowMultiple) {
      void submit([label]);
      return;
    }
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  };

  return (
    <div className="space-y-2">
      <div className="rounded-md border border-ide-accent/40 bg-ide-accent/5 px-3 py-2 text-sm text-ide-text">
        {question.question}
      </div>
      <div className="flex flex-col gap-1.5">
        {question.options.map((opt) => {
          const isChecked = selected.has(opt.label);
          const isAnswered = answeredLabels.includes(opt.label);
          const showSelected = isPending ? isChecked : isAnswered;
          return (
            <button
              key={opt.label}
              type="button"
              disabled={!isPending || submitting}
              onClick={() => toggle(opt.label)}
              className={cn(
                'flex w-full items-start gap-2 rounded-md border px-3 py-2 text-left text-[12px] transition-colors',
                showSelected
                  ? 'border-ide-accent bg-ide-accent/10 text-ide-text'
                  : 'border-ide-border bg-ide-bg/40 text-ide-text',
                isPending && !submitting && 'hover:border-ide-accent/60 hover:bg-ide-hover',
                (!isPending || submitting) && 'cursor-default opacity-90',
              )}
            >
              <span
                className={cn(
                  'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px]',
                  showSelected
                    ? 'border-ide-accent bg-ide-accent text-white'
                    : 'border-ide-border text-ide-muted',
                )}
              >
                {showSelected ? '✓' : ''}
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="font-medium">{opt.label}</span>
                {opt.description && (
                  <span className="text-[11px] text-ide-muted">{opt.description}</span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      {question.allowMultiple && isPending && (
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void submit([])}
            className="rounded px-2 py-1 text-[11px] text-ide-muted hover:bg-ide-hover hover:text-ide-text disabled:opacity-50"
          >
            Skip
          </button>
          <button
            type="button"
            disabled={selected.size === 0 || submitting}
            onClick={() => void submit(Array.from(selected))}
            className="rounded bg-ide-accent px-3 py-1 text-[11px] text-white disabled:opacity-40"
          >
            {submitting ? 'Submitting…' : `Submit (${selected.size})`}
          </button>
        </div>
      )}
      {!isPending && answeredLabels.length === 0 && call.result && (
        <div className="rounded bg-ide-panel px-2 py-1 text-[11px] text-ide-muted">
          {call.result}
        </div>
      )}
    </div>
  );
}

function ToolCallBody({
  call,
  expanded,
}: {
  call: ToolCallDisplay;
  expanded: boolean;
}) {
  const result = call.result ?? '';

  if (call.name === 'ask_user_question') {
    const question = parseQuestionInput(call.input);
    if (question) {
      return <QuestionPrompt call={call} question={question} />;
    }
  }

  if (call.name === 'edit_file' && isEditFileInput(call.input)) {
    const { path, old_string = '', new_string = '' } = call.input;
    return (
      <div className="space-y-2">
        {path && (
          <div className="font-mono text-[11px] text-ide-muted">
            <span className="text-ide-text">{path}</span>
          </div>
        )}
        <DiffView oldText={old_string} newText={new_string} compact={!expanded} />
        {result && (
          <div>
            <div className="mb-0.5 text-[10px] uppercase tracking-wide text-ide-muted">
              {call.status === 'error' ? 'error' : 'result'}
            </div>
            <pre
              className={cn(
                'overflow-auto whitespace-pre-wrap break-all rounded bg-ide-panel p-2 font-mono text-[11px]',
                call.status === 'error' ? 'text-red-300' : 'text-ide-text',
                expanded ? 'max-h-[40vh]' : 'max-h-32',
              )}
            >
              {result}
            </pre>
          </div>
        )}
      </div>
    );
  }

  if (call.name === 'write_file' && call.input && typeof call.input === 'object') {
    const obj = call.input as { path?: string; content?: string };
    const newContent = obj.content ?? '';
    const prev = call.previousContent;
    const isNewFile = prev === null || prev === undefined;
    const oldContent = isNewFile ? '' : prev;
    return (
      <div className="space-y-2">
        {obj.path && (
          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span className="text-ide-text">{obj.path}</span>
            {isNewFile && (
              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-emerald-300">
                new file
              </span>
            )}
          </div>
        )}
        {prev !== undefined ? (
          <DiffView oldText={oldContent} newText={newContent} compact={!expanded} />
        ) : (
          <pre
            className={cn(
              'overflow-auto whitespace-pre-wrap break-all rounded border border-emerald-500/30 bg-emerald-500/5 p-2 font-mono text-[11px] text-ide-text',
              expanded ? 'max-h-[60vh]' : 'max-h-48',
            )}
          >
            {newContent}
          </pre>
        )}
        {result && (
          <div>
            <div className="mb-0.5 text-[10px] uppercase tracking-wide text-ide-muted">
              {call.status === 'error' ? 'error' : 'result'}
            </div>
            <pre
              className={cn(
                'overflow-auto whitespace-pre-wrap break-all rounded bg-ide-panel p-2 font-mono text-[11px]',
                call.status === 'error' ? 'text-red-300' : 'text-ide-text',
                expanded ? 'max-h-[30vh]' : 'max-h-32',
              )}
            >
              {result}
            </pre>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div>
        <div className="mb-0.5 text-[10px] uppercase tracking-wide text-ide-muted">input</div>
        <pre
          className={cn(
            'overflow-auto whitespace-pre-wrap break-all rounded bg-ide-panel p-2 font-mono text-[11px] text-ide-text',
            expanded ? 'max-h-[30vh]' : 'max-h-40',
          )}
        >
          {JSON.stringify(call.input, null, 2)}
        </pre>
      </div>
      {result && (
        <div>
          <div className="mb-0.5 text-[10px] uppercase tracking-wide text-ide-muted">
            {call.status === 'error' ? 'error' : 'result'}
          </div>
          <pre
            className={cn(
              'overflow-auto whitespace-pre-wrap break-all rounded bg-ide-panel p-2 font-mono text-[11px]',
              call.status === 'error' ? 'text-red-300' : 'text-ide-text',
              expanded ? 'max-h-[60vh]' : 'max-h-60',
            )}
          >
            {result}
          </pre>
        </div>
      )}
    </div>
  );
}

function durationLabel(call: ToolCallDisplay): string | null {
  if (!call.endedAt) return null;
  const ms = call.endedAt - call.startedAt;
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export const ToolCallView = memo(function ToolCallView({ call }: { call: ToolCallDisplay }) {
  const isQuestion = call.name === 'ask_user_question';
  const [open, setOpen] = useState(isQuestion);
  const [dialogOpen, setDialogOpen] = useState(false);
  const summary = summarizeToolInput(call.name, call.input);
  const StatusIcon = statusIcon(call.status);
  const ToolIcon = TOOL_ICONS[call.name] ?? Wrench;
  const duration = durationLabel(call);
  const isEdit = call.name === 'edit_file' && isEditFileInput(call.input);
  const editStats = isEdit
    ? diffStats(diffLines((call.input as EditFileInput).old_string ?? '', (call.input as EditFileInput).new_string ?? ''))
    : null;
  const isWrite =
    call.name === 'write_file' &&
    !!call.input &&
    typeof call.input === 'object' &&
    call.previousContent !== undefined;
  const writeStats = isWrite
    ? diffStats(
        diffLines(
          call.previousContent ?? '',
          ((call.input as { content?: string }).content) ?? '',
        ),
      )
    : null;
  const headerStats = editStats ?? writeStats;
  const isNewFile =
    call.name === 'write_file' && call.previousContent === null;

  return (
    <>
      <div
        className={cn(
          'w-full overflow-hidden rounded-md border bg-ide-bg/40 text-[11px] transition-colors',
          call.status === 'error'
            ? 'border-red-500/40'
            : call.status === 'running'
            ? 'border-ide-accent/40'
            : 'border-ide-border',
        )}
      >
        <div className="flex items-stretch">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="flex flex-1 items-center gap-1.5 px-2 py-1.5 text-left hover:bg-ide-hover/50"
          >
            <ChevronRight
              size={11}
              className={cn(
                'shrink-0 text-ide-muted transition-transform',
                open && 'rotate-90',
              )}
            />
            <ToolIcon size={12} className={cn('shrink-0', statusColor(call.status))} />
            <span className="font-mono font-medium text-ide-text">{call.name}</span>
            {summary && (
              <span className="truncate font-mono text-ide-muted">{summary}</span>
            )}
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {isNewFile && (
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-emerald-300">
                  new
                </span>
              )}
              {headerStats && (
                <span className="font-mono text-[10px]">
                  <span className="text-emerald-400">+{headerStats.additions}</span>{' '}
                  <span className="text-red-400">-{headerStats.deletions}</span>
                </span>
              )}
              {call.status === 'running' && (
                <Loader2 size={11} className="shrink-0 animate-spin text-ide-accent" />
              )}
              {call.status === 'error' && (
                <span className="text-[10px] uppercase text-red-400">error</span>
              )}
              {duration && call.status !== 'running' && (
                <span className="text-[10px] tabular-nums text-ide-muted">{duration}</span>
              )}
              <StatusIcon
                size={11}
                className={cn(
                  'shrink-0',
                  statusColor(call.status),
                  call.status === 'running' && 'animate-spin',
                )}
              />
            </div>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setDialogOpen(true);
            }}
            className="flex shrink-0 items-center justify-center border-l border-ide-border px-2 text-ide-muted hover:bg-ide-hover hover:text-ide-text"
            title="Open full view"
            aria-label="Open full view"
          >
            <Maximize2 size={11} />
          </button>
        </div>
        {open && (
          <div className="border-t border-ide-border bg-ide-bg/70 p-2">
            <ToolCallBody call={call} expanded={false} />
          </div>
        )}
      </div>
      {dialogOpen && (
        <ToolCallDialog call={call} onClose={() => setDialogOpen(false)} />
      )}
    </>
  );
});

function ToolCallDialog({
  call,
  onClose,
}: {
  call: ToolCallDisplay;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  const ToolIcon = TOOL_ICONS[call.name] ?? Wrench;
  const summary = summarizeToolInput(call.name, call.input);
  const duration = durationLabel(call);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-6"
      onClick={onClose}
    >
      <div
        className="flex h-full max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-ide-border bg-ide-panel shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-ide-border bg-ide-bg px-4 py-3">
          <ToolIcon size={16} className={cn('shrink-0', statusColor(call.status))} />
          <span className="font-mono text-sm font-semibold text-ide-text">{call.name}</span>
          {summary && (
            <span className="truncate font-mono text-xs text-ide-muted">{summary}</span>
          )}
          <div className="ml-auto flex items-center gap-3 text-[11px]">
            {call.status === 'running' && (
              <span className="flex items-center gap-1 text-ide-accent">
                <Loader2 size={11} className="animate-spin" /> running
              </span>
            )}
            {call.status === 'error' && (
              <span className="uppercase text-red-400">error</span>
            )}
            {duration && (
              <span className="tabular-nums text-ide-muted">{duration}</span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 text-ide-muted hover:bg-ide-hover hover:text-ide-text"
              aria-label="Close"
            >
              <X size={14} />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-auto p-4">
          <ToolCallBody call={call} expanded />
        </div>
      </div>
    </div>,
    document.body,
  );
}

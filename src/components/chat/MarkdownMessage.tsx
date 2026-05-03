'use client';

import { Fragment, memo, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn, getLanguageFromFilename } from '@/lib/utils';
import { useFileStore } from '@/stores/fileStore';
import { useEditorStore } from '@/stores/editorStore';
import { CodeBlock } from './CodeBlock';

interface MarkdownMessageProps {
  content: string;
  className?: string;
}

function basename(p: string): string {
  const parts = p.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts[parts.length - 1] ?? p;
}

function resolveFileMention(text: string, fileIndex: string[], rootPath: string | null): string | null {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 200) return null;
  if (/\s/.test(trimmed)) return null;
  if (!/[./\\]/.test(trimmed) && !trimmed.includes('.')) return null;
  if (!fileIndex.length) return null;

  const norm = trimmed.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  if (!norm) return null;

  const indexNorm = fileIndex.map((p) => ({ raw: p, norm: p.replace(/\\/g, '/') }));

  if (rootPath) {
    const root = rootPath.replace(/\\/g, '/').replace(/\/+$/, '');
    const candidate = `${root}/${norm}`;
    const exact = indexNorm.find((f) => f.norm === candidate);
    if (exact) return exact.raw;
  }

  const suffixMatches = indexNorm.filter((f) => f.norm.endsWith(`/${norm}`));
  if (suffixMatches.length === 1) return suffixMatches[0].raw;

  if (!norm.includes('/')) {
    const baseMatches = indexNorm.filter((f) => basename(f.norm) === norm);
    if (baseMatches.length === 1) return baseMatches[0].raw;
  }

  return null;
}

interface FileChipProps {
  path: string;
  label: string;
  onOpen: (path: string) => void;
}

function FileChip({ path, label, onOpen }: FileChipProps) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        onOpen(path);
      }}
      className="rounded-md border border-ide-border bg-ide-panel px-1.5 py-0.5 font-mono text-[0.85em] text-ide-accent cursor-pointer hover:bg-ide-hover hover:underline underline-offset-2 align-baseline"
      title={`Open ${path}`}
    >
      {label}
    </button>
  );
}

function linkifyText(
  text: string,
  fileIndex: string[],
  rootPath: string | null,
  onOpen: (path: string) => void,
  keyPrefix: string,
): ReactNode {
  if (!text || !fileIndex.length) return text;
  const regex = /[A-Za-z0-9_.][\w./\\-]*/g;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let chipIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const candidate = match[0];
    const start = match.index;
    const cleaned = candidate.replace(/[.\-]+$/, '');
    if (!cleaned) continue;
    const resolved = resolveFileMention(cleaned, fileIndex, rootPath);
    if (!resolved) continue;
    if (start > lastIndex) parts.push(text.slice(lastIndex, start));
    parts.push(
      <FileChip key={`${keyPrefix}-${chipIndex++}`} path={resolved} label={cleaned} onOpen={onOpen} />,
    );
    const trailing = candidate.slice(cleaned.length);
    if (trailing) parts.push(trailing);
    lastIndex = start + candidate.length;
  }
  if (parts.length === 0) return text;
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return <>{parts}</>;
}

function linkifyChildren(
  children: ReactNode,
  fileIndex: string[],
  rootPath: string | null,
  onOpen: (path: string) => void,
  keyPrefix = 'lx',
): ReactNode {
  if (typeof children === 'string') {
    return linkifyText(children, fileIndex, rootPath, onOpen, keyPrefix);
  }
  if (Array.isArray(children)) {
    return children.map((child, i) =>
      typeof child === 'string' ? (
        <Fragment key={`${keyPrefix}-s-${i}`}>
          {linkifyText(child, fileIndex, rootPath, onOpen, `${keyPrefix}-${i}`)}
        </Fragment>
      ) : (
        child
      ),
    );
  }
  return children;
}

export const MarkdownMessage = memo(function MarkdownMessage({ content, className }: MarkdownMessageProps) {
  const fileIndex = useFileStore((s) => s.fileIndex);
  const rootPath = useFileStore((s) => s.rootPath);
  const openFile = useEditorStore((s) => s.openFile);

  const handleOpen = (path: string) => {
    const name = basename(path);
    void openFile(path, name, getLanguageFromFilename(name));
  };

  const lx = (children: ReactNode, keyPrefix: string) =>
    linkifyChildren(children, fileIndex, rootPath, handleOpen, keyPrefix);

  return (
    <div className={cn('chat-md break-words', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => (
            <p className="mb-3 last:mb-0 whitespace-pre-wrap leading-relaxed">{lx(children, 'p')}</p>
          ),
          h1: ({ children }) => (
            <h1 className="mb-3 mt-5 first:mt-0 text-2xl font-bold tracking-tight">{lx(children, 'h1')}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="mb-3 mt-5 first:mt-0 text-xl font-bold tracking-tight">{lx(children, 'h2')}</h2>
          ),
          h3: ({ children }) => (
            <h3 className="mb-2 mt-4 first:mt-0 text-base font-semibold">{lx(children, 'h3')}</h3>
          ),
          h4: ({ children }) => (
            <h4 className="mb-2 mt-3 first:mt-0 text-[15px] font-semibold">{lx(children, 'h4')}</h4>
          ),
          ul: ({ children }) => <ul className="mb-3 last:mb-0 ml-6 list-disc space-y-1.5 marker:text-ide-muted">{children}</ul>,
          ol: ({ children }) => <ol className="mb-3 last:mb-0 ml-6 list-decimal space-y-1.5 marker:text-ide-muted">{children}</ol>,
          li: ({ children }) => <li className="leading-relaxed pl-1">{lx(children, 'li')}</li>,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer noopener"
              className="text-ide-accent underline underline-offset-2 hover:opacity-80"
            >
              {children}
            </a>
          ),
          blockquote: ({ children }) => (
            <blockquote className="mb-2 border-l-2 border-ide-border pl-3 text-ide-muted">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-3 border-ide-border" />,
          strong: ({ children }) => <strong className="font-semibold">{lx(children, 'strong')}</strong>,
          em: ({ children }) => <em className="italic">{lx(children, 'em')}</em>,
          code: ({ inline, className: codeClass, children, ...props }: any) => {
            if (inline) {
              const raw = Array.isArray(children)
                ? children.map((c) => (typeof c === 'string' ? c : '')).join('')
                : typeof children === 'string'
                ? children
                : '';
              const resolved = raw ? resolveFileMention(raw, fileIndex, rootPath) : null;
              const baseClass =
                'rounded-md border border-ide-border bg-ide-panel px-1.5 py-0.5 font-mono text-[0.85em] text-ide-text';
              if (resolved) {
                return <FileChip path={resolved} label={raw} onOpen={handleOpen} />;
              }
              return (
                <code className={baseClass} {...props}>
                  {children}
                </code>
              );
            }
            return (
              <code className={cn('font-mono text-[0.9em]', codeClass)} {...props}>
                {children}
              </code>
            );
          },
          pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
          table: ({ children }) => (
            <div className="mb-2 overflow-x-auto">
              <table className="border-collapse text-[0.95em]">{children}</table>
            </div>
          ),
          thead: ({ children }) => <thead className="bg-black/20">{children}</thead>,
          th: ({ children }) => (
            <th className="border border-ide-border px-2 py-1 text-left font-semibold">{children}</th>
          ),
          td: ({ children }) => <td className="border border-ide-border px-2 py-1">{lx(children, 'td')}</td>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});

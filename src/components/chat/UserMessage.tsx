'use client';

import { Fragment, memo } from 'react';
import { FileText } from 'lucide-react';
import { useFileStore } from '@/stores/fileStore';
import { useEditorStore } from '@/stores/editorStore';
import { getLanguageFromFilename } from '@/lib/utils';

interface UserMessageProps {
  content: string;
}

const MENTION_RE = /(^|\s)@([^\s@]+)/g;

function basename(p: string): string {
  const parts = p.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts[parts.length - 1] ?? p;
}

function joinRootAndRel(root: string, rel: string): string {
  const sep = root.includes('\\') && !root.includes('/') ? '\\' : '/';
  const cleanRoot = root.replace(/[\\/]+$/, '');
  const cleanRel = rel.replace(/^[\\/]+/, '');
  return `${cleanRoot}${sep}${cleanRel}`;
}

export const UserMessage = memo(function UserMessage({ content }: UserMessageProps) {
  const fileIndex = useFileStore((s) => s.fileIndex);
  const rootPath = useFileStore((s) => s.rootPath);
  const openFile = useEditorStore((s) => s.openFile);
  const requestReveal = useEditorStore((s) => s.requestReveal);

  const segments: Array<
    | { kind: 'text'; value: string }
    | { kind: 'mention'; path: string; lineStart?: number; lineEnd?: number; raw: string }
  > = [];

  let cursor = 0;
  for (const m of content.matchAll(MENTION_RE)) {
    const matchStart = m.index ?? 0;
    const lead = m[1];
    const token = m[2];
    const tokenStart = matchStart + lead.length;
    const tokenEnd = tokenStart + 1 + token.length;

    const anchorMatch = token.match(/^(.+?)#L(\d+)(?:-(\d+))?$/);
    const path = anchorMatch ? anchorMatch[1] : token;
    const lineStart = anchorMatch ? parseInt(anchorMatch[2], 10) : undefined;
    const lineEnd = anchorMatch
      ? anchorMatch[3]
        ? parseInt(anchorMatch[3], 10)
        : lineStart
      : undefined;

    if (!fileIndex.includes(path)) continue;

    if (matchStart + lead.length > cursor) {
      segments.push({ kind: 'text', value: content.slice(cursor, matchStart + lead.length) });
    }
    segments.push({
      kind: 'mention',
      path,
      lineStart,
      lineEnd,
      raw: content.slice(tokenStart, tokenEnd),
    });
    cursor = tokenEnd;
  }
  if (cursor < content.length) {
    segments.push({ kind: 'text', value: content.slice(cursor) });
  }
  if (segments.length === 0) {
    segments.push({ kind: 'text', value: content });
  }

  const handleClick = async (path: string, lineStart?: number, lineEnd?: number) => {
    if (!rootPath) return;
    const abs = joinRootAndRel(rootPath, path);
    const name = basename(path);
    await openFile(abs, name, getLanguageFromFilename(name));
    if (lineStart !== undefined && lineEnd !== undefined) {
      requestReveal(abs, lineStart, lineEnd);
    }
  };

  return (
    <span className="whitespace-pre-wrap">
      {segments.map((seg, i) => {
        if (seg.kind === 'text') {
          return <Fragment key={i}>{seg.value}</Fragment>;
        }
        const label = basename(seg.path);
        const range =
          seg.lineStart !== undefined && seg.lineEnd !== undefined
            ? seg.lineStart === seg.lineEnd
              ? `L${seg.lineStart}`
              : `L${seg.lineStart}-${seg.lineEnd}`
            : '';
        return (
          <button
            key={i}
            type="button"
            onClick={() => void handleClick(seg.path, seg.lineStart, seg.lineEnd)}
            title={`Open ${seg.path}${range ? `#${range}` : ''}`}
            className="mx-0.5 inline-flex items-center gap-1 rounded-md border border-sky-400/30 bg-sky-500/15 px-1.5 py-[1px] align-middle font-mono text-[0.9em] text-sky-200 shadow-[0_0_0_1px_rgba(56,189,248,0.08)] transition-colors hover:border-sky-400/60 hover:bg-sky-500/25 hover:text-sky-100"
          >
            <FileText size={11} className="shrink-0 text-sky-400/90" />
            <span className="text-sky-100">{label}</span>
            {range && <span className="text-sky-300/70">{range}</span>}
          </button>
        );
      })}
    </span>
  );
});

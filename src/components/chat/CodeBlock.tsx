'use client';

import { Check, Copy } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { cn } from '@/lib/utils';

interface CodeBlockProps {
  children: ReactNode;
  className?: string;
}

function extractText(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string') return node;
  if (typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (typeof node === 'object' && 'props' in node) {
    return extractText((node as { props: { children?: ReactNode } }).props.children);
  }
  return '';
}

function getLanguage(node: ReactNode): string | null {
  if (!node || typeof node !== 'object' || !('props' in node)) return null;
  const className = (node as { props: { className?: string } }).props.className ?? '';
  const match = /language-([\w+-]+)/.exec(className);
  return match ? match[1] : null;
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function CopyButton({
  text,
  className,
  label = 'Copy',
  size = 11,
}: {
  text: string;
  className?: string;
  label?: string;
  size?: number;
}) {
  const [copied, setCopied] = useState(false);
  const handleClick = async () => {
    const ok = await copyToClipboard(text);
    if (!ok) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };
  return (
    <button
      type="button"
      onClick={handleClick}
      title={copied ? 'Copied' : label}
      aria-label={copied ? 'Copied' : label}
      className={cn(
        'inline-flex items-center gap-1 rounded border border-ide-border bg-ide-panel/90 px-1.5 py-0.5 font-sans text-[10px] text-ide-muted hover:bg-ide-hover hover:text-ide-text',
        className,
      )}
    >
      {copied ? <Check size={size} className="text-emerald-400" /> : <Copy size={size} />}
    </button>
  );
}

export function CodeBlock({ children, className }: CodeBlockProps) {
  const text = extractText(children).replace(/\n$/, '');
  const language = getLanguage(children);
  const lines = text.split('\n');

  return (
    <div
      className={cn(
        'group/codeblock relative mb-2 last:mb-0 overflow-hidden rounded-md border border-ide-border bg-black/40',
        className,
      )}
    >
      {(language || lines.length > 1) && (
        <div className="flex items-center justify-between border-b border-ide-border bg-ide-panel/60 px-2 py-1">
          <span className="font-mono text-[10px] uppercase tracking-wide text-ide-muted">
            {language ?? 'code'}
          </span>
          <CopyButton text={text} label="Copy all" />
        </div>
      )}
      <div className="overflow-x-auto p-2 font-mono text-[0.9em] leading-relaxed">
        {lines.map((line, i) => (
          <div
            key={i}
            className="group/line relative flex items-start gap-2 rounded px-1 py-0.5 hover:bg-ide-hover/40"
          >
            <span className="w-6 shrink-0 select-none pr-1 text-right text-[10px] tabular-nums text-ide-muted/60">
              {i + 1}
            </span>
            <pre className="flex-1 whitespace-pre text-ide-text">
              {line.length === 0 ? ' ' : line}
            </pre>
            <CopyButton
              text={line}
              label="Copy line"
              className="invisible absolute right-1 top-1/2 -translate-y-1/2 group-hover/line:visible"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

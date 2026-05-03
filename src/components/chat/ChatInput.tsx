'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { cn, getLanguageFromFilename } from '@/lib/utils';
import { useFileStore } from '@/stores/fileStore';
import { useEditorStore } from '@/stores/editorStore';

const MENTION_RE = /(^|\s)@([^\s@]+)/g;

interface Segment {
  kind: 'text' | 'mention';
  text: string;
  path?: string;
  range?: string;
  lineStart?: number;
  lineEnd?: number;
}

function parseSegments(text: string, fileIndex: string[]): Segment[] {
  const out: Segment[] = [];
  let cursor = 0;
  for (const m of text.matchAll(MENTION_RE)) {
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
    const range = anchorMatch
      ? anchorMatch[3]
        ? `L${anchorMatch[2]}-${anchorMatch[3]}`
        : `L${anchorMatch[2]}`
      : undefined;

    if (!fileIndex.includes(path)) continue;

    if (tokenStart > cursor) {
      out.push({ kind: 'text', text: text.slice(cursor, tokenStart) });
    }
    out.push({
      kind: 'mention',
      text: text.slice(tokenStart, tokenEnd),
      path,
      range,
      lineStart,
      lineEnd,
    });
    cursor = tokenEnd;
  }
  if (cursor < text.length) {
    out.push({ kind: 'text', text: text.slice(cursor) });
  }
  return out;
}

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

const FILE_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';

function buildDom(root: HTMLElement, segments: Segment[]): void {
  while (root.firstChild) root.removeChild(root.firstChild);
  for (const seg of segments) {
    if (seg.kind === 'text') {
      const parts = seg.text.split('\n');
      parts.forEach((p, i) => {
        if (p.length) root.appendChild(document.createTextNode(p));
        if (i < parts.length - 1) root.appendChild(document.createElement('br'));
      });
    } else {
      const chip = document.createElement('span');
      chip.contentEditable = 'false';
      chip.dataset.mention = '1';
      chip.dataset.text = seg.text;
      if (seg.path) chip.dataset.path = seg.path;
      if (seg.lineStart !== undefined) chip.dataset.lineStart = String(seg.lineStart);
      if (seg.lineEnd !== undefined) chip.dataset.lineEnd = String(seg.lineEnd);
      chip.className =
        'mx-0.5 inline-flex cursor-pointer items-center gap-1 rounded-md border border-sky-400/30 bg-sky-500/15 px-1.5 py-[1px] align-middle font-mono text-[0.9em] text-sky-200 shadow-[0_0_0_1px_rgba(56,189,248,0.08)] transition-colors hover:border-sky-400/60 hover:bg-sky-500/25 select-none';
      chip.title = `Open ${seg.text}`;

      const icon = document.createElement('span');
      icon.className = 'inline-flex shrink-0 text-sky-400/90';
      icon.innerHTML = FILE_ICON_SVG;

      const name = document.createElement('span');
      name.className = 'text-sky-100';
      name.textContent = seg.path ? basename(seg.path) : seg.text;

      chip.appendChild(icon);
      chip.appendChild(name);

      if (seg.range) {
        const rangeEl = document.createElement('span');
        rangeEl.className = 'text-sky-300/70';
        rangeEl.textContent = seg.range;
        chip.appendChild(rangeEl);
      }

      root.appendChild(chip);
    }
  }
}

function readPlainText(root: HTMLElement): string {
  let out = '';
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.nodeValue ?? '';
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (el.dataset && el.dataset.mention === '1') {
        out += el.dataset.text ?? el.textContent ?? '';
        return;
      }
      if (el.tagName === 'BR') {
        out += '\n';
        return;
      }
      for (const child of Array.from(el.childNodes)) walk(child);
    }
  };
  for (const child of Array.from(root.childNodes)) walk(child);
  return out;
}

function lengthOfNode(node: Node): number {
  if (node.nodeType === Node.TEXT_NODE) return (node.nodeValue ?? '').length;
  if (node.nodeType !== Node.ELEMENT_NODE) return 0;
  const el = node as HTMLElement;
  if (el.dataset && el.dataset.mention === '1') return (el.dataset.text ?? '').length;
  if (el.tagName === 'BR') return 1;
  let total = 0;
  for (const child of Array.from(el.childNodes)) total += lengthOfNode(child);
  return total;
}

function getCaretOffset(root: HTMLElement): number {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return 0;
  const range = sel.getRangeAt(0);
  let endContainer = range.endContainer;
  let endOffset = range.endOffset;
  if (!root.contains(endContainer) && endContainer !== root) return 0;

  let offset = 0;

  const accumulateBefore = (parent: Node, childIndex: number) => {
    let i = 0;
    for (const child of Array.from(parent.childNodes)) {
      if (i >= childIndex) break;
      offset += lengthOfNode(child);
      i++;
    }
  };

  if (endContainer.nodeType === Node.TEXT_NODE) {
    let parent = endContainer.parentNode;
    while (parent && parent !== root) {
      const grandparent = parent.parentNode;
      if (!grandparent) break;
      const idx = Array.prototype.indexOf.call(grandparent.childNodes, parent);
      accumulateBefore(grandparent, idx);
      parent = grandparent;
    }
    const directParent = endContainer.parentNode!;
    const idx = Array.prototype.indexOf.call(directParent.childNodes, endContainer);
    accumulateBefore(directParent, idx);
    offset += endOffset;
    return offset;
  }

  let container: Node = endContainer;
  let childIndex = endOffset;
  while (container !== root) {
    accumulateBefore(container, childIndex);
    const parent = container.parentNode;
    if (!parent) break;
    childIndex = Array.prototype.indexOf.call(parent.childNodes, container);
    container = parent;
  }
  accumulateBefore(root, childIndex);
  return offset;
}

function setCaretOffset(root: HTMLElement, target: number): void {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  let remaining = target;
  let placed = false;

  const place = (node: Node, parent: Node, indexInParent: number): void => {
    if (placed) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const len = (node.nodeValue ?? '').length;
      if (remaining <= len) {
        range.setStart(node, remaining);
        range.setEnd(node, remaining);
        placed = true;
        return;
      }
      remaining -= len;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    if (el.dataset && el.dataset.mention === '1') {
      const len = (el.dataset.text ?? '').length;
      if (remaining < len) {
        range.setStart(parent, indexInParent);
        range.setEnd(parent, indexInParent);
        placed = true;
        return;
      }
      if (remaining === len) {
        range.setStart(parent, indexInParent + 1);
        range.setEnd(parent, indexInParent + 1);
        placed = true;
        return;
      }
      remaining -= len;
      return;
    }
    if (el.tagName === 'BR') {
      if (remaining === 0) {
        range.setStart(parent, indexInParent);
        range.setEnd(parent, indexInParent);
        placed = true;
        return;
      }
      remaining -= 1;
      return;
    }
    const children = Array.from(el.childNodes);
    children.forEach((child, idx) => place(child, el, idx));
  };

  const children = Array.from(root.childNodes);
  children.forEach((child, idx) => place(child, root, idx));

  if (!placed) {
    range.selectNodeContents(root);
    range.collapse(false);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

interface ChatInputProps {
  value: string;
  onChange: (value: string, caret: number) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  placeholder?: string;
  disabled?: boolean;
  fileIndex: string[];
  className?: string;
  style?: React.CSSProperties;
}

export interface ChatInputHandle {
  focus(): void;
  blur(): void;
  setCaret(offset: number): void;
  getElement(): HTMLDivElement | null;
}

export const ChatInput = forwardRef<ChatInputHandle, ChatInputProps>(function ChatInput(
  { value, onChange, onKeyDown, onFocus, onBlur, placeholder, disabled, fileIndex, className, style },
  ref,
) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const lastValueRef = useRef<string>('');
  const lastFileIndexRef = useRef<string[]>([]);
  const rootPath = useFileStore((s) => s.rootPath);
  const openFile = useEditorStore((s) => s.openFile);
  const requestReveal = useEditorStore((s) => s.requestReveal);

  useImperativeHandle(ref, () => ({
    focus: () => elRef.current?.focus(),
    blur: () => elRef.current?.blur(),
    setCaret: (offset: number) => {
      const el = elRef.current;
      if (!el) return;
      el.focus();
      setCaretOffset(el, offset);
    },
    getElement: () => elRef.current,
  }));

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const current = readPlainText(el);
    const valueChanged = current !== value;
    const fileIndexChanged = lastFileIndexRef.current !== fileIndex;
    const valueExternallyChanged = value !== lastValueRef.current;
    if (!valueChanged && !fileIndexChanged && !valueExternallyChanged) return;

    const isFocused = document.activeElement === el;
    let savedCaret: number | null = null;
    if (isFocused) savedCaret = getCaretOffset(el);

    buildDom(el, parseSegments(value, fileIndex));

    if (isFocused) {
      const target = savedCaret !== null ? Math.min(savedCaret, value.length) : value.length;
      setCaretOffset(el, target);
    }
    lastValueRef.current = value;
    lastFileIndexRef.current = fileIndex;
  }, [value, fileIndex]);

  const emitChange = (el: HTMLDivElement) => {
    const text = readPlainText(el);
    const caret = getCaretOffset(el);
    lastValueRef.current = text;
    onChange(text, caret);
  };

  const handleInput = (e: React.FormEvent<HTMLDivElement>) => {
    emitChange(e.currentTarget);
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLDivElement>) => {
    emitChange(e.currentTarget);
  };

  const findChip = (target: EventTarget | null): HTMLElement | null => {
    let node = target as HTMLElement | null;
    const root = elRef.current;
    while (node && node !== root) {
      if (node.dataset && node.dataset.mention === '1') return node;
      node = node.parentElement;
    }
    return null;
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const chip = findChip(e.target);
    if (!chip || !rootPath) return;
    e.preventDefault();
    e.stopPropagation();
    const rel = chip.dataset.path;
    if (!rel) return;
    const lineStart = chip.dataset.lineStart ? parseInt(chip.dataset.lineStart, 10) : undefined;
    const lineEnd = chip.dataset.lineEnd ? parseInt(chip.dataset.lineEnd, 10) : undefined;
    const abs = joinRootAndRel(rootPath, rel);
    const name = basename(rel);
    void openFile(abs, name, getLanguageFromFilename(name)).then(() => {
      if (lineStart !== undefined && lineEnd !== undefined) {
        requestReveal(abs, lineStart, lineEnd);
      }
    });
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (findChip(e.target)) return;
    emitChange(e.currentTarget);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
  };

  return (
    <div className="relative flex-1">
      {!value && placeholder && (
        <span className="pointer-events-none absolute left-0 top-0 select-none text-xs text-ide-muted">
          {placeholder}
        </span>
      )}
      <div
        ref={elRef}
        contentEditable={!disabled}
        suppressContentEditableWarning
        onInput={handleInput}
        onKeyDown={onKeyDown}
        onKeyUp={handleKeyUp}
        onMouseDown={handleMouseDown}
        onClick={handleClick}
        onFocus={onFocus}
        onBlur={onBlur}
        onPaste={handlePaste}
        role="textbox"
        aria-multiline="true"
        spellCheck={false}
        className={cn(
          'min-h-[1.25rem] max-h-60 overflow-y-auto whitespace-pre-wrap break-words bg-transparent text-xs text-ide-text outline-none',
          className,
        )}
        style={style}
      />
    </div>
  );
});

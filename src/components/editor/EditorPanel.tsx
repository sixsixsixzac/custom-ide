'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { MessageSquarePlus } from 'lucide-react';
import type { editor } from 'monaco-editor';
import { useEditorStore } from '@/stores/editorStore';
import { useChatStore } from '@/stores/chatStore';
import { useFileStore } from '@/stores/fileStore';
import { Tabs } from './Tabs';

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-ide-muted text-xs">
      Loading editor…
    </div>
  ),
});

export function EditorPanel() {
  const activeTab = useEditorStore((s) => s.tabs.find((t) => t.id === s.activeTabId));
  const updateContent = useEditorStore((s) => s.updateContent);
  const saveActive = useEditorStore((s) => s.saveActive);
  const pendingReveal = useEditorStore((s) => s.pendingReveal);
  const clearPendingReveal = useEditorStore((s) => s.clearPendingReveal);
  const setPendingInput = useChatStore((s) => s.setPendingInput);
  const rootPath = useFileStore((s) => s.rootPath);

  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [tooltip, setTooltip] = useState<{
    top: number;
    left: number;
    text: string;
    startLine: number;
    startCol: number;
    endLine: number;
    endCol: number;
  } | null>(null);

  useEffect(() => {
    setTooltip(null);
  }, [activeTab?.id]);

  useEffect(() => {
    if (!pendingReveal || !activeTab || pendingReveal.tabId !== activeTab.id) return;
    const ed = editorRef.current;
    if (!ed) return;
    const { lineStart, lineEnd } = pendingReveal;
    const model = ed.getModel();
    const maxCol = model ? model.getLineMaxColumn(lineEnd) : 1;
    ed.setSelection({
      startLineNumber: lineStart,
      startColumn: 1,
      endLineNumber: lineEnd,
      endColumn: maxCol,
    });
    ed.revealLineInCenter(lineStart);
    ed.focus();
    clearPendingReveal();
  }, [pendingReveal, activeTab, clearPendingReveal]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveActive();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [saveActive]);

  const toRelPath = (absPath: string): string => {
    if (!rootPath) return absPath;
    const normRoot = rootPath.replace(/\\/g, '/').replace(/\/+$/, '');
    const normPath = absPath.replace(/\\/g, '/');
    if (normPath.startsWith(normRoot + '/')) return normPath.slice(normRoot.length + 1);
    return normPath;
  };

  const sendSelectionToChat = () => {
    if (!tooltip || !activeTab) return;
    const rel = toRelPath(activeTab.path);
    const anchor =
      tooltip.startLine === tooltip.endLine
        ? `#L${tooltip.startLine}`
        : `#L${tooltip.startLine}-${tooltip.endLine}`;
    setPendingInput(`@${rel}${anchor} `);
    setTooltip(null);
  };

  const handleEditorMount = (ed: editor.IStandaloneCodeEditor) => {
    editorRef.current = ed;
    ed.onDidChangeCursorSelection((e) => {
      const sel = e.selection;
      if (sel.isEmpty()) {
        setTooltip(null);
        return;
      }
      const model = ed.getModel();
      if (!model) return;
      const text = model.getValueInRange(sel);
      if (!text.trim()) {
        setTooltip(null);
        return;
      }
      const endPos = { lineNumber: sel.endLineNumber, column: sel.endColumn };
      const coords = ed.getScrolledVisiblePosition(endPos);
      const editorDom = ed.getDomNode();
      const containerDom = containerRef.current;
      if (!coords || !editorDom || !containerDom) return;
      const editorRect = editorDom.getBoundingClientRect();
      const containerRect = containerDom.getBoundingClientRect();
      const top = editorRect.top - containerRect.top + coords.top + 22;
      const left = editorRect.left - containerRect.left + coords.left + 6;
      setTooltip({
        top,
        left,
        text,
        startLine: sel.startLineNumber,
        startCol: sel.startColumn,
        endLine: sel.endLineNumber,
        endCol: sel.endColumn,
      });
    });
    ed.onDidScrollChange(() => {
      const sel = ed.getSelection();
      if (!sel || sel.isEmpty()) return;
      const endPos = { lineNumber: sel.endLineNumber, column: sel.endColumn };
      const coords = ed.getScrolledVisiblePosition(endPos);
      const editorDom = ed.getDomNode();
      const containerDom = containerRef.current;
      if (!coords || !editorDom || !containerDom) return;
      const editorRect = editorDom.getBoundingClientRect();
      const containerRect = containerDom.getBoundingClientRect();
      setTooltip((prev) =>
        prev
          ? {
              ...prev,
              top: editorRect.top - containerRect.top + coords.top + 22,
              left: editorRect.left - containerRect.left + coords.left + 6,
            }
          : prev,
      );
    });
    ed.onDidBlurEditorWidget(() => {
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex-shrink-0">
        <Tabs />
      </div>
      <div ref={containerRef} className="relative min-h-0 flex-1">
        {activeTab ? (
          <MonacoEditor
            height="100%"
            theme="vs-dark"
            path={activeTab.path}
            language={activeTab.language}
            value={activeTab.content}
            onMount={handleEditorMount}
            beforeMount={(monaco) => {
              const tsDefaults = monaco.languages.typescript.typescriptDefaults;
              const jsDefaults = monaco.languages.typescript.javascriptDefaults;
              const diagOpts = {
                noSemanticValidation: true,
                noSyntaxValidation: false,
                noSuggestionDiagnostics: true,
              };
              tsDefaults.setDiagnosticsOptions(diagOpts);
              jsDefaults.setDiagnosticsOptions(diagOpts);
              const compilerOpts = {
                target: monaco.languages.typescript.ScriptTarget.Latest,
                allowNonTsExtensions: true,
                moduleResolution:
                  monaco.languages.typescript.ModuleResolutionKind.NodeJs,
                module: monaco.languages.typescript.ModuleKind.ESNext,
                jsx: monaco.languages.typescript.JsxEmit.Preserve,
                allowJs: true,
                esModuleInterop: true,
                allowSyntheticDefaultImports: true,
              };
              tsDefaults.setCompilerOptions(compilerOpts);
              jsDefaults.setCompilerOptions(compilerOpts);
            }}
            onChange={(value) => updateContent(activeTab.id, value ?? '')}
            options={{
              fontSize: 13,
              minimap: { enabled: true },
              scrollBeyondLastLine: false,
              fontFamily: 'Consolas, Menlo, Monaco, monospace',
              automaticLayout: true,
              tabSize: 2,
              wordWrap: 'on',
            }}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-ide-muted text-sm">
            No file open. Select a file from the explorer.
          </div>
        )}
        {tooltip && activeTab && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              sendSelectionToChat();
            }}
            style={{ top: tooltip.top, left: tooltip.left }}
            className="absolute z-30 flex items-center gap-1 rounded-md border border-ide-border bg-ide-panel px-2 py-1 text-[11px] text-ide-text shadow-lg hover:bg-ide-hover hover:text-white"
            title={`Add ${activeTab.name}:${tooltip.startLine}:${tooltip.startCol} to chat`}
          >
            <MessageSquarePlus size={12} className="text-ide-accent" />
            <span>Add to chat</span>
            <span className="text-ide-muted">
              {activeTab.name}:{tooltip.startLine}:{tooltip.startCol}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

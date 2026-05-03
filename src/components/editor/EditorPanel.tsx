'use client';

import { useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useEditorStore } from '@/stores/editorStore';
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

  return (
    <div className="flex h-full flex-col">
      <Tabs />
      <div className="flex-1">
        {activeTab ? (
          <MonacoEditor
            height="100%"
            theme="vs-dark"
            path={activeTab.path}
            language={activeTab.language}
            value={activeTab.content}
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
      </div>
    </div>
  );
}

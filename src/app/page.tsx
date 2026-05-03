'use client';

import { useState, useEffect } from 'react';
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { Header } from '@/components/layout/Header';
import { StatusBar } from '@/components/layout/StatusBar';
import { ActivityBar } from '@/components/layout/ActivityBar';
import { FileTree } from '@/components/file-tree/FileTree';
import { EditorPanel } from '@/components/editor/EditorPanel';
import { Terminal } from '@/components/terminal/Terminal';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { GitPanel } from '@/components/git/GitPanel';
import { SettingsModal } from '@/components/settings/SettingsModal';
import { useSettingsStore } from '@/stores/settingsStore';
import { applyTheme } from '@/lib/themes';

console.log('🏠 [NEXT.JS] Page component initializing...');

export default function HomePage() {
  console.log('🖼️ [NEXT.JS] HomePage component rendering...');
  const [activeView, setActiveView] = useState<string>('files');
  const sidebarWidth = useSettingsStore((s) => s.ui.sidebarWidth);
  const theme = useSettingsStore((s) => s.ui.theme);
  const showFileTree = useSettingsStore((s) => s.ui.showFileTree);
  const showChatPanel = useSettingsStore((s) => s.ui.showChatPanel);
  const showTerminal = useSettingsStore((s) => s.ui.showTerminal);
  const setUI = useSettingsStore((s) => s.setUI);
  const hydrate = useSettingsStore((s) => s.hydrate);

  useEffect(() => {
    console.log('💾 [NEXT.JS] Settings hydration effect triggered...');
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    console.log('🎨 [NEXT.JS] Theme changed to:', theme);
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    console.log('⌨️ [NEXT.JS] Setting up keyboard shortcuts...');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === 'b') {
        e.preventDefault();
        console.log('🔄 [NEXT.JS] Toggle file tree (Ctrl+B)');
        setUI({ showFileTree: !showFileTree });
      }
      if (e.ctrlKey && e.key === '`') {
        e.preventDefault();
        console.log('🔄 [NEXT.JS] Toggle terminal (Ctrl+`)');
        setUI({ showTerminal: !showTerminal });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      console.log('🧹 [NEXT.JS] Cleaning up keyboard shortcuts...');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showFileTree, showTerminal, setUI]);

  return (
    <div className="flex h-screen w-screen flex-col bg-ide-bg text-ide-text">
      <Header onToggleTerminal={() => setUI({ showTerminal: !showTerminal })} />

      <div className="flex flex-1 overflow-hidden">
        <ActivityBar 
          active={activeView} 
          onChange={setActiveView} 
          onToggleChat={() => setUI({ showChatPanel: !showChatPanel })}
          onToggleFiles={() => setUI({ showFileTree: !showFileTree })}
          onToggleTerminal={() => setUI({ showTerminal: !showTerminal })}
          showChatPanel={showChatPanel} 
          showFileTree={showFileTree}
          showTerminal={showTerminal}
        />

        <PanelGroup direction="horizontal" autoSaveId="root-horizontal" className="flex-1">
          {showFileTree && (
            <Panel id="sidebar" order={1} defaultSize={sidebarWidth} minSize={15} maxSize={50} className="bg-ide-sidebar">
              {activeView === 'files' && <FileTree />}
              {activeView === 'git' && <GitPanel />}
              {!['files', 'git'].includes(activeView) && (
                <div className="flex h-full items-center justify-center p-4 text-center text-xs text-ide-muted">
                  {activeView} view — coming soon
                </div>
              )}
            </Panel>
          )}

          {showFileTree && <PanelResizeHandle className="w-px bg-ide-border transition-colors hover:bg-ide-accent" />}

          <Panel id="center" order={2} defaultSize={56} minSize={30}>
            <PanelGroup direction="vertical" autoSaveId="center-vertical">
              <Panel id="editor" order={1} defaultSize={70} minSize={20}>
                <EditorPanel />
              </Panel>
              {showTerminal && <PanelResizeHandle className="h-px bg-ide-border transition-colors hover:bg-ide-accent" />}
              {showTerminal && (
                <Panel id="terminal" order={2} defaultSize={30} minSize={10}>
                  <Terminal />
                </Panel>
              )}
            </PanelGroup>
          </Panel>

          {showChatPanel && <PanelResizeHandle className="w-px bg-ide-border transition-colors hover:bg-ide-accent" />}

          {showChatPanel && (
            <Panel id="chat" order={3} defaultSize={26} minSize={20} maxSize={45}>
              <ChatPanel />
            </Panel>
          )}
        </PanelGroup>
      </div>

      <StatusBar />
      <SettingsModal />
    </div>
  );
}

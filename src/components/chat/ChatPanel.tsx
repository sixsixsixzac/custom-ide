'use client';

import { useEffect, useRef, useState } from 'react';
import { Send, Sparkles, Trash2, User, Bot } from 'lucide-react';
import { useChatStore } from '@/stores/chatStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { cn } from '@/lib/utils';

export function ChatPanel() {
  const messages = useChatStore((s) => s.messages);
  const addMessage = useChatStore((s) => s.addMessage);
  const setLoading = useChatStore((s) => s.setLoading);
  const isLoading = useChatStore((s) => s.isLoading);
  const clear = useChatStore((s) => s.clear);
  const openSettings = useSettingsStore((s) => s.openSettings);
  const apiKey = useSettingsStore((s) => s.ai.apiKey);

  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const send = () => {
    const text = input.trim();
    if (!text) return;

    addMessage({
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: Date.now(),
    });
    setInput('');

    if (!apiKey) {
      addMessage({
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: 'Please configure your AI API key in Settings to enable real responses.',
        timestamp: Date.now(),
      });
      return;
    }

    setLoading(true);
    setTimeout(() => {
      addMessage({
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: `(Mock response) AI integration is wired up but not yet connected. You said: "${text}"`,
        timestamp: Date.now(),
      });
      setLoading(false);
    }, 600);
  };

  return (
    <div className="flex h-full flex-col bg-ide-panel">
      <div className="flex h-9 items-center justify-between border-b border-ide-border px-3 text-[11px] uppercase tracking-wide text-ide-muted">
        <div className="flex items-center gap-2">
          <Sparkles size={14} className="text-ide-accent" />
          <span>AI Chat</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={clear}
            className="rounded p-1 hover:bg-ide-hover"
            aria-label="Clear chat"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-auto p-3">
        {messages.map((m) => (
          <div
            key={m.id}
            className={cn(
              'flex gap-2',
              m.role === 'user' ? 'flex-row-reverse' : 'flex-row',
            )}
          >
            <div
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                m.role === 'user' ? 'bg-ide-accent' : 'bg-ide-selected',
              )}
            >
              {m.role === 'user' ? <User size={14} /> : <Bot size={14} />}
            </div>
            <div
              className={cn(
                'max-w-[85%] rounded-lg px-3 py-2 text-xs leading-relaxed',
                m.role === 'user'
                  ? 'bg-ide-accent text-white'
                  : 'bg-ide-selected text-ide-text',
              )}
            >
              {m.content}
            </div>
          </div>
        ))}
        {isLoading && (
          <div className="flex gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-ide-selected">
              <Bot size={14} />
            </div>
            <div className="rounded-lg bg-ide-selected px-3 py-2 text-xs text-ide-muted">
              <span className="inline-flex gap-1">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ide-muted [animation-delay:0ms]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ide-muted [animation-delay:150ms]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ide-muted [animation-delay:300ms]" />
              </span>
            </div>
          </div>
        )}
      </div>

      {!apiKey && (
        <div className="mx-3 mb-2 rounded border border-yellow-700/50 bg-yellow-900/20 px-3 py-2 text-[11px] text-yellow-200">
          No API key configured.{' '}
          <button onClick={openSettings} className="underline" type="button">
            Open Settings
          </button>
        </div>
      )}

      <div className="border-t border-ide-border p-2">
        <div className="flex items-end gap-2 rounded-md border border-ide-border bg-ide-bg p-2 focus-within:border-ide-accent">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="Ask AI about your code…"
            rows={2}
            className="flex-1 resize-none bg-transparent text-xs text-ide-text outline-none placeholder:text-ide-muted"
          />
          <button
            type="button"
            onClick={send}
            disabled={!input.trim()}
            className="flex h-7 w-7 items-center justify-center rounded bg-ide-accent text-white disabled:opacity-40"
            aria-label="Send"
          >
            <Send size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

import { create } from 'zustand';
import type { ChatMessage, ChatMode, Effort, ToolCallDisplay, TokenUsage } from '@/types';

export const WELCOME_ID = 'welcome-msg';

export interface RetryPrompt {
  assistantId: string;
  effort: Effort;
  mode: ChatMode;
  reason: string;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  mode: ChatMode;
  isLoading: boolean;
  abortController: AbortController | null;
  retryPrompt: RetryPrompt | null;
}

interface ChatState {
  sessions: ChatSession[];
  activeSessionId: string;
  chatFontSize: number;
  pendingInput: { text: string; nonce: number } | null;

  setPendingInput: (text: string) => void;
  clearPendingInput: () => void;

  newSession: () => string;
  setChatFontSize: (size: number) => void;
  closeSession: (id: string) => void;
  setActiveSession: (id: string) => void;
  renameSession: (id: string, title: string) => void;

  addMessage: (sessionId: string, msg: ChatMessage) => void;
  addMessageToActive: (msg: ChatMessage) => void;
  appendToMessage: (sessionId: string, id: string, delta: string) => void;
  updateMessage: (sessionId: string, id: string, content: string) => void;
  setMessageUsage: (sessionId: string, id: string, usage: TokenUsage) => void;
  startToolCall: (
    sessionId: string,
    messageId: string,
    call: { id: string; name: string; input: unknown },
  ) => void;
  finishToolCall: (
    sessionId: string,
    messageId: string,
    callId: string,
    result: string,
    isError?: boolean,
    previousContent?: string | null,
  ) => void;
  setLoading: (sessionId: string, loading: boolean) => void;
  setAbortController: (sessionId: string, controller: AbortController | null) => void;
  setMode: (sessionId: string, mode: ChatMode) => void;
  setRetryPrompt: (sessionId: string, prompt: RetryPrompt | null) => void;
  removeMessage: (sessionId: string, id: string) => void;
  abort: (sessionId: string) => void;
  clearSession: (sessionId: string) => void;
}

function makeWelcome(): ChatMessage {
  return {
    id: WELCOME_ID,
    role: 'assistant',
    content:
      "Hi! I'm your AI assistant. Configure your API key in Settings, then ask me anything about your code.",
    timestamp: Date.now(),
  };
}

function newSessionObject(title: string): ChatSession {
  return {
    id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    messages: [makeWelcome()],
    mode: 'agent',
    isLoading: false,
    abortController: null,
    retryPrompt: null,
  };
}

function mapSession(
  sessions: ChatSession[],
  id: string,
  fn: (s: ChatSession) => ChatSession,
): ChatSession[] {
  return sessions.map((s) => (s.id === id ? fn(s) : s));
}

const initialSession = newSessionObject('Chat 1');

export const useChatStore = create<ChatState>((set, get) => ({
  sessions: [initialSession],
  activeSessionId: initialSession.id,
  chatFontSize: 16,
  pendingInput: null,

  setPendingInput: (text) =>
    set((state) => ({
      pendingInput: { text, nonce: (state.pendingInput?.nonce ?? 0) + 1 },
    })),

  clearPendingInput: () => set({ pendingInput: null }),

  newSession: () => {
    const next = newSessionObject(`Chat ${get().sessions.length + 1}`);
    set((state) => ({
      sessions: [...state.sessions, next],
      activeSessionId: next.id,
    }));
    return next.id;
  },

  closeSession: (id) => {
    const { sessions, activeSessionId } = get();
    const target = sessions.find((s) => s.id === id);
    if (target?.abortController) target.abortController.abort();
    if (sessions.length === 1) {
      const fresh = newSessionObject('Chat 1');
      set({ sessions: [fresh], activeSessionId: fresh.id });
      return;
    }
    const idx = sessions.findIndex((s) => s.id === id);
    const remaining = sessions.filter((s) => s.id !== id);
    let nextActive = activeSessionId;
    if (activeSessionId === id) {
      const fallback = remaining[Math.max(0, idx - 1)] ?? remaining[0];
      nextActive = fallback.id;
    }
    set({ sessions: remaining, activeSessionId: nextActive });
  },

  setActiveSession: (id) => set({ activeSessionId: id }),

  renameSession: (id, title) =>
    set((state) => ({
      sessions: mapSession(state.sessions, id, (s) => ({ ...s, title })),
    })),

  addMessage: (sessionId, msg) =>
    set((state) => ({
      sessions: mapSession(state.sessions, sessionId, (s) => ({
        ...s,
        messages: [...s.messages, msg],
      })),
    })),

  addMessageToActive: (msg) => {
    const { activeSessionId } = get();
    set((state) => ({
      sessions: mapSession(state.sessions, activeSessionId, (s) => ({
        ...s,
        messages: [...s.messages, msg],
      })),
    }));
  },

  appendToMessage: (sessionId, id, delta) =>
    set((state) => ({
      sessions: mapSession(state.sessions, sessionId, (s) => ({
        ...s,
        messages: s.messages.map((m) =>
          m.id === id ? { ...m, content: m.content + delta } : m,
        ),
      })),
    })),

  updateMessage: (sessionId, id, content) =>
    set((state) => ({
      sessions: mapSession(state.sessions, sessionId, (s) => ({
        ...s,
        messages: s.messages.map((m) => (m.id === id ? { ...m, content } : m)),
      })),
    })),

  setMessageUsage: (sessionId, id, usage) =>
    set((state) => ({
      sessions: mapSession(state.sessions, sessionId, (s) => ({
        ...s,
        messages: s.messages.map((m) => (m.id === id ? { ...m, usage } : m)),
      })),
    })),

  startToolCall: (sessionId, messageId, call) =>
    set((state) => ({
      sessions: mapSession(state.sessions, sessionId, (s) => ({
        ...s,
        messages: s.messages.map((m) => {
          if (m.id !== messageId) return m;
          const next: ToolCallDisplay = {
            id: call.id,
            name: call.name,
            input: call.input,
            status: 'running',
            startedAt: Date.now(),
          };
          return { ...m, toolCalls: [...(m.toolCalls ?? []), next] };
        }),
      })),
    })),

  finishToolCall: (sessionId, messageId, callId, result, isError, previousContent) =>
    set((state) => ({
      sessions: mapSession(state.sessions, sessionId, (s) => ({
        ...s,
        messages: s.messages.map((m) => {
          if (m.id !== messageId || !m.toolCalls) return m;
          return {
            ...m,
            toolCalls: m.toolCalls.map((c) =>
              c.id === callId
                ? {
                    ...c,
                    status: isError ? 'error' : 'done',
                    result,
                    ...(previousContent !== undefined ? { previousContent } : {}),
                    endedAt: Date.now(),
                  }
                : c,
            ),
          };
        }),
      })),
    })),

  setLoading: (sessionId, loading) =>
    set((state) => ({
      sessions: mapSession(state.sessions, sessionId, (s) => ({
        ...s,
        isLoading: loading,
      })),
    })),

  setAbortController: (sessionId, controller) =>
    set((state) => ({
      sessions: mapSession(state.sessions, sessionId, (s) => ({
        ...s,
        abortController: controller,
      })),
    })),

  setMode: (sessionId, mode) =>
    set((state) => ({
      sessions: mapSession(state.sessions, sessionId, (s) => ({ ...s, mode })),
    })),

  setRetryPrompt: (sessionId, prompt) =>
    set((state) => ({
      sessions: mapSession(state.sessions, sessionId, (s) => ({
        ...s,
        retryPrompt: prompt,
      })),
    })),

  removeMessage: (sessionId, id) =>
    set((state) => ({
      sessions: mapSession(state.sessions, sessionId, (s) => ({
        ...s,
        messages: s.messages.filter((m) => m.id !== id),
      })),
    })),

  abort: (sessionId) => {
    const session = get().sessions.find((s) => s.id === sessionId);
    if (session?.abortController) session.abortController.abort();
    set((state) => ({
      sessions: mapSession(state.sessions, sessionId, (s) => ({
        ...s,
        abortController: null,
        isLoading: false,
      })),
    }));
  },

  clearSession: (sessionId) =>
    set((state) => ({
      sessions: mapSession(state.sessions, sessionId, (s) => ({
        ...s,
        messages: [makeWelcome()],
      })),
    })),

  setChatFontSize: (size) => set({ chatFontSize: Math.max(12, Math.min(32, size)) }),
}));

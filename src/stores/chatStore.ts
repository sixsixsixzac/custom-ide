import { create } from 'zustand';
import type { ChatMessage } from '@/types';

interface ChatState {
  messages: ChatMessage[];
  isLoading: boolean;
  abortController: AbortController | null;
  addMessage: (msg: ChatMessage) => void;
  appendToMessage: (id: string, delta: string) => void;
  updateMessage: (id: string, content: string) => void;
  setLoading: (loading: boolean) => void;
  setAbortController: (controller: AbortController | null) => void;
  abort: () => void;
  clear: () => void;
}

export const useChatStore = create<ChatState>((set, get) => ({
  messages: [
    {
      id: 'welcome-msg',
      role: 'assistant',
      content:
        "Hi! I'm your AI assistant. Configure your API key in Settings, then ask me anything about your code.",
      timestamp: Date.now(),
    },
  ],
  isLoading: false,
  abortController: null,
  addMessage: (msg) => set((state) => ({ messages: [...state.messages, msg] })),
  appendToMessage: (id, delta) =>
    set((state) => ({
      messages: state.messages.map((m) =>
        m.id === id ? { ...m, content: m.content + delta } : m,
      ),
    })),
  updateMessage: (id, content) =>
    set((state) => ({
      messages: state.messages.map((m) => (m.id === id ? { ...m, content } : m)),
    })),
  setLoading: (loading) => set({ isLoading: loading }),
  setAbortController: (controller) => set({ abortController: controller }),
  abort: () => {
    const controller = get().abortController;
    if (controller) controller.abort();
    set({ abortController: null, isLoading: false });
  },
  clear: () => set({ messages: [] }),
}));

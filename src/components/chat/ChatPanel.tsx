'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso';
import {
  Send,
  Sparkles,
  Trash2,
  User,
  Bot,
  Square,
  File as FileIcon,
  Plus,
  X,
  Settings2,
  RefreshCw,
  ChevronDown,
  Check,
} from 'lucide-react';
import { useChatStore, WELCOME_ID, type ChatSession } from '@/stores/chatStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useFileStore } from '@/stores/fileStore';
import { useEditorStore } from '@/stores/editorStore';
import { streamChat, type ChatTurn } from '@/lib/aiChat';
import { cn } from '@/lib/utils';
import { modelContextWindow } from '@/lib/modelContext';
import { providerModels, providerLabel } from '@/lib/providerModels';
import { buildProjectSystemPrompt } from '@/lib/projectContext';
import { ToolCallView } from './ToolCallView';
import { MarkdownMessage } from './MarkdownMessage';
import { UserMessage } from './UserMessage';
import { ChatInput, type ChatInputHandle } from './ChatInput';
import type { AISettings, ChatMode, Effort, TokenUsage } from '@/types';

const MENTION_RESULT_LIMIT = 8;
const MENTION_FILE_MAX_BYTES = 60_000;
const MENTION_REGEX = /(^|\s)@([^\s@]+)/g;
const TITLE_MAX_LEN = 28;

const numberFormat = new Intl.NumberFormat();

const MODES: ReadonlyArray<{ value: ChatMode; label: string; hint: string }> = [
  { value: 'agent', label: 'AGENT', hint: 'Take actions, edit files, run tools' },
  { value: 'ask', label: 'ASK', hint: 'Answer questions without making changes' },
  { value: 'plan', label: 'PLAN', hint: 'Draft an implementation plan first' },
];

const MODE_SYSTEM_PROMPT: Record<ChatMode, string> = {
  agent:
    'You are operating in AGENT mode. You have tools (read_file, list_dir, grep, edit_file, write_file) to inspect and modify the project directly. Use them proactively — do not ask the user for paths or file contents that you can discover yourself with grep/list_dir/read_file. Make small, targeted edits with edit_file (preserve exact whitespace in old_string). After making changes, briefly summarize what you did. When intent is genuinely ambiguous or before destructive operations (overwriting unfamiliar files, deleting, large refactors), use ask_user_question with 2-4 concrete options to confirm — but never use it for things you can decide yourself.',
  ask: 'You are operating in ASK mode. You have read-only tools (read_file, list_dir, grep) to investigate the project. Use them to ground your answers in the actual code. Do not modify any files. Use ask_user_question only when the user\'s intent is too ambiguous to answer well. Answer the user\'s questions clearly and concisely.',
  plan: 'You are operating in PLAN mode. Use the read tools (read_file, list_dir, grep) to understand the code, then produce a structured implementation plan with phases, files to touch, and risks. You may use edit_file/write_file only if explicitly instructed. Use ask_user_question to clarify scope or constraints when it would meaningfully change the plan.',
};

const EFFORTS: ReadonlyArray<{ value: Effort; label: string }> = [
  { value: 'low', label: 'LOW' },
  { value: 'medium', label: 'MEDIUM' },
  { value: 'high', label: 'HIGH' },
  { value: 'extra-high', label: 'EXTRA HIGH' },
  { value: 'max', label: 'MAX' },
];

const LOWER_EFFORT: Record<Effort, Effort> = {
  max: 'extra-high',
  'extra-high': 'high',
  high: 'medium',
  medium: 'low',
  low: 'low',
};

function effortLabel(effort: Effort): string {
  return EFFORTS.find((e) => e.value === effort)?.label ?? effort;
}

function formatUsage(u: TokenUsage): string {
  const parts = [
    `${numberFormat.format(u.inputTokens)} in`,
    `${numberFormat.format(u.outputTokens)} out`,
  ];
  if (u.cacheReadTokens) parts.push(`${numberFormat.format(u.cacheReadTokens)} cache read`);
  if (u.cacheCreationTokens) parts.push(`${numberFormat.format(u.cacheCreationTokens)} cache write`);
  return parts.join(' · ');
}

function matchMentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const upToCaret = text.slice(0, caret);
  const at = upToCaret.lastIndexOf('@');
  if (at === -1) return null;
  const before = at === 0 ? '' : upToCaret[at - 1];
  if (before && !/\s/.test(before)) return null;
  const query = upToCaret.slice(at + 1);
  if (/\s/.test(query)) return null;
  return { start: at, query };
}

function scoreCandidate(path: string, q: string): number {
  if (!q) return 0;
  const lp = path.toLowerCase();
  const lq = q.toLowerCase();
  const basename = lp.slice(lp.lastIndexOf('/') + 1);
  if (basename === lq) return 100;
  if (basename.startsWith(lq)) return 80;
  if (basename.includes(lq)) return 60;
  if (lp.includes(lq)) return 30;
  return -1;
}

function joinRootAndRel(root: string, rel: string): string {
  const normRoot = root.replace(/\\/g, '/').replace(/\/+$/, '');
  return `${normRoot}/${rel}`;
}

function languageFromPath(p: string): string {
  const ext = p.slice(p.lastIndexOf('.') + 1).toLowerCase();
  const map: Record<string, string> = {
    ts: 'typescript', tsx: 'tsx', js: 'javascript', jsx: 'jsx',
    py: 'python', rs: 'rust', go: 'go', java: 'java',
    c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp',
    json: 'json', md: 'markdown', yml: 'yaml', yaml: 'yaml',
    css: 'css', html: 'html', sh: 'bash', toml: 'toml',
  };
  return map[ext] ?? '';
}

function isDefaultTitle(title: string): boolean {
  return /^Chat \d+$/.test(title) || title === 'New chat';
}

function deriveTitle(text: string): string {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  return oneLine.length > TITLE_MAX_LEN
    ? `${oneLine.slice(0, TITLE_MAX_LEN - 1)}…`
    : oneLine;
}

export function ChatPanel() {
  const sessions = useChatStore((s) => s.sessions);
  const activeSessionId = useChatStore((s) => s.activeSessionId);
  const newSession = useChatStore((s) => s.newSession);
  const closeSession = useChatStore((s) => s.closeSession);
  const setActiveSession = useChatStore((s) => s.setActiveSession);
  const renameSession = useChatStore((s) => s.renameSession);
  const addMessage = useChatStore((s) => s.addMessage);
  const appendToMessage = useChatStore((s) => s.appendToMessage);
  const updateMessage = useChatStore((s) => s.updateMessage);
  const setMessageUsage = useChatStore((s) => s.setMessageUsage);
  const startToolCall = useChatStore((s) => s.startToolCall);
  const finishToolCall = useChatStore((s) => s.finishToolCall);
  const setLoading = useChatStore((s) => s.setLoading);
  const setAbortController = useChatStore((s) => s.setAbortController);
  const abort = useChatStore((s) => s.abort);
  const clearSession = useChatStore((s) => s.clearSession);
  const setMode = useChatStore((s) => s.setMode);
  const setRetryPrompt = useChatStore((s) => s.setRetryPrompt);
  const chatFontSize = useChatStore((s) => s.chatFontSize);
  const setChatFontSize = useChatStore((s) => s.setChatFontSize);
  const pendingInput = useChatStore((s) => s.pendingInput);
  const clearPendingInput = useChatStore((s) => s.clearPendingInput);

  const openSettings = useSettingsStore((s) => s.openSettings);
  const ai = useSettingsStore((s) => s.ai);
  const setAI = useSettingsStore((s) => s.setAI);
  const fileIndex = useFileStore((s) => s.fileIndex);
  const rootPath = useFileStore((s) => s.rootPath);
  const rootName = useFileStore((s) => s.rootName);
  const editorTabs = useEditorStore((s) => s.tabs);
  const activeTabId = useEditorStore((s) => s.activeTabId);

  const activeSession: ChatSession | undefined = useMemo(
    () => sessions.find((s) => s.id === activeSessionId),
    [sessions, activeSessionId],
  );
  const messages = activeSession?.messages ?? [];
  const isLoading = activeSession?.isLoading ?? false;
  const mode: ChatMode = activeSession?.mode ?? 'agent';

  const [input, setInput] = useState('');
  const [caret, setCaret] = useState(0);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [overridesOpen, setOverridesOpen] = useState(false);
  const [overrideMode, setOverrideMode] = useState<ChatMode | null>(null);
  const [overrideEffort, setOverrideEffort] = useState<Effort | null>(null);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const modelMenuRef = useRef<HTMLDivElement | null>(null);
  const virtuosoRef = useRef<VirtuosoHandle | null>(null);
  const chatInputRef = useRef<ChatInputHandle | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const mention = useMemo(() => matchMentionQuery(input, caret), [input, caret]);

  const mentionCandidates = useMemo<string[]>(() => {
    if (!mention || fileIndex.length === 0) return [];
    const q = mention.query;
    const scored = fileIndex
      .map((p) => ({ p, s: scoreCandidate(p, q) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s - a.s || a.p.length - b.p.length);
    return scored.slice(0, MENTION_RESULT_LIMIT).map((x) => x.p);
  }, [mention, fileIndex]);

  useEffect(() => {
    setMentionIndex(0);
  }, [mention?.query]);

  const sessionUsage = useMemo<TokenUsage>(() => {
    return messages.reduce<TokenUsage>(
      (acc, m) => {
        if (!m.usage) return acc;
        return {
          inputTokens: acc.inputTokens + m.usage.inputTokens,
          outputTokens: acc.outputTokens + m.usage.outputTokens,
          cacheCreationTokens:
            (acc.cacheCreationTokens ?? 0) + (m.usage.cacheCreationTokens ?? 0),
          cacheReadTokens: (acc.cacheReadTokens ?? 0) + (m.usage.cacheReadTokens ?? 0),
        };
      },
      { inputTokens: 0, outputTokens: 0, cacheCreationTokens: 0, cacheReadTokens: 0 },
    );
  }, [messages]);

  useEffect(() => {
    if (messages.length === 0) return;
    const id = requestAnimationFrame(() => {
      virtuosoRef.current?.scrollToIndex({
        index: messages.length - 1,
        align: 'end',
      });
    });
    return () => cancelAnimationFrame(id);
  }, [activeSessionId, messages.length]);

  useEffect(() => {
    if (!pendingInput) return;
    setInput((prev) => {
      const sep = prev && !prev.endsWith('\n') ? '\n' : '';
      const next = `${prev}${sep}${pendingInput.text}`;
      requestAnimationFrame(() => {
        chatInputRef.current?.focus();
        chatInputRef.current?.setCaret(next.length);
        setCaret(next.length);
      });
      return next;
    });
    clearPendingInput();
  }, [pendingInput, clearPendingInput]);

  useEffect(() => {
    if (!modelMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!modelMenuRef.current) return;
      if (!modelMenuRef.current.contains(e.target as Node)) setModelMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [modelMenuOpen]);

  useEffect(() => {
    const isInPanel = () => {
      const panel = panelRef.current;
      if (!panel) return false;
      const active = document.activeElement;
      if (active && panel.contains(active)) return true;
      return panel.matches(':hover');
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isInPanel()) return;
      if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) {
        e.preventDefault();
        setChatFontSize(chatFontSize + 2);
      } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        setChatFontSize(chatFontSize - 2);
      }
    };
    const handleWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const panel = panelRef.current;
      if (!panel || !panel.contains(e.target as Node)) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 2 : -2;
      setChatFontSize(chatFontSize + delta);
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('wheel', handleWheel);
    };
  }, [chatFontSize, setChatFontSize]);

  const persistAI = (next: Partial<AISettings>) => {
    setAI(next);
    if (typeof window !== 'undefined' && window.electronAPI?.settings?.setAI) {
      const merged = { ...useSettingsStore.getState().ai, ...next };
      window.electronAPI.settings.setAI(merged).catch((err) => {
        console.error('Failed to persist AI settings:', err);
      });
    }
  };

  const selectModel = (model: string) => {
    persistAI({ model });
    setModelMenuOpen(false);
  };

  const acceptMention = (path: string) => {
    if (!mention) return;
    const before = input.slice(0, mention.start);
    const after = input.slice(caret);
    const inserted = `@${path} `;
    const next = `${before}${inserted}${after}`;
    const nextCaret = mention.start + inserted.length;
    setInput(next);
    requestAnimationFrame(() => {
      chatInputRef.current?.focus();
      chatInputRef.current?.setCaret(nextCaret);
      setCaret(nextCaret);
    });
  };

  const resolveMentions = async (
    text: string,
  ): Promise<Array<{ path: string; content: string; truncated: boolean; lineStart?: number; lineEnd?: number }>> => {
    if (!rootPath || !window.electronAPI) return [];
    const seen = new Set<string>();
    const matches: Array<{ path: string; lineStart?: number; lineEnd?: number }> = [];
    for (const m of text.matchAll(MENTION_REGEX)) {
      const raw = m[2];
      const anchorMatch = raw.match(/^(.+?)#L(\d+)(?:-(\d+))?$/);
      const path = anchorMatch ? anchorMatch[1] : raw;
      const lineStart = anchorMatch ? parseInt(anchorMatch[2], 10) : undefined;
      const lineEnd = anchorMatch
        ? anchorMatch[3]
          ? parseInt(anchorMatch[3], 10)
          : lineStart
        : undefined;
      if (seen.has(raw)) continue;
      if (!fileIndex.includes(path)) continue;
      seen.add(raw);
      matches.push({ path, lineStart, lineEnd });
    }
    const results: Array<{ path: string; content: string; truncated: boolean; lineStart?: number; lineEnd?: number }> = [];
    for (const { path: rel, lineStart, lineEnd } of matches) {
      try {
        const abs = joinRootAndRel(rootPath, rel);
        const fullContent = await window.electronAPI.fs.readFile(abs);
        let content = fullContent;
        if (lineStart !== undefined && lineEnd !== undefined) {
          const lines = fullContent.split('\n');
          const start = Math.max(1, lineStart) - 1;
          const end = Math.min(lines.length, lineEnd);
          content = lines.slice(start, end).join('\n');
        }
        if (content.length > MENTION_FILE_MAX_BYTES) {
          results.push({
            path: rel,
            content: content.slice(0, MENTION_FILE_MAX_BYTES),
            truncated: true,
            lineStart,
            lineEnd,
          });
        } else {
          results.push({ path: rel, content, truncated: false, lineStart, lineEnd });
        }
      } catch (err) {
        console.warn(`Failed to read mentioned file ${rel}:`, err);
      }
    }
    return results;
  };

  const send = async (overrides?: { mode?: ChatMode; effort?: Effort }) => {
    const text = input.trim();
    if (!text || isLoading || !activeSession) return;

    const sessionId = activeSession.id;
    const userId = `u-${Date.now()}`;
    const assistantId = `a-${Date.now() + 1}`;

    addMessage(sessionId, { id: userId, role: 'user', content: text, timestamp: Date.now() });
    setInput('');

    if (isDefaultTitle(activeSession.title)) {
      renameSession(sessionId, deriveTitle(text));
    }

    if (!ai.apiKey) {
      addMessage(sessionId, {
        id: assistantId,
        role: 'assistant',
        content: 'Please configure your AI API key in Settings to enable real responses.',
        timestamp: Date.now(),
      });
      return;
    }

    const resolved = await resolveMentions(text);

    const sessionNow = useChatStore.getState().sessions.find((s) => s.id === sessionId);
    const history: ChatTurn[] = (sessionNow?.messages ?? [])
      .filter((m) => m.id !== WELCOME_ID)
      .map((m) => ({ role: m.role, content: m.content }));

    const useMode: ChatMode = overrides?.mode ?? mode;
    const useAi: AISettings = overrides?.effort ? { ...ai, effort: overrides.effort } : ai;

    const activeTab = editorTabs.find((t) => t.id === activeTabId);
    const projectPrompt = buildProjectSystemPrompt({
      rootPath,
      rootName,
      fileIndex,
      activeFile: activeTab
        ? { path: activeTab.path, name: activeTab.name, language: activeTab.language }
        : null,
    });

    history.unshift({ role: 'system', content: MODE_SYSTEM_PROMPT[useMode] });
    if (projectPrompt) {
      history.unshift({ role: 'system', content: projectPrompt });
    }

    if (resolved.length > 0 && history.length > 0) {
      const last = history[history.length - 1];
      if (last.role === 'user') {
        const context = resolved
          .map((r) => {
            const lang = languageFromPath(r.path);
            const marker = r.truncated ? ` (truncated to ${MENTION_FILE_MAX_BYTES} bytes)` : '';
            const range =
              r.lineStart !== undefined && r.lineEnd !== undefined
                ? r.lineStart === r.lineEnd
                  ? ` lines="${r.lineStart}"`
                  : ` lines="${r.lineStart}-${r.lineEnd}"`
                : '';
            return `<file path="${r.path}"${range}${marker ? ` note="${marker.trim()}"` : ''}>\n\`\`\`${lang}\n${r.content}\n\`\`\`\n</file>`;
          })
          .join('\n\n');
        last.content = `The user mentioned the following files — use them as context:\n\n${context}\n\n---\n\n${last.content}`;
      }
    }

    addMessage(sessionId, {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
    });

    const controller = new AbortController();
    setAbortController(sessionId, controller);
    setLoading(sessionId, true);

    try {
      await streamChat({
        ai: useAi,
        messages: history,
        signal: controller.signal,
        mode: useMode,
        rootPath,
        onDelta: (delta) => appendToMessage(sessionId, assistantId, delta),
        onUsage: (usage) => setMessageUsage(sessionId, assistantId, usage),
        onToolStart: (info) =>
          startToolCall(sessionId, assistantId, {
            id: info.toolCallId,
            name: info.name,
            input: info.input,
          }),
        onToolEnd: (info) =>
          finishToolCall(
            sessionId,
            assistantId,
            info.toolCallId,
            info.content,
            info.isError,
            info.previousContent,
          ),
      });
    } catch (error) {
      const isAbort = error instanceof DOMException && error.name === 'AbortError';
      const errMsg = isAbort
        ? '(stopped)'
        : `Error: ${error instanceof Error ? error.message : 'Unknown error'}`;
      const current = useChatStore
        .getState()
        .sessions.find((s) => s.id === sessionId)
        ?.messages.find((m) => m.id === assistantId);
      if (current && current.content) {
        appendToMessage(sessionId, assistantId, `\n\n${errMsg}`);
      } else {
        updateMessage(sessionId, assistantId, errMsg);
      }
    } finally {
      setLoading(sessionId, false);
      setAbortController(sessionId, null);
      checkEmptyAndOfferRetry(sessionId, assistantId, useAi.effort, useMode, controller.signal.aborted);
    }
  };

  const checkEmptyAndOfferRetry = (
    sessionId: string,
    assistantId: string,
    usedEffort: Effort,
    usedMode: ChatMode,
    aborted: boolean,
  ) => {
    if (aborted) return;
    const finalSession = useChatStore.getState().sessions.find((s) => s.id === sessionId);
    const finalMsg = finalSession?.messages.find((m) => m.id === assistantId);
    if (!finalMsg) return;
    const empty = !finalMsg.content?.trim();
    const consumed = (finalMsg.usage?.outputTokens ?? 0) > 0;
    if (!empty || !consumed) return;
    const used = finalMsg.usage?.outputTokens ?? 0;
    updateMessage(
      sessionId,
      assistantId,
      `_(empty response — the model spent ${numberFormat.format(used)} output tokens but emitted no visible text. Try lowering the effort.)_`,
    );
    setRetryPrompt(sessionId, {
      assistantId,
      effort: usedEffort,
      mode: usedMode,
      reason: `${numberFormat.format(used)} tokens, no visible text`,
    });
  };

  const retry = async (overrideEffort?: Effort) => {
    if (!activeSession?.retryPrompt) return;
    const sessionId = activeSession.id;
    const { assistantId, effort: lastEffort, mode: lastMode } = activeSession.retryPrompt;
    if (activeSession.isLoading) return;

    const useEffort: Effort = overrideEffort ?? lastEffort;
    const useAi: AISettings = { ...ai, effort: useEffort };

    updateMessage(sessionId, assistantId, '');
    setRetryPrompt(sessionId, null);

    const sessionNow = useChatStore.getState().sessions.find((s) => s.id === sessionId);
    const history: ChatTurn[] = (sessionNow?.messages ?? [])
      .filter((m) => m.id !== WELCOME_ID && m.id !== assistantId)
      .map((m) => ({ role: m.role, content: m.content }));

    const activeTab = editorTabs.find((t) => t.id === activeTabId);
    const projectPrompt = buildProjectSystemPrompt({
      rootPath,
      rootName,
      fileIndex,
      activeFile: activeTab
        ? { path: activeTab.path, name: activeTab.name, language: activeTab.language }
        : null,
    });

    history.unshift({ role: 'system', content: MODE_SYSTEM_PROMPT[lastMode] });
    if (projectPrompt) {
      history.unshift({ role: 'system', content: projectPrompt });
    }

    const controller = new AbortController();
    setAbortController(sessionId, controller);
    setLoading(sessionId, true);

    try {
      await streamChat({
        ai: useAi,
        messages: history,
        signal: controller.signal,
        mode: lastMode,
        rootPath,
        onDelta: (d) => appendToMessage(sessionId, assistantId, d),
        onUsage: (u) => setMessageUsage(sessionId, assistantId, u),
        onToolStart: (info) =>
          startToolCall(sessionId, assistantId, {
            id: info.toolCallId,
            name: info.name,
            input: info.input,
          }),
        onToolEnd: (info) =>
          finishToolCall(
            sessionId,
            assistantId,
            info.toolCallId,
            info.content,
            info.isError,
            info.previousContent,
          ),
      });
    } catch (error) {
      const isAbort = error instanceof DOMException && error.name === 'AbortError';
      const errMsg = isAbort
        ? '(stopped)'
        : `Error: ${error instanceof Error ? error.message : 'Unknown error'}`;
      const current = useChatStore
        .getState()
        .sessions.find((s) => s.id === sessionId)
        ?.messages.find((m) => m.id === assistantId);
      if (current && current.content) {
        appendToMessage(sessionId, assistantId, `\n\n${errMsg}`);
      } else {
        updateMessage(sessionId, assistantId, errMsg);
      }
    } finally {
      setLoading(sessionId, false);
      setAbortController(sessionId, null);
      checkEmptyAndOfferRetry(sessionId, assistantId, useEffort, lastMode, controller.signal.aborted);
    }
  };

  const hasSessionUsage =
    sessionUsage.inputTokens > 0 || sessionUsage.outputTokens > 0;
  const pickerOpen = mention !== null && mentionCandidates.length > 0;

  const contextWindow = modelContextWindow(ai.model);
  const contextUsed =
    sessionUsage.inputTokens +
    sessionUsage.outputTokens +
    (sessionUsage.cacheReadTokens ?? 0) +
    (sessionUsage.cacheCreationTokens ?? 0);
  const contextPct = Math.min(1, contextUsed / contextWindow);
  const contextPctLabel = `${Math.round(contextPct * 100)}%`;
  const contextRingColor =
    contextPct >= 0.9
      ? 'stroke-red-500'
      : contextPct >= 0.7
      ? 'stroke-yellow-400'
      : 'stroke-ide-accent';
  const ringRadius = 9;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - contextPct);

  return (
    <div ref={panelRef} className="flex h-full flex-col bg-ide-panel">
      <div className="flex h-9 items-center gap-1 border-b border-ide-border bg-ide-panel px-2">
        <Sparkles size={14} className="shrink-0 text-ide-accent" />
        <div className="flex flex-1 items-center gap-1 overflow-x-auto">
          {sessions.map((s) => {
            const active = s.id === activeSessionId;
            return (
              <div
                key={s.id}
                role="button"
                tabIndex={0}
                onClick={() => setActiveSession(s.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveSession(s.id);
                  }
                }}
                className={cn(
                  'group flex shrink-0 cursor-pointer items-center gap-1 rounded-t border-x border-t border-transparent px-2 py-1 text-[11px] transition-colors',
                  active
                    ? 'border-ide-border bg-ide-tabActive text-white'
                    : 'bg-ide-tabInactive text-ide-muted hover:bg-ide-hover hover:text-ide-text',
                )}
                title={s.title}
              >
                {s.isLoading && (
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ide-accent" />
                )}
                <span className="max-w-[140px] truncate">{s.title}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeSession(s.id);
                  }}
                  className={cn(
                    'rounded p-0.5 hover:bg-ide-hover',
                    active ? 'opacity-70 hover:opacity-100' : 'opacity-0 group-hover:opacity-70',
                  )}
                  aria-label={`Close ${s.title}`}
                >
                  <X size={10} />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => newSession()}
            className="ml-1 shrink-0 rounded p-1 text-ide-muted hover:bg-ide-hover hover:text-ide-text"
            aria-label="New chat"
            title="New chat"
          >
            <Plus size={14} />
          </button>
        </div>
        <button
          type="button"
          onClick={() => activeSession && clearSession(activeSession.id)}
          className="shrink-0 rounded p-1 text-ide-muted hover:bg-ide-hover hover:text-ide-text"
          aria-label="Clear chat"
          title="Clear this chat"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <div className="flex h-7 items-center gap-2 border-b border-ide-border px-3 text-[10px] uppercase tracking-wide text-ide-muted">
        <div ref={modelMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setModelMenuOpen((v) => !v)}
            className={cn(
              'flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wide hover:bg-ide-hover hover:text-ide-text',
              modelMenuOpen && 'bg-ide-hover text-ide-text',
            )}
            title="Switch model"
            aria-haspopup="listbox"
            aria-expanded={modelMenuOpen}
          >
            <span className="truncate normal-case text-ide-text">{ai.model}</span>
            <span className="text-ide-muted">· {providerLabel[ai.provider]}</span>
            <ChevronDown size={10} className={cn('transition-transform', modelMenuOpen && 'rotate-180')} />
          </button>
          {modelMenuOpen && (
            <div
              role="listbox"
              className="absolute left-0 top-full z-20 mt-1 w-64 max-h-80 overflow-auto rounded-md border border-ide-border bg-ide-panel shadow-lg"
            >
              <div className="py-1">
                {providerModels[ai.provider].map((m) => {
                  const selected = m === ai.model;
                  return (
                    <button
                      key={m}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => selectModel(m)}
                      className={cn(
                        'flex w-full items-center gap-2 px-2 py-1 text-left text-[11px] normal-case',
                        selected
                          ? 'bg-ide-selected text-white'
                          : 'text-ide-text hover:bg-ide-hover',
                      )}
                    >
                      <Check
                        size={12}
                        className={cn('shrink-0', selected ? 'opacity-100 text-ide-accent' : 'opacity-0')}
                      />
                      <span className="truncate font-mono">{m}</span>
                    </button>
                  );
                })}
              </div>
              <div className="border-t border-ide-border p-1">
                <button
                  type="button"
                  onClick={() => {
                    setModelMenuOpen(false);
                    openSettings();
                  }}
                  className="w-full rounded px-2 py-1 text-left text-[11px] text-ide-muted hover:bg-ide-hover hover:text-ide-text"
                >
                  More options in Settings…
                </button>
              </div>
            </div>
          )}
        </div>
        {hasSessionUsage && (
          <span className="truncate normal-case" title="Session totals">
            · {formatUsage(sessionUsage)}
          </span>
        )}
      </div>

      <Virtuoso
        ref={virtuosoRef}
        key={activeSessionId ?? 'none'}
        data={messages}
        className="flex-1 select-text"
        style={{ flex: 1 }}
        computeItemKey={(_, m) => m.id}
        initialTopMostItemIndex={Math.max(0, messages.length - 1)}
        followOutput={(isAtBottom) => (isAtBottom ? 'auto' : false)}
        increaseViewportBy={{ top: 600, bottom: 600 }}
        itemContent={(index, m) => (
          <div
            className={cn(
              'flex gap-2 px-3 pb-3',
              index === 0 && 'pt-3',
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
                'flex max-w-[85%] flex-col gap-1.5',
                m.role === 'user' ? 'items-end' : 'items-start',
              )}
            >
              {m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0 && (
                <div className="flex w-full flex-col gap-1">
                  {m.toolCalls.map((c) => (
                    <ToolCallView key={c.id} call={c} />
                  ))}
                </div>
              )}
              {(m.content || m.role === 'user' || !m.toolCalls?.length) && (
                <div
                  className={cn(
                    'rounded-lg px-3 py-2 leading-relaxed',
                    m.role === 'user'
                      ? 'whitespace-pre-wrap bg-ide-accent text-white'
                      : 'bg-ide-selected text-ide-text',
                  )}
                  style={{ fontSize: `${chatFontSize}px` }}
                >
                  {m.role === 'assistant' ? (
                    m.content ? (
                      <MarkdownMessage content={m.content} />
                    ) : isLoading ? (
                      '…'
                    ) : (
                      ''
                    )
                  ) : m.content ? (
                    <UserMessage content={m.content} />
                  ) : isLoading ? (
                    '…'
                  ) : (
                    ''
                  )}
                </div>
              )}
              {m.role === 'assistant' && m.usage && (
                <div className="text-[10px] text-ide-muted" title="Tokens used for this reply">
                  {formatUsage(m.usage)}
                </div>
              )}
            </div>
          </div>
        )}
        components={{
          Footer: () =>
            isLoading ? (
              <div className="flex gap-2 px-3 pb-3">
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
            ) : null,
        }}
      />

      {!ai.apiKey && (
        <div className="mx-3 mb-2 rounded border border-yellow-700/50 bg-yellow-900/20 px-3 py-2 text-[11px] text-yellow-200">
          No API key configured.{' '}
          <button onClick={openSettings} className="underline" type="button">
            Open Settings
          </button>
        </div>
      )}

      {activeSession?.retryPrompt && !isLoading && (
        <div className="mx-3 mb-2 rounded border border-yellow-700/50 bg-yellow-900/20 p-2 text-[11px] text-yellow-100">
          <div className="mb-1.5 flex items-center gap-1.5">
            <RefreshCw size={12} />
            <span className="font-medium">Empty response</span>
            <span className="text-yellow-200/70">— {activeSession.retryPrompt.reason}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => void retry()}
              className="rounded bg-yellow-700/50 px-2 py-0.5 text-[11px] hover:bg-yellow-700/70"
            >
              Retry at {effortLabel(activeSession.retryPrompt.effort)}
            </button>
            {LOWER_EFFORT[activeSession.retryPrompt.effort] !== activeSession.retryPrompt.effort && (
              <button
                type="button"
                onClick={() => {
                  const next = LOWER_EFFORT[activeSession.retryPrompt!.effort];
                  void retry(next);
                }}
                className="rounded bg-yellow-700/50 px-2 py-0.5 text-[11px] hover:bg-yellow-700/70"
              >
                Retry at {effortLabel(LOWER_EFFORT[activeSession.retryPrompt.effort])}
              </button>
            )}
            <button
              type="button"
              onClick={() => activeSession && setRetryPrompt(activeSession.id, null)}
              className="rounded px-2 py-0.5 text-[11px] text-yellow-200/70 hover:bg-ide-hover hover:text-yellow-100"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="relative border-t border-ide-border p-2">
        <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
          <div
            className="flex items-center gap-1.5"
            title={`Context: ${numberFormat.format(contextUsed)} / ${numberFormat.format(contextWindow)} tokens (${contextPctLabel})`}
          >
            <svg width="22" height="22" viewBox="0 0 22 22" className="-rotate-90">
              <circle
                cx="11"
                cy="11"
                r={ringRadius}
                fill="none"
                strokeWidth="2.5"
                className="stroke-ide-border"
              />
              <circle
                cx="11"
                cy="11"
                r={ringRadius}
                fill="none"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringDashOffset}
                className={cn('transition-[stroke-dashoffset] duration-300', contextRingColor)}
              />
            </svg>
            <span className="text-[10px] tabular-nums text-ide-muted">{contextPctLabel}</span>
          </div>
          <div className="flex items-center gap-1 rounded-md border border-ide-border bg-ide-bg p-0.5">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => activeSession && setMode(activeSession.id, m.value)}
                title={m.hint}
                className={cn(
                  'rounded px-2 py-0.5 text-[10px] font-medium tracking-wide transition-colors',
                  mode === m.value
                    ? 'bg-ide-accent text-white'
                    : 'text-ide-muted hover:bg-ide-hover hover:text-ide-text',
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        {pickerOpen && (
          <div className="absolute bottom-full left-2 right-2 z-10 mb-1 max-h-60 overflow-auto rounded-md border border-ide-border bg-ide-panel shadow-lg">
            <div className="px-2 py-1 text-[10px] uppercase tracking-wide text-ide-muted">
              Files {mention?.query ? `matching "${mention.query}"` : ''}
            </div>
            {mentionCandidates.map((p, idx) => {
              const base = p.slice(p.lastIndexOf('/') + 1);
              const dir = p.slice(0, p.lastIndexOf('/'));
              return (
                <button
                  key={p}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    acceptMention(p);
                  }}
                  onMouseEnter={() => setMentionIndex(idx)}
                  className={cn(
                    'flex w-full items-center gap-2 px-2 py-1 text-left text-xs',
                    idx === mentionIndex
                      ? 'bg-ide-selected text-white'
                      : 'text-ide-text hover:bg-ide-hover',
                  )}
                >
                  <FileIcon size={12} className="shrink-0 text-ide-muted" />
                  <span className="truncate">{base}</span>
                  {dir && (
                    <span className="ml-auto truncate text-[10px] text-ide-muted">{dir}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
        {overridesOpen && !pickerOpen && (
          <div className="absolute bottom-full left-2 right-2 z-10 mb-1 rounded-md border border-ide-border bg-ide-panel p-3 shadow-lg">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-ide-text">Per-send options</span>
              <button
                type="button"
                onClick={() => setOverridesOpen(false)}
                className="rounded p-0.5 text-ide-muted hover:bg-ide-hover hover:text-ide-text"
                aria-label="Close"
              >
                <X size={12} />
              </button>
            </div>
            <div className="mb-2">
              <div className="mb-1 text-[10px] uppercase tracking-wide text-ide-muted">Mode</div>
              <div className="flex items-center gap-1 rounded border border-ide-border bg-ide-bg p-0.5">
                {MODES.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setOverrideMode(m.value)}
                    title={m.hint}
                    className={cn(
                      'flex-1 rounded px-2 py-0.5 text-[10px] font-medium tracking-wide transition-colors',
                      (overrideMode ?? mode) === m.value
                        ? 'bg-ide-accent text-white'
                        : 'text-ide-muted hover:bg-ide-hover hover:text-ide-text',
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="mb-3">
              <div className="mb-1 text-[10px] uppercase tracking-wide text-ide-muted">
                Reasoning effort
              </div>
              <div className="flex items-center gap-1 rounded border border-ide-border bg-ide-bg p-0.5">
                {EFFORTS.map((e) => (
                  <button
                    key={e.value}
                    type="button"
                    onClick={() => setOverrideEffort(e.value)}
                    className={cn(
                      'flex-1 rounded px-2 py-0.5 text-[10px] font-medium',
                      (overrideEffort ?? ai.effort) === e.value
                        ? 'bg-ide-accent text-white'
                        : 'text-ide-muted hover:bg-ide-hover hover:text-ide-text',
                    )}
                  >
                    {e.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setOverridesOpen(false)}
                className="rounded px-2 py-1 text-[11px] text-ide-muted hover:bg-ide-hover hover:text-ide-text"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!input.trim() || isLoading}
                onClick={() => {
                  const sendMode = overrideMode ?? mode;
                  const sendEffort = overrideEffort ?? ai.effort;
                  setOverridesOpen(false);
                  setOverrideMode(null);
                  setOverrideEffort(null);
                  void send({ mode: sendMode, effort: sendEffort });
                }}
                className="flex items-center gap-1 rounded bg-ide-accent px-2 py-1 text-[11px] text-white disabled:opacity-40"
              >
                <Send size={12} />
                Send with these
              </button>
            </div>
          </div>
        )}
        <div className="flex items-end gap-2 rounded-md border border-ide-border bg-ide-bg p-2 focus-within:border-ide-accent">
          <ChatInput
            ref={chatInputRef}
            value={input}
            fileIndex={fileIndex}
            onChange={(value, nextCaret) => {
              setInput(value);
              setCaret(nextCaret);
            }}
            onKeyDown={(e) => {
              if (pickerOpen) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setMentionIndex((i) => (i + 1) % mentionCandidates.length);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setMentionIndex(
                    (i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length,
                  );
                  return;
                }
                if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault();
                  acceptMention(mentionCandidates[mentionIndex]);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  chatInputRef.current?.blur();
                  return;
                }
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            placeholder={
              rootPath
                ? 'Ask AI about your code… (type @ to mention a file)'
                : 'Ask AI about your code…'
            }
            disabled={isLoading}
          />
          {!isLoading && (
            <button
              type="button"
              onClick={() => {
                if (!overridesOpen) {
                  setOverrideMode(mode);
                  setOverrideEffort(ai.effort);
                }
                setOverridesOpen((v) => !v);
              }}
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded text-ide-muted hover:bg-ide-hover hover:text-ide-text',
                overridesOpen && 'bg-ide-hover text-ide-text',
              )}
              aria-label="Send options"
              title="Per-send options (mode + effort)"
            >
              <Settings2 size={14} />
            </button>
          )}
          {isLoading ? (
            <button
              type="button"
              onClick={() => activeSession && abort(activeSession.id)}
              className="flex h-7 w-7 items-center justify-center rounded bg-red-600 text-white hover:opacity-90"
              aria-label="Stop"
            >
              <Square size={12} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void send()}
              disabled={!input.trim()}
              className="flex h-7 w-7 items-center justify-center rounded bg-ide-accent text-white disabled:opacity-40"
              aria-label="Send"
            >
              <Send size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

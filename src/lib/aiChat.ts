import type { AISettings, ChatMode, TokenUsage } from '@/types';

export interface ChatTurn {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ToolStartInfo {
  toolCallId: string;
  name: string;
  input: unknown;
}

export interface ToolEndInfo {
  toolCallId: string;
  content: string;
  isError?: boolean;
  previousContent?: string | null;
}

export interface StreamChatOptions {
  ai: AISettings;
  messages: ChatTurn[];
  signal?: AbortSignal;
  mode?: ChatMode;
  rootPath?: string | null;
  onDelta: (text: string) => void;
  onUsage?: (usage: TokenUsage) => void;
  onToolStart?: (info: ToolStartInfo) => void;
  onToolEnd?: (info: ToolEndInfo) => void;
}

const DEFAULT_BASE_URL = 'https://api.anthropic.com';

function trimSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function resolveBaseUrl(ai: AISettings): string {
  return trimSlash(ai.baseUrl?.trim() || DEFAULT_BASE_URL);
}

function effortToThinkingBudget(effort: AISettings['effort']): number {
  switch (effort) {
    case 'low':
      return 2000;
    case 'medium':
      return 8000;
    case 'high':
      return 16000;
    case 'extra-high':
      return 32000;
    case 'max':
      return 64000;
    default:
      return 0;
  }
}

async function* iterateSse(
  response: Response,
  signal?: AbortSignal,
): AsyncGenerator<string> {
  if (!response.body) throw new Error('Empty response body');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let idx: number;
      while ((idx = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, idx).replace(/\r$/, '');
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        if (line.startsWith('data:')) {
          yield line.slice(5).trim();
        } else if (line.startsWith(':')) {
          continue;
        } else {
          yield line.trim();
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

async function ensureOk(response: Response): Promise<void> {
  if (response.ok) return;
  const text = await response.text().catch(() => '');
  let detail = text;
  try {
    const parsed = JSON.parse(text);
    detail = parsed?.error?.message || parsed?.message || text;
  } catch {}
  throw new Error(`HTTP ${response.status}: ${detail || response.statusText}`);
}

async function streamAnthropic(opts: StreamChatOptions): Promise<void> {
  const { ai, messages, signal, onDelta } = opts;
  const url = `${resolveBaseUrl(ai)}/v1/messages`;

  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n');
  const turns = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role, content: m.content }));

  const thinkingBudget = effortToThinkingBudget(ai.effort);
  const thinkingEnabled = thinkingBudget > 0;
  const maxTokens = thinkingEnabled ? thinkingBudget + 4096 : 4096;

  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': ai.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: ai.model,
      messages: turns,
      ...(system ? { system } : {}),
      max_tokens: maxTokens,
      stream: true,
      ...(thinkingEnabled
        ? { thinking: { type: 'enabled', budget_tokens: thinkingBudget } }
        : {}),
    }),
  });
  await ensureOk(response);

  const usage: TokenUsage = { inputTokens: 0, outputTokens: 0 };

  for await (const data of iterateSse(response, signal)) {
    if (!data || data === '[DONE]') continue;
    try {
      const json = JSON.parse(data);
      if (json.type === 'message_start') {
        const u = json?.message?.usage;
        if (u) {
          usage.inputTokens = u.input_tokens ?? 0;
          usage.outputTokens = u.output_tokens ?? 0;
          if (u.cache_creation_input_tokens != null)
            usage.cacheCreationTokens = u.cache_creation_input_tokens;
          if (u.cache_read_input_tokens != null)
            usage.cacheReadTokens = u.cache_read_input_tokens;
        }
      } else if (json.type === 'content_block_delta') {
        const text = json?.delta?.text;
        if (typeof text === 'string' && text) onDelta(text);
      } else if (json.type === 'message_delta') {
        const u = json?.usage;
        if (u?.output_tokens != null) usage.outputTokens = u.output_tokens;
      } else if (json.type === 'message_stop') {
        opts.onUsage?.(usage);
        return;
      } else if (json.type === 'error') {
        throw new Error(json?.error?.message || 'Anthropic stream error');
      }
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('Anthropic')) throw e;
    }
  }
  opts.onUsage?.(usage);
}

export async function streamChat(opts: StreamChatOptions): Promise<void> {
  if (!opts.ai.apiKey) {
    throw new Error('API key is not configured. Open Settings to add one.');
  }

  if (typeof window !== 'undefined' && window.electronAPI?.ai) {
    return streamViaIpc(opts);
  }

  return streamAnthropic(opts);
}

function streamViaIpc(opts: StreamChatOptions): Promise<void> {
  const api = window.electronAPI!.ai;
  const id = `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const cleanups: Array<() => void> = [];

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      for (const c of cleanups) c();
      fn();
    };

    cleanups.push(api.onData(id, (delta) => opts.onDelta(delta)));
    cleanups.push(
      api.onUsage(id, (usage) => opts.onUsage?.(usage)),
    );
    if (api.onToolStart) {
      cleanups.push(
        api.onToolStart(id, (info) => opts.onToolStart?.(info)),
      );
    }
    if (api.onToolEnd) {
      cleanups.push(
        api.onToolEnd(id, (info) => opts.onToolEnd?.(info)),
      );
    }
    cleanups.push(api.onEnd(id, () => finish(() => resolve())));
    cleanups.push(
      api.onError(id, (message) => finish(() => reject(new Error(message)))),
    );

    const onAbort = () => {
      void api.abort(id);
      finish(() => reject(new DOMException('Aborted', 'AbortError')));
    };
    if (opts.signal) {
      if (opts.signal.aborted) {
        onAbort();
        return;
      }
      opts.signal.addEventListener('abort', onAbort, { once: true });
      cleanups.push(() => opts.signal?.removeEventListener('abort', onAbort));
    }

    api
      .stream({
        id,
        provider: opts.ai.provider,
        apiKey: opts.ai.apiKey,
        baseUrl: opts.ai.baseUrl,
        model: opts.ai.model,
        effort: opts.ai.effort,
        mode: opts.mode,
        rootPath: opts.rootPath ?? null,
        messages: opts.messages,
      })
      .catch((err: unknown) =>
        finish(() =>
          reject(err instanceof Error ? err : new Error(String(err))),
        ),
      );
  });
}


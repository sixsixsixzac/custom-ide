import type { AISettings } from '@/types';

export interface ChatTurn {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface StreamChatOptions {
  ai: AISettings;
  messages: ChatTurn[];
  signal?: AbortSignal;
  onDelta: (text: string) => void;
}

const DEFAULT_BASE_URLS = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com',
  google: 'https://generativelanguage.googleapis.com',
  local: 'http://localhost:11434',
} as const;

function trimSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function resolveBaseUrl(ai: AISettings): string {
  const fallback = DEFAULT_BASE_URLS[ai.provider];
  return trimSlash(ai.baseUrl?.trim() || fallback);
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

async function streamOpenAI(opts: StreamChatOptions): Promise<void> {
  const { ai, messages, signal, onDelta } = opts;
  const url = `${resolveBaseUrl(ai)}/chat/completions`;
  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ai.apiKey}`,
    },
    body: JSON.stringify({
      model: ai.model,
      messages,
      temperature: ai.temperature,
      stream: true,
    }),
  });
  await ensureOk(response);

  for await (const data of iterateSse(response, signal)) {
    if (data === '[DONE]') return;
    try {
      const json = JSON.parse(data);
      const delta = json?.choices?.[0]?.delta?.content;
      if (typeof delta === 'string' && delta) onDelta(delta);
    } catch {}
  }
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
      max_tokens: 4096,
      temperature: ai.temperature,
      stream: true,
    }),
  });
  await ensureOk(response);

  for await (const data of iterateSse(response, signal)) {
    if (!data || data === '[DONE]') continue;
    try {
      const json = JSON.parse(data);
      if (json.type === 'content_block_delta') {
        const text = json?.delta?.text;
        if (typeof text === 'string' && text) onDelta(text);
      } else if (json.type === 'message_stop') {
        return;
      } else if (json.type === 'error') {
        throw new Error(json?.error?.message || 'Anthropic stream error');
      }
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('Anthropic')) throw e;
    }
  }
}

async function streamOllama(opts: StreamChatOptions): Promise<void> {
  const { ai, messages, signal, onDelta } = opts;
  const url = `${resolveBaseUrl(ai)}/api/chat`;
  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: ai.model,
      messages,
      stream: true,
      options: { temperature: ai.temperature },
    }),
  });
  await ensureOk(response);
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
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        try {
          const json = JSON.parse(line);
          const text = json?.message?.content;
          if (typeof text === 'string' && text) onDelta(text);
          if (json?.done) return;
        } catch {}
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export async function streamChat(opts: StreamChatOptions): Promise<void> {
  if (!opts.ai.apiKey && opts.ai.provider !== 'local') {
    throw new Error('API key is not configured. Open Settings to add one.');
  }

  switch (opts.ai.provider) {
    case 'openai':
      return streamOpenAI(opts);
    case 'anthropic':
      return streamAnthropic(opts);
    case 'local':
      return streamOllama(opts);
    case 'google':
      throw new Error('Google provider is not implemented yet.');
    default:
      throw new Error(`Unsupported provider: ${String(opts.ai.provider)}`);
  }
}

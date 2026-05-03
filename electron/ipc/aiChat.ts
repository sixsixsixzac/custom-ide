import { ipcMain, BrowserWindow } from 'electron';
import {
  executeTool,
  toolsForMode,
  type ToolCall,
  type ToolMode,
  type ToolResult,
} from './aiTools';

const pendingQuestions = new Map<string, (answer: string[]) => void>();

interface AIRequest {
  id: string;
  provider: 'anthropic';
  apiKey: string;
  baseUrl: string;
  model: string;
  effort?: 'low' | 'medium' | 'high' | 'extra-high' | 'max';
  mode?: ToolMode;
  rootPath?: string | null;
  messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
}

const DEFAULT_BASE_URL = 'https://api.anthropic.com';

const controllers = new Map<string, AbortController>();

const TAG = '[ai-chat]';

function ts(): string {
  return new Date().toISOString().split('T')[1].replace('Z', '');
}

function shortId(id: string): string {
  return id.length > 16 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

function redactKey(key: string): string {
  if (!key) return '<empty>';
  if (key.length <= 12) return `${key.slice(0, 4)}…`;
  return `${key.slice(0, 8)}…${key.slice(-4)}`;
}

function logInfo(id: string, msg: string, extra?: unknown): void {
  if (extra !== undefined) {
    console.log(`${TAG} ${ts()} [${shortId(id)}] ${msg}`, extra);
  } else {
    console.log(`${TAG} ${ts()} [${shortId(id)}] ${msg}`);
  }
}

function logError(id: string, msg: string, extra?: unknown): void {
  if (extra !== undefined) {
    console.error(`${TAG} ${ts()} [${shortId(id)}] ${msg}`, extra);
  } else {
    console.error(`${TAG} ${ts()} [${shortId(id)}] ${msg}`);
  }
}

const BODY_LOG_LIMIT = 4000;

function logBody(id: string, body: string): void {
  const len = body.length;
  if (len <= BODY_LOG_LIMIT) {
    console.log(`${TAG} ${ts()} [${shortId(id)}] response body (${len} chars):\n${body}`);
  } else {
    const head = body.slice(0, BODY_LOG_LIMIT);
    console.log(
      `${TAG} ${ts()} [${shortId(id)}] response body (${len} chars, first ${BODY_LOG_LIMIT}):\n${head}\n…[${len - BODY_LOG_LIMIT} more chars truncated]`,
    );
  }
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function resolveBaseUrl(req: AIRequest): string {
  return trimSlash(req.baseUrl?.trim() || DEFAULT_BASE_URL);
}

function effortToThinkingBudget(effort: AIRequest['effort']): number {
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

interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens?: number;
  cacheReadTokens?: number;
}

interface ToolStartPayload {
  toolCallId: string;
  name: string;
  input: unknown;
}

interface ToolEndPayload {
  toolCallId: string;
  content: string;
  isError?: boolean;
  previousContent?: string | null;
}

function senderFor(id: string, win: BrowserWindow | null) {
  return {
    delta: (text: string) => {
      if (!text) return;
      win?.webContents.send(`ai:stream:data:${id}`, text);
    },
    usage: (u: TokenUsage) => {
      win?.webContents.send(`ai:stream:usage:${id}`, u);
    },
    toolStart: (p: ToolStartPayload) => {
      win?.webContents.send(`ai:stream:tool:start:${id}`, p);
    },
    toolEnd: (p: ToolEndPayload) => {
      win?.webContents.send(`ai:stream:tool:end:${id}`, p);
    },
    end: () => win?.webContents.send(`ai:stream:end:${id}`),
    error: (message: string) =>
      win?.webContents.send(`ai:stream:error:${id}`, message),
  };
}

async function ensureOk(response: Response, id: string): Promise<void> {
  if (response.ok) return;
  const text = await response.text().catch(() => '');
  logError(id, `non-2xx response body:`, text || '<empty>');
  let detail = text;
  try {
    const parsed = JSON.parse(text);
    detail = parsed?.error?.message || parsed?.message || text;
  } catch {}
  throw new Error(`HTTP ${response.status}: ${detail || response.statusText}`);
}

async function* iterateSse(
  response: Response,
  signal: AbortSignal,
): AsyncGenerator<string> {
  if (!response.body) throw new Error('Empty response body');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let idx: number;
      while ((idx = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, idx).replace(/\r$/, '');
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        if (line.startsWith('data:')) yield line.slice(5).trim();
        else if (!line.startsWith(':')) yield line.trim();
      }
    }
  } finally {
    reader.releaseLock();
  }
}

type AssistantBlock =
  | { type: 'text'; text: string }
  | { type: 'thinking'; thinking: string; signature: string }
  | { type: 'redacted_thinking'; data: string }
  | { type: 'tool_use'; id: string; name: string; input: unknown };

type ApiContent =
  | string
  | Array<
      | AssistantBlock
      | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean }
    >;

interface ApiMessage {
  role: 'user' | 'assistant';
  content: ApiContent;
}

interface StreamOnceResult {
  blocks: AssistantBlock[];
  stopReason: string | null;
  usage: TokenUsage;
  sawUsage: boolean;
}

async function streamOnce(
  req: AIRequest,
  apiMessages: ApiMessage[],
  system: string,
  signal: AbortSignal,
  onTextDelta: (text: string) => void,
  iteration: number,
): Promise<StreamOnceResult> {
  const url = `${resolveBaseUrl(req)}/v1/messages`;

  const thinkingBudget = effortToThinkingBudget(req.effort);
  const thinkingEnabled = thinkingBudget > 0;
  const maxTokens = thinkingEnabled ? thinkingBudget + 4096 : 4096;
  const tools = toolsForMode(req.mode ?? 'agent');

  logInfo(req.id, `POST ${url} (iteration ${iteration})`, {
    model: req.model,
    turns: apiMessages.length,
    system: system.length > 0,
    effort: req.effort ?? 'n/a',
    thinking: thinkingEnabled ? thinkingBudget : 'off',
    tools: tools.length,
    apiKey: redactKey(req.apiKey),
    headers: ['x-api-key', 'anthropic-version: 2023-06-01'],
  });

  const t0 = Date.now();
  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': req.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: req.model,
      messages: apiMessages,
      ...(system ? { system } : {}),
      max_tokens: maxTokens,
      stream: true,
      ...(tools.length > 0 ? { tools } : {}),
      ...(thinkingEnabled
        ? { thinking: { type: 'enabled', budget_tokens: thinkingBudget } }
        : {}),
    }),
  });
  logInfo(
    req.id,
    `response ${response.status} ${response.statusText} (${Date.now() - t0}ms) content-type=${response.headers.get('content-type') ?? 'n/a'}`,
  );
  await ensureOk(response, req.id);

  const blocks: AssistantBlock[] = [];
  const partials: Record<number, { kind: 'text' | 'thinking' | 'tool_use'; jsonBuffer?: string; block: AssistantBlock }> = {};
  const usage: TokenUsage = { inputTokens: 0, outputTokens: 0 };
  let sawUsage = false;
  let stopReason: string | null = null;
  let textChunks = 0;

  for await (const data of iterateSse(response, signal)) {
    if (!data || data === '[DONE]') continue;
    let json: any;
    try {
      json = JSON.parse(data);
    } catch {
      continue;
    }

    if (json.type === 'message_start') {
      const u = json?.message?.usage;
      if (u) {
        sawUsage = true;
        usage.inputTokens = u.input_tokens ?? 0;
        usage.outputTokens = u.output_tokens ?? 0;
        if (u.cache_creation_input_tokens != null)
          usage.cacheCreationTokens = u.cache_creation_input_tokens;
        if (u.cache_read_input_tokens != null)
          usage.cacheReadTokens = u.cache_read_input_tokens;
      }
    } else if (json.type === 'content_block_start') {
      const idx: number = json.index;
      const cb = json.content_block;
      if (cb?.type === 'text') {
        const block: AssistantBlock = { type: 'text', text: '' };
        partials[idx] = { kind: 'text', block };
        blocks.push(block);
      } else if (cb?.type === 'thinking') {
        const block: AssistantBlock = { type: 'thinking', thinking: '', signature: '' };
        partials[idx] = { kind: 'thinking', block };
        blocks.push(block);
      } else if (cb?.type === 'redacted_thinking') {
        const block: AssistantBlock = { type: 'redacted_thinking', data: cb.data ?? '' };
        blocks.push(block);
      } else if (cb?.type === 'tool_use') {
        const block: AssistantBlock = {
          type: 'tool_use',
          id: cb.id,
          name: cb.name,
          input: {},
        };
        partials[idx] = { kind: 'tool_use', jsonBuffer: '', block };
        blocks.push(block);
      }
    } else if (json.type === 'content_block_delta') {
      const idx: number = json.index;
      const partial = partials[idx];
      const delta = json.delta;
      if (!partial || !delta) continue;
      if (delta.type === 'text_delta' && partial.kind === 'text') {
        const text = delta.text ?? '';
        if (text) {
          textChunks++;
          (partial.block as { text: string }).text += text;
          onTextDelta(text);
        }
      } else if (delta.type === 'thinking_delta' && partial.kind === 'thinking') {
        (partial.block as { thinking: string }).thinking += delta.thinking ?? '';
      } else if (delta.type === 'signature_delta' && partial.kind === 'thinking') {
        (partial.block as { signature: string }).signature += delta.signature ?? '';
      } else if (delta.type === 'input_json_delta' && partial.kind === 'tool_use') {
        partial.jsonBuffer = (partial.jsonBuffer ?? '') + (delta.partial_json ?? '');
      }
    } else if (json.type === 'content_block_stop') {
      const idx: number = json.index;
      const partial = partials[idx];
      if (partial?.kind === 'tool_use') {
        const buf = partial.jsonBuffer ?? '';
        try {
          (partial.block as { input: unknown }).input = buf ? JSON.parse(buf) : {};
        } catch (err) {
          logError(req.id, `failed to parse tool_use input json: ${buf}`, err);
          (partial.block as { input: unknown }).input = {};
        }
      }
      delete partials[idx];
    } else if (json.type === 'message_delta') {
      if (typeof json?.delta?.stop_reason === 'string') {
        stopReason = json.delta.stop_reason;
      }
      const u = json?.usage;
      if (u?.output_tokens != null) {
        sawUsage = true;
        usage.outputTokens = u.output_tokens;
      }
    } else if (json.type === 'message_stop') {
      logInfo(
        req.id,
        `message_stop iteration=${iteration} stop_reason=${stopReason ?? 'n/a'} text_chunks=${textChunks} blocks=${blocks.length}`,
      );
      return { blocks, stopReason, usage, sawUsage };
    } else if (json.type === 'error') {
      logError(req.id, `anthropic error event:`, json?.error);
      throw new Error(json?.error?.message || 'Anthropic stream error');
    }
  }

  logInfo(
    req.id,
    `stream ended without message_stop iteration=${iteration} stop_reason=${stopReason ?? 'n/a'}`,
  );
  return { blocks, stopReason, usage, sawUsage };
}

const TOOL_LOOP_MAX = 25;

interface QuestionOption {
  label: string;
  description?: string;
}

function parseQuestionInput(input: unknown): {
  question: string;
  options: QuestionOption[];
  allowMultiple: boolean;
} {
  const obj = (input ?? {}) as {
    question?: unknown;
    options?: unknown;
    allowMultiple?: unknown;
  };
  const question = typeof obj.question === 'string' ? obj.question : '';
  const allowMultiple = obj.allowMultiple === true;
  const options: QuestionOption[] = [];
  if (Array.isArray(obj.options)) {
    for (const opt of obj.options) {
      if (opt && typeof opt === 'object') {
        const o = opt as { label?: unknown; description?: unknown };
        if (typeof o.label === 'string') {
          options.push({
            label: o.label,
            description: typeof o.description === 'string' ? o.description : undefined,
          });
        }
      }
    }
  }
  return { question, options, allowMultiple };
}

async function askUserQuestion(
  call: { id: string; input: unknown },
  signal: AbortSignal,
): Promise<ToolResult> {
  const { question, options, allowMultiple } = parseQuestionInput(call.input);
  if (!question || options.length === 0) {
    return {
      tool_use_id: call.id,
      content:
        'Error: ask_user_question requires "question" and at least one option.',
      is_error: true,
    };
  }

  const answer = await new Promise<string[]>((resolve, reject) => {
    const onAbort = () => {
      pendingQuestions.delete(call.id);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
    pendingQuestions.set(call.id, (a) => {
      signal.removeEventListener('abort', onAbort);
      pendingQuestions.delete(call.id);
      resolve(a);
    });
  });

  if (answer.length === 0) {
    return {
      tool_use_id: call.id,
      content: 'User dismissed the question without selecting an option.',
    };
  }
  const joined = allowMultiple ? answer.join(', ') : answer[0];
  return {
    tool_use_id: call.id,
    content: `User selected: ${joined}`,
  };
}

async function runConversation(
  req: AIRequest,
  signal: AbortSignal,
  send: ReturnType<typeof senderFor>,
): Promise<void> {
  const system = req.messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n');
  const apiMessages: ApiMessage[] = req.messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));

  const totalUsage: TokenUsage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheCreationTokens: 0,
    cacheReadTokens: 0,
  };
  let sawAnyUsage = false;

  const mode: ToolMode = req.mode ?? 'agent';

  for (let iteration = 1; iteration <= TOOL_LOOP_MAX; iteration++) {
    const result = await streamOnce(
      req,
      apiMessages,
      system,
      signal,
      send.delta,
      iteration,
    );
    if (result.sawUsage) {
      sawAnyUsage = true;
      totalUsage.inputTokens += result.usage.inputTokens;
      totalUsage.outputTokens += result.usage.outputTokens;
      if (result.usage.cacheCreationTokens != null)
        totalUsage.cacheCreationTokens =
          (totalUsage.cacheCreationTokens ?? 0) + result.usage.cacheCreationTokens;
      if (result.usage.cacheReadTokens != null)
        totalUsage.cacheReadTokens =
          (totalUsage.cacheReadTokens ?? 0) + result.usage.cacheReadTokens;
    }

    const toolUses = result.blocks.filter(
      (b): b is Extract<AssistantBlock, { type: 'tool_use' }> => b.type === 'tool_use',
    );

    if (result.stopReason !== 'tool_use' || toolUses.length === 0) {
      if (sawAnyUsage) {
        logInfo(req.id, `final usage`, totalUsage);
        send.usage(totalUsage);
      }
      return;
    }

    apiMessages.push({ role: 'assistant', content: result.blocks });

    const toolResults: Array<{
      type: 'tool_result';
      tool_use_id: string;
      content: string;
      is_error?: boolean;
    }> = [];

    for (const call of toolUses) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      send.toolStart({ toolCallId: call.id, name: call.name, input: call.input });
      logInfo(req.id, `tool_use ${call.name}`, call.input);
      let result;
      if (call.name === 'ask_user_question') {
        result = await askUserQuestion(call, signal);
      } else {
        const tc: ToolCall = { id: call.id, name: call.name, input: call.input };
        result = await executeTool(req.rootPath ?? null, tc, mode);
      }
      logInfo(
        req.id,
        `tool_result ${call.name} ${result.is_error ? 'ERROR' : 'ok'} (${result.content.length} chars)`,
      );
      send.toolEnd({
        toolCallId: call.id,
        content: result.content,
        isError: result.is_error,
        ...(result.meta?.previousContent !== undefined
          ? { previousContent: result.meta.previousContent }
          : {}),
      });
      toolResults.push({
        type: 'tool_result',
        tool_use_id: result.tool_use_id,
        content: result.content,
        ...(result.is_error ? { is_error: true } : {}),
      });
    }

    apiMessages.push({ role: 'user', content: toolResults });
  }

  throw new Error(`Tool-use loop exceeded ${TOOL_LOOP_MAX} iterations.`);
}

async function runStream(req: AIRequest, win: BrowserWindow | null): Promise<void> {
  const controller = new AbortController();
  controllers.set(req.id, controller);
  const send = senderFor(req.id, win);
  const t0 = Date.now();

  logInfo(
    req.id,
    `start provider=${req.provider} model=${req.model} baseUrl=${resolveBaseUrl(req)} apiKey=${redactKey(req.apiKey)} messages=${req.messages.length}`,
  );

  try {
    if (!req.apiKey) {
      throw new Error('API key is not configured. Open Settings to add one.');
    }
    await runConversation(req, controller.signal, send);
    logInfo(req.id, `done (${Date.now() - t0}ms)`);
    send.end();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      logInfo(req.id, `aborted (${Date.now() - t0}ms)`);
      send.end();
      return;
    }
    const message = error instanceof Error ? error.message : 'Unknown error';
    logError(req.id, `failed (${Date.now() - t0}ms): ${message}`);
    send.error(message);
  } finally {
    controllers.delete(req.id);
  }
}

export function registerAIChatHandlers(): void {
  ipcMain.handle('ai:stream', async (event, req: AIRequest) => {
    if (!req?.id) throw new Error('Missing request id');
    const win = BrowserWindow.fromWebContents(event.sender);
    void runStream(req, win);
    return true;
  });

  ipcMain.handle('ai:stream:abort', (_event, id: string) => {
    const controller = controllers.get(id);
    if (controller) {
      logInfo(id, `abort requested by renderer`);
      controller.abort();
    }
    return true;
  });

  ipcMain.handle(
    'ai:question:answer',
    (_event, payload: { toolCallId: string; answer: string[] }) => {
      const resolver = pendingQuestions.get(payload?.toolCallId ?? '');
      if (!resolver) return false;
      const answer = Array.isArray(payload.answer) ? payload.answer : [];
      resolver(answer);
      return true;
    },
  );
}

export function disposeAIChatHandlers(): void {
  for (const controller of controllers.values()) controller.abort();
  controllers.clear();
  pendingQuestions.clear();
}

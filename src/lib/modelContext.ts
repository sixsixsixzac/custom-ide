const EXACT: Record<string, number> = {
  'gpt-3.5-turbo': 16_385,
  'gpt-3.5-turbo-16k': 16_385,
  'gpt-4': 8_192,
  'gpt-4-32k': 32_768,
  'gpt-4-turbo': 128_000,
  'gpt-4-turbo-preview': 128_000,
  'gpt-4o': 128_000,
  'gpt-4o-mini': 128_000,
  'gpt-4.1': 1_047_576,
  'gpt-4.1-mini': 1_047_576,
  'gpt-4.1-nano': 1_047_576,
  'gpt-5': 400_000,
  'gpt-5-mini': 400_000,
  'gpt-5-nano': 400_000,
  'o1': 200_000,
  'o1-mini': 128_000,
  'o1-preview': 128_000,
  'o3': 200_000,
  'o3-mini': 200_000,
  'o4-mini': 200_000,

  'claude-opus-4-7': 1_000_000,
  'claude-opus-4-6': 1_000_000,
  'claude-opus-4-5': 1_000_000,
  'claude-opus-4-1': 200_000,
  'claude-opus-4': 200_000,
  'claude-sonnet-4-6': 1_000_000,
  'claude-sonnet-4-5': 1_000_000,
  'claude-sonnet-4': 1_000_000,
  'claude-haiku-4-5': 200_000,
  'claude-haiku-4-5-20251001': 200_000,
  'claude-3-7-sonnet-latest': 200_000,
  'claude-3-5-sonnet-latest': 200_000,
  'claude-3-5-sonnet-20241022': 200_000,
  'claude-3-5-haiku-latest': 200_000,
  'claude-3-opus-latest': 200_000,
  'claude-3-sonnet-20240229': 200_000,
  'claude-3-haiku-20240307': 200_000,

  'gemini-2.5-pro': 1_048_576,
  'gemini-2.5-flash': 1_048_576,
  'gemini-2.5-flash-lite': 1_048_576,
  'gemini-2.0-pro': 2_097_152,
  'gemini-2.0-flash': 1_048_576,
  'gemini-2.0-flash-lite': 1_048_576,
  'gemini-1.5-pro': 2_097_152,
  'gemini-1.5-flash': 1_048_576,
  'gemini-1.5-flash-8b': 1_048_576,

  'llama3': 8_192,
  'llama3.1': 131_072,
  'llama3.2': 131_072,
  'llama3.3': 131_072,
  'qwen2.5': 131_072,
  'qwen2.5-coder': 131_072,
  'qwen3': 131_072,
  'codellama': 16_384,
  'mistral': 32_768,
  'mistral-large': 131_072,
  'mistral-large-2': 131_072,
  'mixtral': 32_768,
  'mixtral-8x22b': 65_536,
  'deepseek-coder': 16_384,
  'deepseek-v3': 131_072,
  'deepseek-r1': 131_072,
  'phi3': 131_072,
  'phi3-mini': 131_072,
  'phi3-medium': 131_072,
  'phi4': 16_384,
};

function fallbackByFamily(model: string): number {
  const m = model.toLowerCase();
  if (m.includes('[1m]') || m.endsWith('-1m') || m.includes('1m-')) return 1_000_000;
  if (m.includes('gemini')) {
    if (m.includes('1.5-pro') || m.includes('2.0-pro')) return 2_097_152;
    return 1_048_576;
  }
  if (
    m.includes('claude-sonnet-4-6') ||
    m.includes('claude-sonnet-4-5') ||
    m.includes('claude-sonnet-4') ||
    m.includes('claude-opus-4-7') ||
    m.includes('claude-opus-4-6') ||
    m.includes('claude-opus-4-5')
  )
    return 1_000_000;
  if (m.includes('claude-opus-4') || m.includes('claude-haiku-4')) return 200_000;
  if (m.includes('claude-3')) return 200_000;
  if (m.includes('claude')) return 200_000;
  if (m.startsWith('gpt-5')) return 400_000;
  if (m.startsWith('gpt-4.1')) return 1_047_576;
  if (m.startsWith('gpt-4o')) return 128_000;
  if (m.startsWith('gpt-4-turbo')) return 128_000;
  if (m.startsWith('gpt-4')) return 8_192;
  if (m.startsWith('gpt-3.5')) return 16_385;
  if (m.startsWith('o1') || m.startsWith('o3') || m.startsWith('o4')) return 200_000;
  if (m.includes('llama3.1') || m.includes('llama3.2') || m.includes('llama3.3')) return 131_072;
  if (m.includes('llama3')) return 8_192;
  if (m.includes('qwen')) return 131_072;
  if (m.includes('codellama')) return 16_384;
  if (m.includes('mistral-large') || m.includes('mixtral-8x22')) return 131_072;
  if (m.includes('mistral') || m.includes('mixtral')) return 32_768;
  if (m.includes('deepseek-coder')) return 16_384;
  if (m.includes('deepseek')) return 131_072;
  if (m.includes('phi3') || m.includes('phi-3')) return 131_072;
  if (m.includes('phi4') || m.includes('phi-4')) return 16_384;
  return 128_000;
}

export function modelContextWindow(model: string): number {
  if (!model) return 128_000;
  const trimmed = model.trim();
  if (EXACT[trimmed] != null) return EXACT[trimmed];
  const lower = trimmed.toLowerCase();
  if (EXACT[lower] != null) return EXACT[lower];
  const stripped = lower.replace(/\[1m\]$/, '').replace(/-1m$/, '');
  if (stripped !== lower) {
    if (EXACT[stripped] != null) return Math.max(EXACT[stripped], 1_000_000);
    return 1_000_000;
  }
  return fallbackByFamily(lower);
}

import type { AIProvider } from '@/types';

export const providerModels: Record<AIProvider, string[]> = {
  anthropic: [
    'claude-opus-4-7',
    'claude-opus-4-5',
    'claude-sonnet-4-6',
    'claude-haiku-4-5-20251001',
    'claude-3-5-sonnet-latest',
    'claude-3-opus-latest',
  ],
};

export const providerLabel: Record<AIProvider, string> = {
  anthropic: 'Anthropic',
};


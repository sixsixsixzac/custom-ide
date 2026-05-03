export interface FileNode {
  id: string;
  name: string;
  type: 'file' | 'folder';
  path: string;
  children?: FileNode[];
  language?: string;
}

export interface OpenTab {
  id: string;
  name: string;
  path: string;
  language: string;
  content: string;
  dirty: boolean;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens?: number;
  cacheReadTokens?: number;
}

export interface ToolCallDisplay {
  id: string;
  name: string;
  input: unknown;
  status: 'running' | 'done' | 'error';
  result?: string;
  previousContent?: string | null;
  startedAt: number;
  endedAt?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  usage?: TokenUsage;
  toolCalls?: ToolCallDisplay[];
}

export type ChatMode = 'agent' | 'ask' | 'plan';

export type Effort = 'low' | 'medium' | 'high' | 'extra-high' | 'max';

export type AIProvider = 'anthropic';

export type Theme = 'dark' | 'light' | 'high-contrast' | 'monokai' | 'dracula';

export interface ThemeColors {
  bg: string;
  panel: string;
  sidebar: string;
  activitybar: string;
  border: string;
  accent: string;
  text: string;
  muted: string;
  hover: string;
  selected: string;
  tabActive: string;
  tabInactive: string;
  statusbar: string;
  terminal: string;
}

export interface AISettings {
  provider: AIProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
  effort: Effort;
  [key: string]: unknown;
}

export interface UISettings {
  sidebarWidth: number;
  fileTreeIconSize: number;
  fileTreeFontSize: string;
  fileTreeItemPadding: string;
  fileTreeGap: string;
  theme: Theme;
  showFileTree: boolean;
  showChatPanel: boolean;
  showTerminal: boolean;
  [key: string]: unknown;
}

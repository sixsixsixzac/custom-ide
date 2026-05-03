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

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
}

export type AIProvider = 'openai' | 'anthropic' | 'google' | 'local';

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
  temperature: number;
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

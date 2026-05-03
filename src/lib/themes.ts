import type { ThemeColors } from '@/types';

export const themes: Record<string, ThemeColors> = {
  dark: {
    bg: '#1e1e1e',
    panel: '#252526',
    sidebar: '#252526',
    activitybar: '#333333',
    border: '#3c3c3c',
    accent: '#007acc',
    text: '#cccccc',
    muted: '#858585',
    hover: '#2a2d2e',
    selected: '#37373d',
    tabActive: '#1e1e1e',
    tabInactive: '#2d2d2d',
    statusbar: '#007acc',
    terminal: '#1e1e1e',
  },
  light: {
    bg: '#ffffff',
    panel: '#f3f3f3',
    sidebar: '#f3f3f3',
    activitybar: '#2c2c2c',
    border: '#e4e4e4',
    accent: '#0066b8',
    text: '#333333',
    muted: '#616161',
    hover: '#e8e8e8',
    selected: '#e4e6f1',
    tabActive: '#ffffff',
    tabInactive: '#ececec',
    statusbar: '#007acc',
    terminal: '#ffffff',
  },
  'high-contrast': {
    bg: '#000000',
    panel: '#000000',
    sidebar: '#000000',
    activitybar: '#000000',
    border: '#ffffff',
    accent: '#ffff00',
    text: '#ffffff',
    muted: '#ffffff',
    hover: '#333333',
    selected: '#ffff00',
    tabActive: '#000000',
    tabInactive: '#000000',
    statusbar: '#ffffff',
    terminal: '#000000',
  },
  monokai: {
    bg: '#272822',
    panel: '#1e1f1c',
    sidebar: '#1e1f1c',
    activitybar: '#272822',
    border: '#3e3d32',
    accent: '#a6e22e',
    text: '#f8f8f2',
    muted: '#75715e',
    hover: '#3e3d32',
    selected: '#49483e',
    tabActive: '#272822',
    tabInactive: '#1e1f1c',
    statusbar: '#a6e22e',
    terminal: '#272822',
  },
  dracula: {
    bg: '#282a36',
    panel: '#21222c',
    sidebar: '#21222c',
    activitybar: '#282a36',
    border: '#44475a',
    accent: '#bd93f9',
    text: '#f8f8f2',
    muted: '#6272a4',
    hover: '#44475a',
    selected: '#44475a',
    tabActive: '#282a36',
    tabInactive: '#21222c',
    statusbar: '#bd93f9',
    terminal: '#282a36',
  },
};

export function applyTheme(theme: string): void {
  const colors = themes[theme] || themes.dark;
  const root = document.documentElement;

  Object.entries(colors).forEach(([key, value]) => {
    root.style.setProperty(`--ide-${key}`, value);
  });
}

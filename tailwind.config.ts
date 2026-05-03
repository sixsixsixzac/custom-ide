import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        ide: {
          bg: 'var(--ide-bg, #1e1e1e)',
          panel: 'var(--ide-panel, #252526)',
          sidebar: 'var(--ide-sidebar, #252526)',
          activitybar: 'var(--ide-activitybar, #333333)',
          border: 'var(--ide-border, #3c3c3c)',
          accent: 'var(--ide-accent, #007acc)',
          text: 'var(--ide-text, #cccccc)',
          muted: 'var(--ide-muted, #858585)',
          hover: 'var(--ide-hover, #2a2d2e)',
          selected: 'var(--ide-selected, #37373d)',
          tabActive: 'var(--ide-tabActive, #1e1e1e)',
          tabInactive: 'var(--ide-tabInactive, #2d2d2d)',
          statusbar: 'var(--ide-statusbar, #007acc)',
          terminal: 'var(--ide-terminal, #1e1e1e)',
        },
      },
      fontFamily: {
        mono: ['Consolas', 'Menlo', 'Monaco', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;

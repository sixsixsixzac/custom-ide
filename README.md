# Custom IDE

AI-powered desktop IDE built with **Electron + Next.js 16 + TypeScript**.

## Tech Stack

- **Desktop**: Electron 28
- **Framework**: Next.js 16 (App Router, static export)
- **UI**: React 19 + Tailwind CSS
- **Editor**: Monaco Editor
- **Terminal**: xterm.js (UI; node-pty integration pending)
- **State**: Zustand
- **Icons**: Lucide React

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Run dev (starts Next.js + Electron)
npm run dev
```

Next.js will start on `http://localhost:3000` and Electron will open a window pointing to it.

## Scripts

| Script | Description |
|---|---|
| `npm run dev` | Run Next.js + Electron concurrently |
| `npm run dev:next` | Next.js only (browser preview) |
| `npm run build:next` | Static export of the Next.js app |
| `npm run build:electron` | Compile Electron TS → JS |
| `npm run build` | Full production build + electron-builder |
| `npm run typecheck` | TypeScript check (no emit) |

## Project Structure

```
custom-ide/
├── electron/              # Electron main + preload (TypeScript)
│   ├── main.ts
│   ├── preload.ts
│   └── tsconfig.json
├── src/
│   ├── app/               # Next.js App Router
│   │   ├── layout.tsx
│   │   ├── page.tsx       # Main IDE shell
│   │   └── globals.css
│   ├── components/
│   │   ├── layout/        # Header, ActivityBar, StatusBar
│   │   ├── editor/        # Monaco + Tabs
│   │   ├── file-tree/     # File explorer
│   │   ├── terminal/      # xterm.js terminal
│   │   ├── chat/          # AI chat panel
│   │   └── settings/      # Settings modal (API keys)
│   ├── stores/            # Zustand stores
│   ├── types/             # TS types
│   └── lib/               # Utilities
├── next.config.js
├── tailwind.config.ts
├── tsconfig.json
└── package.json
```

## Current Status (UI Phase)

✅ Complete UI shell with VS Code–style layout
✅ Resizable panels (Activity Bar / Sidebar / Editor / Terminal / Chat)
✅ Monaco Editor with tabs and dirty state
✅ File tree with expand/collapse + opens files in editor
✅ xterm.js terminal (echo input, no shell yet)
✅ AI chat panel with mock responses
✅ Settings modal with API key + provider/model selection
✅ Electron window with custom titlebar overlay

## Roadmap

- [ ] Real file system IPC (open folder, read/write files, watch)
- [ ] node-pty terminal integration
- [ ] AI provider integration (OpenAI / Anthropic / Gemini / Ollama)
- [ ] Encrypted API key storage via electron-store
- [ ] LSP integration for autocomplete + diagnostics
- [ ] Git integration
- [ ] Inline AI suggestions
- [ ] Command palette

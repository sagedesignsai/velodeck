# VeloDeck — Agent & Engineering Guide

This repository is an **API-first, cross-platform AI MIDI Studio** built with Next.js 16, AI SDK v7, Shadcn UI (Base UI), Drizzle + Neon Postgres, BetterAuth, and a stateless Python FastMCP server.

## Core Architectural Rules

1. **API-First Backend (Zero Server Actions):**
   - All client-server mutations and AI streams MUST use Next.js App Router Route Handlers (`apps/web/src/app/api/*`).
   - Never add `"use server"` Server Actions—Web, PWA, and Tauri WebViews share the exact same HTTP + Bearer/Cookie API surface.
2. **Stateless Python MCP (`services/midi-mcp`) vs. Next.js Ownership:**
   - `services/midi-mcp` is **stateless**: it performs deterministic music theory, DAW note remapping, and MIDI binary synthesis (`mido` / `pretty_midi`), returning `.mid` bytes/base64, `previewNotes`, and `dawMappingMeta`.
   - `apps/web` owns **all** Neon Postgres writes (`projects`, `midiArtifacts`, `studioGuides`, `chatMessages`) and Cloudflare R2 uploads via AI SDK v7 `toolsContext`.
   - Never duplicate DAW mapping constants—`packages/shared/src/daw-mappings.json` is the single source of truth for both TypeScript and Python.
3. **AI SDK v7 Conventions (`ai@^7`, `@ai-sdk/react@^4`, `@ai-sdk/mcp`):**
   - Use `ToolLoopAgent`, `instructions`, `runtimeContext`, `toolsContext`, `isStepCount`, `onEnd`, and `createUIMessageStreamResponse`.
   - Always verify `projectId` ownership against `session.user.id` before invoking `ToolLoopAgent`.
   - Always close `midiMcpClient` in `onEnd` / error paths.
   - Local DAW filesystem writes (Tauri desktop) must be modeled as approval-gated client tools (`toolApproval`), never server-side `fs` writes.
4. **UI System (`@velodeck/ui` — Base UI + Tailwind v4):**
   - All Shadcn components live in `packages/ui/src/components/` (`style: base-lyra`, `baseColor: mist`, `iconLibrary: tabler`).
   - Import UI components from `@velodeck/ui/components/<name>` and `cn` from `@velodeck/ui/lib/utils`.
   - Because this project uses **Base UI** (`@base-ui/react`), use `render={<Component />}` instead of Radix `asChild`, and use `toast` (not `sonner`).
   - Use semantic Tailwind v4 tokens (`bg-background`, `text-muted-foreground`, `bg-studio-card`, `text-track-drums`, etc.) in `apps/web/src/app/globals.css`.
5. **Tauri v2 Desktop vs. Mobile:**
   - `tauri-plugin-drag` and the `360px` PiP HUD are **desktop-only** (`#[cfg(desktop)]`); pre-download `.mid` files to `appCacheDir` before initiating OS drag-out.
   - Mobile targets (iOS/Android) use `navigator.share({ files })` (with pre-cached `Blob`s so user-gesture activation is preserved) or native share sheets.
   - Authenticate Tauri WebViews using BetterAuth `bearer()` tokens stored in OS Keychain.

## Verification Commands
Run from `/data/projects/velodeck`:
- `pnpm typecheck`
- `pnpm lint`
- `pnpm build`

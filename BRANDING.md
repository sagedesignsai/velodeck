# VeloDeck — Brand Identity & Design System

> **Tagline:** *From first idea to finished track in one flight.*

## 1. Name Rationale
**VeloDeck** combines **MIDI Velocity** (musical feel, dynamics, and speed from idea to arrangement) with **Flight-Deck** (the optional handoff guide for finishing a track in another app). VeloDeck is a browser music studio first; DAW support is an export option.

- **Package Scope:** `@velodeck/*`
- **Desktop URL Scheme (Tauri Deep Link):** `velodeck://auth/callback`

## 2. Logo Elements
- **Icon Mark (`assets/logo-mark.svg`):** Rounded-square dark studio tile (`#0E1015`) housing four stacked MIDI piano-roll bars in the four semantic track colors, bisected by a crisp playhead cursor.
- **Wordmark (`assets/logo-wordmark.svg`):** Geometric sans-serif `Velo` (`#F8FAFC`) + `Deck` (`#10B981` Emerald Mint) at `-0.03em` tracking.

## 3. Color System (Tailwind v4 OKLCH + Hex Reference)

The shadcn semantic variables in `apps/web/src/app/globals.css` are the source of truth for surfaces, text, borders, and actions. Their values change with the active light/dark theme. Studio utility names alias those same semantic roles rather than defining a separate surface palette.

| Role | Token | Hex Reference | OKLCH |
| :--- | :--- | :--- | :--- |
| **Primary / Melody** | `--primary` / `--track-melody` | `#10B981` | `oklch(0.696 0.17 162.48)` |
| **Drums Track** | `--track-drums` | `#F59E0B` | `oklch(0.769 0.188 70.08)` |
| **Bass Track** | `--track-bass` | `#8B5CF6` | `oklch(0.606 0.25 292.72)` |
| **Chords Track** | `--track-chords` | `#3B82F6` | `oklch(0.623 0.214 259.81)` |
| **FX Track** | `--track-fx` | `#06B6D4` | `oklch(0.715 0.143 215.22)` |

Studio surfaces alias `--background`, `--card`, `--muted`, `--border`, `--foreground`, and `--muted-foreground` for the canvas, card, elevated, border, foreground, and muted roles respectively. Track colors are role-specific accents shared by UI and canvas renderers; use the corresponding `track-*` Tailwind token or CSS variable rather than duplicating color values.

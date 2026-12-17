# VeloDeck — Brand Identity & Design System

> **Tagline:** *From vibe to DAW-ready MIDI in one flight.*

## 1. Name Rationale
**VeloDeck** combines **MIDI Velocity** (musical feel, dynamics, and speed from idea to arrangement) with **Flight-Deck** (the step-by-step co-producer checklist that guides beginners inside FL Studio, FL Studio Mobile, and GarageBand).

- **Package Scope:** `@velodeck/*`
- **Desktop URL Scheme (Tauri Deep Link):** `velodeck://auth/callback`

## 2. Logo Elements
- **Icon Mark (`assets/logo-mark.svg`):** Rounded-square dark studio tile (`#0E1015`) housing four stacked MIDI piano-roll bars in the four semantic track colors, bisected by a crisp playhead cursor.
- **Wordmark (`assets/logo-wordmark.svg`):** Geometric sans-serif `Velo` (`#F8FAFC`) + `Deck` (`#10B981` Emerald Mint) at `-0.03em` tracking.

## 3. Color System (Tailwind v4 OKLCH + Hex Reference)
| Role | Token | Hex | OKLCH |
| :--- | :--- | :--- | :--- |
| **Studio Canvas** | `--bg-studio` | `#0E1015` | `oklch(0.168 0.012 264)` |
| **Elevated Card** | `--bg-card` | `#161922` | `oklch(0.212 0.018 264)` |
| **Subtle Border** | `--border-subtle` | `#252A37` | `oklch(0.285 0.024 264)` |
| **Drums Track** | `--track-drums` | `#F59E0B` | `oklch(0.769 0.188 70.08)` |
| **Bass Track** | `--track-bass` | `#8B5CF6` | `oklch(0.606 0.25 292.72)` |
| **Chords Track** | `--track-chords` | `#3B82F6` | `oklch(0.623 0.214 259.81)` |
| **Melody Track** | `--track-melody` | `#10B981` | `oklch(0.696 0.17 162.48)` |

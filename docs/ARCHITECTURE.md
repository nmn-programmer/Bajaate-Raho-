# Bajaate Raho — Architecture & Code Quality Guidelines

## Overview
Bajaate Raho is a web and Tauri desktop audio player built with Next.js 15, React 19, Tailwind CSS 4, Web Audio DSP, and a Rust native layer.

---

## 1. File Size and Component Splitting Policy (U-06)
- **Soft Limit:** 600 lines per component file.
- **Hard Limit:** 1,000 lines for newly authored code.
- **Policy on Refactoring:** Avoid speculative mega-refactors. When modifying or extending existing features, isolate and extract sub-components into `components/<feature>/...` with explicitly typed props and no regression in behavior.
- **Dynamic Imports:** Heavy workspace views, dialogs, and full-screen player canvases are loaded dynamically via `next/dynamic` with `{ ssr: false }` to minimize first-load JavaScript below 250 kB.

---

## 2. Accessibility & Quality Constitution
- **Icon Buttons:** All icon-only buttons must include an explicit `aria-label` or `title` in sentence case describing the intended action (e.g. `aria-label="Play Next"`).
- **Interactive Elements:** Non-button clickable elements must specify an appropriate `role` (e.g. `role="group"` or `role="presentation"`).
- **Stable React Keys:** Lists never use raw array index keys. Use composite stable keys (`${id}:${index}` or unique composite properties).
- **Minimum Text Size:** Standardized to `--text-2xs: 0.6875rem` (11 px) via `@theme` utility `text-2xs`. Sub-11px font sizes are disallowed.
- **Pinch-Zoom:** Standard viewport configuration preserving `initialScale: 1` and `viewportFit: 'cover'`, with input focus zoom prevention via coarse-pointer CSS.

---

## 3. AI Requests & Key Security
- AI keys are entered by the user and stored in the local application settings. Playlist shard requests send the selected key to the same-origin Next.js route, which calls Google Gemini; the repository does not supply a server key fallback.
- Do not log or persist request keys on the server. Keep error logging redacted and avoid including key values in diagnostics.
- `GEMINI_API_KEY` is only read by the optional local playlist evaluation script. It is not a runtime server fallback.
- Failover logs and cooldown periods are managed in local store state with exponential backoff and rate-limit mitigation.

---

## 4. Quick Map for Future Changes

- `app/page.tsx` owns the main app shell, global overlays, and workspace navigation.
- `components/workspace/` contains each workspace screen. `WorkspaceViewTransition.tsx` keeps the current screen and its exit animation mounted, then releases idle screens according to the Memory Saver setting.
- `components/settings/` contains the panels used by the existing Playback, Audio Engine, Appearance, Local Data, and System categories. Put a control in the category that describes what the setting changes.
- `lib/store/core.ts` defines default app state. Feature actions live in `lib/store/slices/`, and UI reads them through `lib/store/playerStore.ts`.
- `lib/storage/indexedDb.ts` owns browser-side persistence. Add new saved settings to the shared customization type and defaults so old installs receive a safe default.
- `lib/audio/` contains browser playback and shared audio helpers. `lib/native/nativeAudioBridge.ts` connects the UI to Tauri commands, while `src-tauri/src/` contains native Rust behavior.
- `lib/theme/colorMode.ts` resolves fixed and system-adaptive color modes. `app/globals.css` defines the matching color tokens and theme surfaces.
- `app/api/` is the Next.js web server route tree. Normal web builds use standalone server output; static Tauri exports temporarily move this folder because Next.js cannot export server handlers as static files.

### Playback and Memory Boundaries

Music state and audio engines live outside workspace screens. Unmounting an inactive screen should release that screen's UI and effects without stopping playback. When adding an effect to a screen, return cleanup for timers, listeners, observers, and media resources so Memory Saver can release them.

Memory Saver uses the same React lifecycle in the browser and in Tauri WebViews on Windows, macOS, and Linux. It keeps the active screen and a short transition mounted, then unmounts inactive screens after 10 seconds. The operating system may reclaim released process memory later, so compare runtime measurements before making numeric RAM claims.

### Build Entry Points

- Web production build: `npm run build`
- Tauri desktop build for the current host: `npm run tauri:build`
- Platform-specific native packages must be built on a compatible host toolchain unless a configured cross-build workflow is used.
- `npm run build:tauri` safely stages API handlers out of the App Router and restores them after the static frontend export. If a build is interrupted, run it again to recover the source folder; if both source and staging folders exist, inspect them before proceeding.

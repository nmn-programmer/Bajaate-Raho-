# Bajaate Raho Project Guide

Read this file before changing the repository. It is the canonical guide for developers and coding agents; the other agent files in this repository only point here.

## Project Overview

Bajaate Raho is a responsive music player and personal audio library for modern web browsers and Tauri desktop. It uses Next.js 15, React 19, TypeScript, Tailwind CSS 4, Web Audio, and a Rust/Tauri native layer. Main features include local and remote libraries, playlists, synced lyrics, playback DSP, AI-assisted music tools, keyboard controls, and user-adjustable performance settings.

The npm package is deliberately marked `private`. The project is published as source on GitHub; it is not intended to be published to the npm registry.

## Architecture Map

```text
app/                         Next.js pages, root layout, and web API routes
components/                  Player, settings, dialogs, workspace screens, and shared UI
docs/                        Architecture, import reliability, and design guidance
e2e/                         Playwright browser flows
hooks/                       Shared React hooks
lib/audio/                   Browser audio engine, DSP, metadata, and visualizers
lib/ai/                      AI providers, playlist generation, and key handling
lib/smart-id/                 Music metadata identification and background batch jobs
lib/native/                  Tauri detection, filesystem/audio bridges, and IPC helpers
lib/storage/                 IndexedDB and local file persistence
lib/store/                   In-memory app state and feature action slices
lib/theme/                   System and user color-mode resolution
scripts/                     Build helpers, focused checks, tests, and packaging tools
src-tauri/src/               Rust commands, audio engine, filesystem, and desktop services
types/                       Shared TypeScript data and API types
public/                      Icons, manifest, service worker, and static assets
```

### Main Data Flow

- `app/layout.tsx` owns document metadata, global providers, theme startup, and service worker setup (`components/ServiceWorkerListener.tsx` skips registration outside production and avoids reloading on first-time `clients.claim()`). `app/error.tsx` and `app/global-error.tsx` provide resilient recovery boundaries. `app/page.tsx` coordinates the workspace, navigation, and global overlays.
- `components/workspace/` renders the active screen. Settings are grouped in `components/settings/` and mounted by the workspace settings view.
- `lib/store/core.ts` defines app state, pending-play cancellation (`cancelPendingPlayAttempts`), and update helpers. Domain actions live in `lib/store/slices/`; `lib/store/playerStore.ts` is the UI-facing store entry point (exporting `usePlayerStore` and `usePlayerActions` so action-only callers do not trigger unnecessary state re-renders, and SSR-safe client hydration checks use `lib/hooks/useIsClient.ts`).
- Library imports (`lib/store/slices/librarySlice.ts`, `lib/library/importProgress.ts`) commit changes directly to IndexedDB and the live store without reloading the page (`forceReload` defaults to `false`), keeping active playback and workspace state intact. `src-tauri/src/folder_watcher.rs` blocks with zero idle wakeups between filesystem events.
- Playback is managed outside workspace screens. Browser playback uses `lib/audio/`; Tauri desktop audio crosses `lib/native/` into commands registered in `src-tauri/src/main.rs` and implemented in Rust modules such as `audio_engine.rs` and `buffered_source.rs` (`BufferedDspSource` runs disk I/O, decoding, and DSP on a background producer thread feeding a bounded PCM ring buffer so the real-time audio callback never blocks). `tray_sleep.rs` emits `"desktop-window-state"` so `useBackgroundPowerOptimizer` suspends WebView timers/visualizers when minimized or hidden to tray, and skips memory-trim calls while native audio is actively playing. Windows trims the process working set; Linux GNU/glibc releases unused allocator pages with `malloc_trim(0)`. `AudioVisualizer` also detaches its rendering loop while the app window is unfocused. `startNativeAudioSync` stops polling when paused so idle sessions make zero IPC calls. Local Tauri files (`filePath`, `local_dir`, `local://`, `device://`) bypass WebView precaching (`lib/audio/precache.ts`) and use native LUFS/gapless preload paths. Cover LRU lookups (`lib/audio/covers.ts`) deduplicate concurrent loads, artwork palettes (`lib/audio/colorExtractor.ts`) are LRU-bounded, and synthetic waveform envelopes stay in memory (`lib/audio/waveformCache.ts`) rather than bloating `localStorage`. Media buttons use explicit play/pause/toggle actions through `media_controls.rs` and `lib/audio/mediaControlActions.ts`.
- Queue rows in `components/queue/QueueList.tsx` use `components/ui/sortable/SortableList.tsx` for direct upcoming-track drag-and-drop and keyboard reordering; row drag/remove controls reveal on hover or keyboard focus, while touch dragging and the row's More options remain available without a hover state. Queue mutations stay in `lib/store/slices/queueSlice.ts` so persistence is unchanged.
- Desktop audio exports use `lib/audio/tagParser.ts` to select a local file, verified offline cache, or direct stream, then call the native `export_audio_with_tags` command in `src-tauri/src/tag_writer.rs`. Native streaming copies in bounded chunks, preserves the source container, embeds tags only in supported containers, and archives an overwritten destination in a sibling `duplicates/` folder. Keep download success, cancellation, and error notifications owned by the shared exporter so callers cannot show a false success.
- `lib/smart-id/backgroundBatchTasks.ts` owns batch identification and unsaved-tag saves so they continue when the Tag screen unmounts. `components/BackgroundTagTaskStatus.tsx` is mounted by `app/page.tsx` and shows truthful progress and a stop action. Batch saves use `deviceSyncEngine.rewriteBatch`, which archives desktop originals before writing replacements.
- Browser library data and preferences use `lib/storage/indexedDb.ts`. Keep its database version and upgrade path intact when changing persisted data.
- `lib/network/onlineAvailability.ts` provides shared offline explanations and guards; `playbackSlice` owns the single browser/Tauri online-state listener. Keep local playback, cached artwork, saved lyrics, and the offline vault available when network-only actions are disabled. `src-tauri/src/startup.rs` owns persistent Windows/Linux sign-in registration and hidden-start preferences, while `tray_sleep.rs` builds stable tray action IDs and syncs its playback/mute labels from the UI.
- The Next.js App Router discovers web handlers only under `app/api/`. These handlers run with a Next.js server and are included in the normal standalone web build.
- Tauri packages a static frontend. `scripts/build-tauri-frontend.js` temporarily moves `app/api/` out of the route tree for static export, then restores it. If interrupted, the next run recovers the folder. If both `app/api/` and `api_routes_backup/` exist, the script stops rather than overwrite either.

## Run, Build, Test, and Lint

Use Node.js 20 or 22 and npm. `package-lock.json` is the only supported lockfile.

```bash
npm ci                         # Install the locked dependency tree
npm run dev                    # Start the web app at http://localhost:3000
npm run build                  # Build the standalone Next.js web app
npm start                      # Run the production web server after building
npx tsc --noEmit               # Type check
npm run lint                   # ESLint
npm audit                      # Check direct and transitive dependency advisories
npm run check:design           # Design-token and style checks
npm run test:ai                # AI and playlist core tests
npm run test:media-controls    # Browser and OS play/pause action routing
npm run test:network           # Shared online-only feature policies and offline explanations
npm run test:store             # Store selector stability and action-hook regression checks
npm run test:imports           # Storage, import, scanning, and playlist checks
npx playwright install chromium
npm run test:e2e               # Browser boot, playback, metadata, and queue flows (fails on page/console errors)
npm run verify                 # Typegen, type check, lint, design checks, AI/media-control/store tests, and web build
npm run tauri:dev              # Run the native desktop app in development
npm run tauri:build            # Build the native package for the current host
```

Tauri packaging needs the Rust stable toolchain and platform development libraries. See the platform commands in `README.md`. Tauri's configured bundles currently target Windows NSIS and Linux AppImage/DEB; builds must run on a compatible host. Do not claim a macOS installer is configured without adding and verifying that target.

## Conventions

- Keep files in the existing responsibility-based folders. Use PascalCase for React components and types, camelCase for functions and values, and Rust's standard snake_case names.
- Keep edits surgical and follow existing patterns. Split new responsibilities into focused modules instead of growing already-large screens or services.
- Add a short, easy-English header to each new source file: purpose, responsibilities, and the important modules or callers it connects to. Add standard documentation to public functions, components, and modules when their inputs, outputs, or side effects are not obvious.
- Explain why non-obvious logic exists, especially lifecycle cleanup, storage migrations, platform workarounds, and security checks. Do not comment self-explanatory lines.
- Use accessible names and keyboard behavior for controls. Keep layouts responsive from narrow mobile widths upward, and honor reduced-motion and performance preferences.
- Keep user-facing state in the shared store where it must survive screen changes. Effects must clean up timers, observers, listeners, and media resources when screens unmount.
- Do not store secrets in source, fixtures, logs, or screenshots. AI keys entered by users stay in local application storage. `GEMINI_API_KEY` is only for the optional playlist evaluation script; `ALLOW_LAN_DRIVES` controls the server-side remote sync route.
- Update `package-lock.json` when dependencies change. Do not add a second package manager or lockfile.
- Keep `tailwindcss` and `@tailwindcss/postcss` on the same release. Review the npm overrides for Next's PostCSS and WebDAV's minimatch during dependency updates; remove an override only after the upstream package provides a patched version and `npm audit` stays clean.

## Quality Standard (Required)

- Use production-grade, reliable, optimized, and maintainable approaches.
- Build mobile-first, responsive layouts and preserve keyboard and accessibility behavior.
- Add useful English comments to all new or changed code; keep explanations accurate and focused.
- Verify relevant changes with the build and tests before declaring them complete.
- Prefer surgical edits over rewrites and preserve the existing architecture and behavior.
- Ask for clarification when a requirement is genuinely ambiguous; do not guess at risky data loss or product behavior.

## Known Decisions and Gotchas

- Memory Saver is on by default and unmounts inactive workspace screens after 10 seconds. It must not unmount the shared player or stop audio. Transition behavior should continue to honor the animation and reduced-motion settings.
- Local filesystem file and directory handles, along with their blob URLs, are released when tracks are removed, disappear during rescans, or their folder is disconnected.
- Adaptive color mode follows the operating system through `lib/theme/colorMode.ts`; keep the initial HTML theme and runtime media-query updates in sync to prevent a dark-theme flash on Windows light mode.
- Playback and notification recovery must be idempotent. Device-change events can arrive repeatedly, so user notifications must not be emitted in a loop for one unchanged output device.
- Native seek commands must report decoder success before the UI treats a seek as complete. Ignore native status polls that started before or during a pending seek so stale positions cannot undo it.
- Batch identification and tag saving must remain owned by the shared background task manager, not by a workspace component. Stop requests take effect after active lookups or a safe per-file archive/write operation finishes.
- The static Tauri export does not contain Next.js server routes. Keep server-only API behavior in the web build and use existing native or client-side integrations for desktop. Do not silently move API handlers away from `app/api/`.
- Tauri local file work uses the app's registered Rust commands. Do not add broad filesystem plugin permissions; change the capability file only when a concrete feature needs them.
- `ALLOW_LAN_DRIVES` is false unless explicitly enabled on the server. Do not broaden private-network access as part of unrelated work.
- The settings UI uses the existing Playback, Audio Engine, Appearance, Local Data, and System categories. Put each control in the category that matches what it changes.
- `app/layout.tsx`, `package.json`, and `src-tauri/tauri.conf.json` each contain release metadata. Keep displayed and native versions aligned when preparing a release.
- CI currently checks the web app, focused import tests, Playwright browser flows, and Rust `cargo check` + `cargo test`. Keep GitHub Actions permissions read-only unless a workflow step needs more.
- Local Playwright browser flows (`npm run test:e2e`) fail the test if any `pageerror` or `console.error` occurs and verify boot navigation across workspace views, keyboard/playback controls, metadata editing, and queue reordering.

## Maintenance Rule

Any change to project structure, features, build or test commands, storage design, or architecture must update this `AGENTS.md` in the same change. Keep `CLAUDE.md`, `GEMINI.md`, `.cursorrules`, and `.github/copilot-instructions.md` as short pointers to this file; do not copy the guide into them.

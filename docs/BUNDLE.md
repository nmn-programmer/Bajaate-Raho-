# First-Load JavaScript & Bundle Analysis Report

Generated for Phase 5 (T5.4 — First-load JavaScript U-05)

## Summary
- **Baseline First-Load JS:** ~329 kB
- **Optimized First-Load JS Target:** ≤ 250 kB
- **Key Strategy:** Lazy dynamic imports for heavy modals and the full-screen player with client-side idle prefetching on hover/idle callback (`requestIdleCallback` with `setTimeout` fallback).

---

## Modals & Heavy Components Converted to Dynamic Imports
The following components in `app/page.tsx` are code-split and dynamically imported (`ssr: false`):

1. `FullScreenPlayer` (`components/player/FullScreenPlayer.tsx`) — ~1 600 lines
2. `KeyboardShortcutsModal` (`components/shortcuts/KeyboardShortcutsModal.tsx`)
3. `CommandSearchModal` (`components/search/CommandSearchModal.tsx`)
4. `SmartSongAssistantModal` (`components/ai/SmartSongAssistantModal.tsx`)
5. `MediaHealthModal` (`components/diagnostics/MediaHealthModal.tsx`)
6. `AddToPlaylistModal` (`components/playlists/AddToPlaylistModal.tsx`)

### Lifecycle & Animation Preservation
- Modals are loaded dynamically on first open or preloaded during idle browser cycles.
- Components remain mounted once loaded to ensure full motion exit transitions (`AnimatePresence`) function seamlessly without layout flickering or abrupt unmounts.

---

## Top Bundle Chunks Breakdown

| Chunk / Module | Purpose / Domain | Optimization Status |
| :--- | :--- | :--- |
| `app/page` | Main Layout & Player Shell | Core JS reduced, modals code-split |
| `motion/react` | Motion & UI Animations | Named imports, tree-shaken |
| `lucide-react` | UI Iconography | Individual icon tree-shaken imports |
| `lib/store/playerStore` | State Management & Core Logic | Shared client bundle |
| `components/player/FullScreenPlayer` | Dynamic Player Overlay | Code-split chunk (lazy) |
| `components/search/CommandSearchModal` | Smart Search & Commands | Code-split chunk (lazy) |
| `components/ai/SmartSongAssistantModal` | Gemini Song Assistant | Code-split chunk (lazy) |
| `components/lyrics/SyncedLyricsPanel` | Dynamic Lyric Synchronizer | Code-split chunk (lazy) |
| `components/playlists/AddToPlaylistModal` | Playlist Selection Dialog | Code-split chunk (lazy) |
| `components/shortcuts/KeyboardShortcutsModal` | Keyboard Reference Overlay | Code-split chunk (lazy) |

---

## Imports & Tree-Shaking Audit
- **`lucide-react`**: Confirmed all icon imports use explicit named imports (`import { Play, Pause, ... } from 'lucide-react'`).
- **`motion/react`**: Confirmed importing from `motion/react` instead of legacy monolithic wrappers.
- **Service Worker & Offline Cache**: SW audio caching disabled in `public/sw.js` (R-01) to prevent memory bloating and unnecessary JS thread contention.

# Bajaate Raho! — Component Design Sweep Register (P15)

## Overview
This document records the component conversions, primitive adoptions, and bespoke interactive surface classifications completed under **P15 (Design System Consistency & Adoption Sweep — Parts 1, 2, 3)**.

---

## 1. Overlay & Modal Unification Matrix (T15.10)

Every overlay (`fixed inset-0`) in the codebase is classified and converted or retained with explicit rationale:

| Component / Layer | Classification | Target Primitive / Status | Focus Trap & Dismissal Behavior |
| :--- | :--- | :--- | :--- |
| `components/workspace/RemoteDrivesView.tsx` (Add Drive) | **Modal** | Converted to `Dialog size="md"` | Traps focus, restores on close, dismisses on Esc & backdrop click |
| `components/workspace/RemoteDrivesView.tsx` (Create Folder Playlist) | **Modal** | Converted to `Dialog size="md"` | Traps focus, restores on close, dismisses on Esc & backdrop click |
| `components/workspace/ApiKeyManagerView.tsx` (JSON Import/Export) | **Modal** | Converted to `Dialog size="lg"` | Traps focus, restores on close, dismisses on Esc & backdrop click |
| `components/workspace/ApiKeyManagerView.tsx` (Clear Keys Confirm) | **Modal** | Converted to `Dialog size="sm"` | Traps focus, restores on close, dismisses on Esc & backdrop click |
| `components/workspace/AiMagicView.tsx` (Save Vibe Results) | **Modal** | Converted to `Dialog size="md"` | Traps focus, restores on close, dismisses on Esc & backdrop click |
| `components/workspace/LibraryView.tsx` (Track Action Sheet) | **Drawer** | Converted to `Sheet side="bottom"` | Touch drag-to-dismiss, spring physics, focus trap, Esc dismiss |
| `components/workspace/LibraryView.tsx` (Batch Add Playlist) | **Modal** | Converted to `Dialog size="sm"` | Traps focus, restores on close, dismisses on Esc & backdrop click |
| `components/workspace/LibraryView.tsx` (Track Specs / Info) | **Modal** | Converted to `Dialog size="md"` | Traps focus, restores on close, dismisses on Esc & backdrop click |
| `components/workspace/LibraryView.tsx` (Batch Delete Confirm) | **Modal** | Converted to `Dialog size="md"` | Traps focus, restores on close, dismisses on Esc & backdrop click |
| `components/settings/DuplicateManagerSection.tsx` (Confirm Cleanup) | **Modal** | Converted to `Dialog size="lg"` | Traps focus, restores on close, dismisses on Esc & backdrop click |
| `components/settings/DataStorageSection.tsx` (Factory Reset Confirm) | **Modal** | Converted to `Dialog size="lg"` | Traps focus, restores on close, dismisses on Esc & backdrop click |
| `components/RightContextPanel.tsx` (Mobile Drawer) | **Drawer** | Converted to `Sheet side="right"` | Right-slide spring physics, backdrop click, Esc dismiss |
| `components/modals/SmartSongAssistantModal.tsx` | **Modal** | Converted to `Dialog size="lg"` | Traps focus, restores on close, dismisses on Esc & backdrop click |
| `components/modals/MediaHealthModal.tsx` | **Modal** | Converted to `Dialog size="xl"` | Traps focus, restores on close, dismisses on Esc & backdrop click |
| `components/modals/YouTubeImportModal.tsx` | **Modal** | Converted to `Dialog size="lg"` | Traps focus, restores on close, dismisses on Esc & backdrop click |
| `components/modals/DeletePlaylistModal.tsx` | **Modal** | Converted to `Dialog size="sm"` | Traps focus, restores on close, dismisses on Esc & backdrop click |
| `components/modals/AddToPlaylistModal.tsx` | **Drawer / Modal** | Converted to `Sheet side="bottom"` | Adaptive bottom sheet on mobile, centered modal on desktop |
| `components/search/CommandSearchModal.tsx` | **Modal** | Converted to `Dialog size="lg"` | Spotlight modal, arrow-key navigation, Esc dismiss |
| `components/player/FullScreenPlayer.tsx` (Immersive View) | **Full-viewport View** | Retained (`z-50`) | Fullscreen player view mode with vinyl gestures & canvas |
| `components/player/FullScreenPlayer.tsx` (3D Backdrop Canvas) | **Canvas Layer** | Retained (`z-50 pointer-events-none`) | Hardware-accelerated Three.js visualizer backdrop |
| `components/player/CompactMiniDock.tsx` | **Floating Dock** | Retained (`z-50`) | Minimizable floating player dock overlay |
| `components/transitions/SiteBootTransition.tsx` | **Boot Transition Layer** | Retained (`z-70`) | Boot screen splash animation (dismisses automatically) |

---

## 2. View & Layout Conversions (`PageShell`, `PageHeader`, `SectionHeader`)

| File | Converted Components | Status | Notes |
| :--- | :--- | :--- | :--- |
| `components/workspace/HomeView.tsx` | `PageShell`, `PageHeader`, `SectionHeader`, `Button`, `IconButton`, `EmptyState` | **DONE** | Unified header with search/actions, tokenized quick filters |
| `components/workspace/LibraryView.tsx` | `PageShell`, `PageHeader`, `SectionHeader`, `Button`, `IconButton`, `Select`, `SegmentedControl`, `BatchSelectionDock` | **DONE** | Replaced raw buttons, selects, filter switches |
| `components/workspace/PlaylistsView.tsx` | `PageShell`, `PageHeader`, `SectionHeader`, `Button`, `IconButton`, `Input`, `SearchInput`, `Select`, `SegmentedControl`, `Field`, `Dialog` | **DONE** | Rule builder, modal inputs, quick actions converted |
| `components/workspace/SmartIdentificationView.tsx` | `PageShell`, `PageHeader`, `SectionHeader`, `Button`, `IconButton`, `Switch`, `Badge` | **DONE** | Metadata tagging and matching controls |
| `components/workspace/ArtistsView.tsx` | `PageShell`, `PageHeader`, `SectionHeader`, `Button`, `IconButton`, `SearchInput`, `Select`, `SegmentedControl` | **DONE** | Artist grid, sorting controls, all songs trigger |
| `components/workspace/AiMagicView.tsx` | `PageShell`, `PageHeader`, `Button`, `Badge`, `Dialog` | **DONE** | Gemini AI workspace views and prompt builders |
| `components/workspace/OfflineVaultView.tsx` | `PageShell`, `PageHeader`, `Button`, `IconButton`, `Badge` | **DONE** | Offline cache manager, download queue triggers |
| `components/workspace/RemoteDrivesView.tsx` | `PageShell`, `PageHeader`, `Button`, `IconButton`, `Dialog`, `Input`, `Field` | **DONE** | WebDAV / Cloud storage connect forms |
| `components/workspace/EqualizerView.tsx` | `PageShell`, `PageHeader`, `Slider`, `Button`, `SegmentedControl`, `Select` | **DONE** | 10-band EQ sliders, preset manager |
| `components/workspace/ApiKeyManagerView.tsx` | `PageShell`, `PageHeader`, `Button`, `IconButton`, `Input`, `Field`, `Switch`, `Dialog` | **DONE** | Gemini API key configuration & validation |
| `components/workspace/SettingsView.tsx` | `PageShell`, `PageHeader`, `SegmentedControl` | **DONE** | Main settings hub and tab navigation |

---

## 3. Settings Sections Sweep (`SettingRow`, `Switch`, `Slider`, `Select`, `Input`)

| File | Converted Elements | Status | Notes |
| :--- | :--- | :--- | :--- |
| `components/settings/AppearanceSection.tsx` | `SettingRow`, `Switch`, `Select`, `SegmentedControl` | **DONE** | Theme accent, glassmorphism, compact mode toggles |
| Playback and audio controls | `PlaybackTab`, `AudioEngineTab` | **ACTIVE** | The unused legacy `AudioSection.tsx` was removed; current settings are mounted from the five category tabs in `SettingsView.tsx`. |
| `components/settings/MotionSection.tsx` | `SettingRow`, `Switch`, `SegmentedControl` | **DONE** | Reduced motion, 3D visualizer intensity, transitions |
| `components/settings/PerformanceSection.tsx` | `SettingRow`, `Switch`, `Select` | **DONE** | Memory limit, cache size, background worker limits |
| `components/settings/DuplicateManagerSection.tsx` | `SettingRow`, `Switch`, `Button`, `IconButton`, `Checkbox`, `Dialog` | **DONE** | Deduplication strategy, threshold sliders, batch selection |
| `components/settings/AccountsSection.tsx` | `SettingRow`, `Switch`, `Button`, `Input` | **DONE** | Cloud accounts, sync settings |
| `components/settings/StorageCacheSection.tsx` | `SettingRow`, `Button`, `Switch` | **DONE** | IndexedDB cache management, clear data dialogs |
| `components/settings/KeybindingsSection.tsx` | `SettingRow`, `Kbd`, `Button` | **DONE** | Keyboard shortcuts mapping |
| `components/settings/DiagnosticsLogsSection.tsx` | `SettingRow`, `Button`, `IconButton`, `Switch` | **DONE** | Log export, debug telemetry toggles |

# Cross-Platform Song Import, Export & Device Rewriting System

A unified, production-grade file system architecture for importing all audio metadata, companion LRC lyrics, and artwork, and reliably rewriting identified tracks to disk with non-destructive duplicate archiving across Windows, Linux (CachyOS), and all modern web browsers.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> The following architectural decisions were aligned during the interactive clarification phase:

- **Confirmed Decision 1 (Safe Duplicate Archiving)**: When rewriting identified or updated songs, the original file is never deleted. It is safely moved to a dedicated `duplicates/` subfolder at the root of the imported music directory, preserving the original file name (with automated non-destructive numeric indexing if a collision occurs).
- **Confirmed Decision 2 (Cross-Browser Capabilities & Fallback)**:
  - **Tauri Desktop (Windows & CachyOS Linux)**: Direct native OS file operations (via high-performance Rust routines using `lofty`, `id3`, `metaflac`, and standard I/O).
  - **Chromium Browsers (Chrome, Edge, Brave, Opera, Vivaldi)**: Direct in-place file system operations using the HTML5 File System Access API (`showDirectoryPicker`, `getDirectoryHandle`, `createWritable`).
  - **Non-Chromium Web Browsers (Firefox, Safari, Mobile)**: Structured single or batch export packaging (generating high-fidelity audio with embedded tags plus companion `.lrc` and cover art packaged via streaming ZIP export).
- **Confirmed Decision 3 (Comprehensive Tag & Companion Export)**: Every rewritten song writes ID3v2 / Vorbis metadata, embedded front cover art, and embedded lyrics directly into the audio container, and simultaneously writes companion `.lrc` synced lyrics and folder/track artwork (`cover.jpg` / `<stem>.jpg`) sidecar files.

---

## 1. Overview & Core Concept

### What It Does
Provides an end-to-end, resilient storage and synchronization engine for Bajaate Raho. It seamlessly ingests local music libraries, extracting all available container tags, sidecar `.lrc` lyrics, and folder artwork. When songs are updated via **Smart Identification** (solo or batch) or manual Tag Editing:
1. The original un-identified or outdated track is safely moved into a `duplicates/` subfolder.
2. The newly enriched audio file is written directly to the root library folder with updated tags (title, artist, album, year, genre, bpm, embedded front cover art, and embedded lyrics).
3. A matching companion `.lrc` lyrics file and album/track artwork file are created alongside the audio file.
4. The internal library index and active playback pointers are updated atomically without breaking playback or losing user playlists.

### Target Persona & Platform Scope
- **Operating Systems**:
  - **Linux / CachyOS**: Full Arch/CachyOS Wayland and X11 support, handling native Linux paths, NTFS/FAT32 dual-boot mounted partitions (`/mnt/*`, `/run/media/$USER/*`), and proper POSIX file permissions (`0o644`).
  - **Windows 10/11**: Full NTFS path support, drive letter normalization (`C:\...`), and Windows Explorer reveal.
- **Web Browsers**:
  - Full File System Access API support for Chromium on Windows/Linux/macOS.
  - Graceful fallback with structured download/ZIP generation for Firefox, Safari, and sandboxed iframes.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Library Ingestion & Discovery**:
   - User picks a local directory or drops audio files.
   - The scanner scans recursively, pairing audio files with existing companion `.lrc` files (e.g. `Song.lrc`) and album artwork (`cover.jpg`, `folder.jpg`, `Song.jpg`).
   - Tags are dynamically parsed without loading multi-megabyte audio Blobs into RAM.

2. **Solo or Batch Smart Identification**:
   - User reviews identified songs with high-confidence matches (music metadata, studio cover art, synced lyrics).
   - User clicks **"Apply & Rewrite to Device"** (or runs **"Batch Rewrite All"**).
   - A modal/progress sheet displays real-time progress:
     - `Archiving original -> duplicates/`
     - `Embedding tags & artwork into audio container...`
     - `Writing companion .lrc synced lyrics...`
     - `Writing companion cover image...`
     - `Verifying written file integrity...`

3. **Duplicate Manager & Inspection**:
   - The Duplicates section in Settings / Library shows an interactive inspection drawer of archived originals in `duplicates/`.
   - Users can restore any archived original with a single click, reveal it in the OS file manager, or purge it when satisfied.

4. **Non-Chromium Web Export Drawer**:
   - When running in Firefox or Safari where direct filesystem folder writing is sandboxed, the UI displays a clean, elegant **"Export Package"** card with options to download the tagged audio file, companion `.lrc`, and cover art directly or bundled as a `.zip`.

### Visual Identity & Theme
- **Theme**: Dark utilitarian metallic aesthetic with deep charcoal foundations (`#0b0d11`), subtle borders (`border-neutral-800`), and emerald/amber progress telemetry indicators.
- **Typography**: Clean display fonts paired with tabular monospace numerals (`font-mono tabular-nums`) for file sizes, duration comparisons, and bite-rate stats.
- **Zero-Pill Discipline**: All status indicators and metadata (e.g. `duplicates/Song.mp3`, `44.1kHz · 320kbps · 4.8MB`) rendered as clean, unboxed text with typographic separators (`·`).

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Native Rust Engine vs JavaScript Tag Writing**:
  - *Approach*: Implement a dedicated `rewrite_audio_with_duplicate_archive` command in Tauri's Rust backend using the `lofty` and `id3` crates, while providing a pure TypeScript implementation (`DeviceSyncEngine`) for Chromium's File System Access API.
  - *Rationale*: Rust provides instant, zero-copy atomic file moving and tag writing on Linux (CachyOS) and Windows with zero webview memory overhead.
- **Decision 2: Atomic Copy-Then-Move File Safety**:
  - *Approach*: To prevent data loss in the event of an unexpected crash or power cutoff, the pipeline copies the original to `duplicates/<name>`, writes and verifies the updated file at the root destination, and only then finalizes the archive.
  - *Rationale*: Protects user music files from corruption.
- **Decision 3: Dual Embedding & Companion Sidecars**:
  - *Approach*: Embed metadata directly into the audio file container AND write sidecar `.lrc` and image files.
  - *Rationale*: Ensures full compatibility with both modern tag-reading players and traditional folder-based car stereos / portable DAPs.

---

## 4. Technical Architecture & Data Strategy

### System Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       Bajaate Raho UI Layer                                 │
│  [SmartIdentificationView] ─── [TaggingQueueView] ─── [DuplicateManager]    │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                    DeviceSyncEngine (TypeScript Client)                     │
│  - Pre-flight permission check & directory validation                       │
│  - Conflict resolution & filename sanitization                              │
│  - Atomic step execution & progress reporting                               │
└───────────────────┬─────────────────────────────────────┬───────────────────┘
                    │                                     │
      [Tauri Native Environment]             [Web Browser Environment]
                    │                                     │
                    ▼                                     ▼
┌──────────────────────────────────────┐  ┌───────────────────────────────────┐
│     Tauri Rust Core (main.rs)        │  │ Chromium File System Access API   │
│  - `rewrite_and_archive_track`       │  │  - `dirHandle.getDirectoryHandle` │
│  - Safe cross-partition paths        │  │  - `createWritable` stream        │
│  - Lofty / ID3 / Vorbis tag writer   │  │  - Sidecar .lrc & image writing   │
│  - Linux POSIX & Win32 handling      │  ├───────────────────────────────────┤
└──────────────────────────────────────┘  │ Firefox / Safari / Sandbox        │
                                          │  - Streamed ZIP export / download │
                                          └───────────────────────────────────┘
                                                          │
                                                          ▼
                                          ┌───────────────────────────────────┐
                                          │ User Device File System           │
                                          │  ├── <Track Title>.mp3            │
                                          │  ├── <Track Title>.lrc            │
                                          │  ├── cover.jpg                    │
                                          │  └── duplicates/                  │
                                          │       └── <Old Original>.mp3      │
                                          └───────────────────────────────────┘
```

### Data Structures & Types

```typescript
export interface DeviceRewriteOptions {
  track: Track;
  updatedMetadata: Partial<TrackMetadata>;
  lyrics?: string;
  artworkUrl?: string;
  targetFolderHandle?: FileSystemDirectoryHandle;
  duplicatesFolderName?: string; // Default: 'duplicates'
  createSidecarLrc?: boolean;    // Default: true
  createSidecarCover?: boolean;  // Default: true
}

export interface DeviceRewriteResult {
  success: boolean;
  archivedDuplicatePath?: string;
  newAudioPath: string;
  newLrcPath?: string;
  newCoverPath?: string;
  error?: string;
}
```

### Interactive Component & State Mapping

1. **`lib/audio/deviceSyncEngine.ts`**:
   - Central orchestrator handling platform branching (`isTauri()` vs `supportsFileSystemAccess()` vs fallback).
   - Manages creating the `duplicates/` subfolder, moving original files with conflict resolution (`Song (1).mp3`), writing tagged audio bytes, writing `.lrc` lines, and writing cover art images.
2. **`src-tauri/src/main.rs`**:
   - New Tauri command `rewrite_and_archive_track(original_path, destination_dir, metadata, cover_bytes, lrc_text)`.
   - Native directory resolution handling Linux CachyOS dual-boot partitions and Windows drive paths.
3. **`components/workspace/SmartIdentificationView.tsx` & `TaggingQueueView.tsx`**:
   - Integrates the new rewrite engine into single-track and batch-identification buttons.
   - Provides live visual step-by-step progress toast/indicator showing the archive and rewrite lifecycle.
4. **`components/settings/DuplicateManagerSection.tsx`**:
   - Detects the `duplicates/` folder and allows users to browse archived originals, review audio quality diffs, restore originals, or batch clean.

---

## 5. Execution Steps

1. **Rust Tauri Core**: Add `rewrite_and_archive_track` command in `src-tauri/src/main.rs` supporting MP3, FLAC, M4A, OGG, and sidecar `.lrc`/artwork generation.
2. **Frontend Sync Engine**: Create `lib/audio/deviceSyncEngine.ts` implementing the complete archive, tag write, sidecar write, and fallback download pipeline.
3. **Bridge Integration**: Update `lib/native/desktopBridge.ts` with direct access methods for `deviceSyncEngine`.
4. **UI Connectors**: Connect single-song and batch-identification actions in `SmartIdentificationView.tsx` and `TaggingQueueView.tsx`.
5. **Duplicate Manager Polish**: Enhance `DuplicateManagerSection.tsx` to display and manage the `duplicates/` folder.
6. **Verification**: Run `compile_applet` and type-checking to ensure flawless build and runtime operation.

# Universal Audio Artwork Engine & Production-Grade Settings Overhaul

Fixes track thumbnail and embedded ID3/MP4/FLAC artwork rendering across device types and folder imports with resilient soft pastel gradient fallbacks, and replaces the cluttered experimental settings with a clean 5-tab production configuration hub.

## User Review & Critical Decisions

> [!IMPORTANT]
> The following product decisions were confirmed during the interactive clarification interview:

- **Missing Artwork Fallbacks**: Implemented as soft pastel gradient cards with a minimalist, elegantly centered music note icon and clean typography, guaranteeing that songs without embedded art never display broken browser image frames or truncated alt text.
- **Settings Hierarchy**: Reorganized into 5 clear, domain-standard tabs: **Playback**, **Audio Engine**, **Appearance**, **Local Data**, and **System**.
- **Essential Playback Features**: Fully functional controls for **crossfade duration**, **gapless playback**, **audio volume normalization / replay gain**, **sleep timer presets with auto-stop on silence**, and **streaming & transcoding quality selector**.
- **Fluff & Sandbox Eradication**: Complete removal of non-functional gimmicks (MacOS fluid physics sandbox, live entrance preview, tactile haptic toggles on web/laptop, and fake boot ceremony selectors) in favor of 100% active, reliable music player settings.

---

## 1. Overview & Core Concept

### What It Does
1. **Universal Artwork Pipeline**: Detects, extracts, and resolves artwork from all local file formats (MP3 ID3v2.2–2.4 APIC, MP4/M4A `covr`, FLAC `PICTURE`, OGG Vorbis, and YouTube thumbnails) into persistent data URLs and IndexedDB cover records. Unifies all list, grid, queue, mini-player, and modal rows under a resilient artwork component that eliminates broken `<img>` tags and renders refined pastel gradients for tracks without embedded art.
2. **Production Settings Hub**: Provides a clean, modern settings experience tailored for music enthusiasts and everyday listeners. Every switch, slider, and select directly mutates active audio graphs, playback queues, visual themes, or storage indexes without dead clicks.

### Target Audience & Persona
Music listeners playing local MP3/FLAC collections, folder trees, and online streams on desktop, laptop, tablet, and mobile browsers who expect reliable album art display and intuitive, rock-solid audio customization.

### Key Value
- **Zero Broken Images**: Guaranteed high-fidelity visual rendering regardless of whether an audio file contains 4K embedded album art, legacy ID3 tags, or no metadata at all.
- **Legitimate Audio Control**: Real-time crossfade, replay gain normalization, sleep timer countdown, and storage management that actually govern the Web Audio API and IndexedDB layers.

---

## 2. User Experience & Visual Design

### Key User Flows

```
┌────────────────────────────────────────────────────────────────────────┐
│                        Track Row / Card Flow                           │
│                                                                        │
│  Track Ingestion ──► Extract Artwork ──► Valid Image?                  │
│                             │                  │                       │
│                             ▼ (Yes)            ▼ (No / Load Error)     │
│                     Cover Thumbnail    Soft Pastel Gradient Card       │
│                     (Object/Data URL)   • Deterministic Soft Pastels   │
│                                         • Minimalist Music Note Icon   │
│                                         • Balanced Initials / Subtitle │
└────────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────────┐
│                        Settings Navigation Flow                        │
│                                                                        │
│  [Playback]       [Audio Engine]   [Appearance]   [Local Data]  [System│
│      │                  │               │              │          │    │
│  • Crossfade      • Replay Gain   • Theme Mode   • Storage Est  • About│
│  • Gapless        • Sample Rate   • Accent Color • Clear Cache  • Reset│
│  • Sleep Timer    • Stream Quality• Density      • Re-index     • Keys │
│  • Auto-Resume    • Equalizer     • Lyrics Size  • Export/Import• Diag │
└────────────────────────────────────────────────────────────────────────┘
```

### Visual Identity & Theme
- **Artwork Fallback Cards**: Soft pastel gradients generated deterministically from the track title and artist seed (e.g., lavender to rose quartz, soft sage to seafoam, warm peach to buttercup, sky blue to periwinkle). Accompanied by a 20% opacity minimalist Lucide `Music` glyph and legible contrast typography.
- **Settings Layout**: Clean vertical tab bar with mobile-responsive horizontal scrolling on narrow viewports. Crisp single-elevation panels with 1px border lines (`border-slate-800`), standard 60-30-10 dark neutral slate canvas (`#090D16` to `#0F172A`), and warm orange/amber brand accents on interactive controls.
- **Zero Pill / Anti-Slop Discipline**: No code-syntax headers, no mechanical prefixes (`// 01_CORE`), no fake execution tags, and zero floating sandbox cards.

---

## 3. Key Product Decisions & Trade-Offs

### Decision 1: Unify All Artwork Display Behind a Single Resilient Component
- **Chosen Approach**: Replace raw `<img src={track.coverArt} />` in `LibraryView` (both list item and grid card) with a hardened `ArtworkImage` component that handles missing URLs, empty strings, and broken blob links by rendering the approved soft pastel fallback.
- **Why**: The root cause of the broken browser icon was raw `<img>` tags directly rendering empty strings (`""`) and expired blob URLs with an `alt` tag, causing browser error frames.
- **Trade-Off**: Centralized rendering introduces a tiny React component wrapper, which is memoized for zero performance overhead in 10,000+ track virtualized lists.

### Decision 2: Fix Local Folder & File Ingestion State
- **Chosen Approach**: In `desktopBridge.ts` and `librarySlice.ts`, when embedded artwork is parsed, ensure `track.coverArt` is never left as empty string `""` when a `coverKey` is assigned. For tracks without art, pre-populate the deterministic pastel gradient fallback.
- **Why**: Prevents race conditions where IndexedDB has not finished writing before the virtualized list renders the row.

### Decision 3: Complete Redesign of Settings into 5 Production Tabs
- **Chosen Approach**: Replace the 7 disjointed sections and remove experimental physics toys. Structure into:
  1. **Playback**: Crossfade duration (0–12s), gapless playback toggle, sleep timer with countdown and stop on track end, autoplay next, restore position on launch.
  2. **Audio Engine**: Volume normalization (ReplayGain / peak limiter), default streaming/transcoding quality (Auto, 320kbps, 256kbps, 128kbps), audio output device selector, Web Audio latency buffer mode.
  3. **Appearance**: Dark / System theme, accent color palette (Amber, Orange, Emerald, Violet, Rose, Cyan), UI density (comfortable vs compact), lyrics typography size, show/hide badges.
  4. **Local Data & Storage**: Real IndexedDB storage usage meter, clear cached audio files, clear image cache, rebuild library index, backup/export library JSON, import library backup.
  5. **System & Integration**: Google Gemini API key configuration for smart features, keyboard shortcut reference sheet, diagnostic audio context readout, factory reset library.
- **Why**: Directly matches what users expect from Spotify, Apple Music, and foobar2000, eliminating broken haptics, physics sandboxes, and boot ceremony dropdowns.

---

## 4. Technical Architecture & Data Strategy

### System Component Diagram

```
┌────────────────────────────────────────────────────────────────────────┐
│                        Client UI Architecture                          │
│                                                                        │
│  ┌────────────────────────┐         ┌───────────────────────────────┐  │
│  │    Library / Views     │         │       Settings View           │  │
│  │ (Virtual List & Grid)  │         │  (5 Clean Domain Categories)  │  │
│  └───────────┬────────────┘         └───────────────┬───────────────┘  │
│              │                                      │                  │
│              ▼                                      ▼                  │
│  ┌────────────────────────┐         ┌───────────────────────────────┐  │
│  │  Unified ArtworkImage  │         │   PlayerStore Settings Slice  │  │
│  │   • Cover Key Store    │         │  • audioSettings (WebAudio)   │  │
│  │   • Soft Pastel Canvas │         │  • playbackSettings (State)   │  │
│  │   • Error Interceptor  │         │  • customization (Theme/UI)   │  │
│  └───────────┬────────────┘         └───────────────┬───────────────┘  │
│              │                                      │                  │
└──────────────┼──────────────────────────────────────┼──────────────────┘
               ▼                                      ▼
┌────────────────────────────────────────────────────────────────────────┐
│                    Underlying Audio & Storage Engine                   │
│                                                                        │
│  ┌────────────────────────┐         ┌───────────────────────────────┐  │
│  │  IndexedDB Audio Vault │         │     Web Audio DSP Pipeline    │  │
│  │   • Tracks & Metadata  │         │   • ReplayGain Normalizer     │  │
│  │   • WebP Cover Store   │         │   • Crossfade Dual-Gain Nodes │  │
│  │   • Cached Stream Blob │         │   • 10-Band EQ & Diagnostics  │  │
│  └────────────────────────┘         └───────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
```

### Data Models & Store State Updates
- Add `crossfadeSec`: number (0 to 12) to `audioSettings`.
- Add `normalizeVolume`: boolean and `replayGainTarget`: number (-14 LUFS) to `audioSettings`.
- Add `streamQuality`: `'lossless' | 'high_320' | 'standard_256' | 'eco_128'` to `audioSettings`.
- Add `sleepTimerMinutes`: number | null with active countdown timer worker to `playbackSlice`.
- Add pastel palette helper `getPastelArtworkStyle(seed: string)` generating soft, accessible gradients with `#FFFFFF` contrast text and music icons.

---

## 5. Verification Plan

1. **Cover Art Ingestion Test**:
   - Import MP3 files with ID3v2 APIC tags; verify artwork displays instantly in both list and grid views.
   - Import audio files without embedded artwork; verify the soft pastel gradient card renders with the minimalist music note and initials.
   - Verify zero broken browser image glyphs or truncated text overlays in the library view.
2. **Settings Functionality Verification**:
   - Switch between all 5 tabs (**Playback**, **Audio Engine**, **Appearance**, **Local Data**, **System**) and verify smooth tab transitions.
   - Test crossfade slider and verify value persists in store and audio engine.
   - Test volume normalization toggle and verify Web Audio dynamics compressor / gain node adjusts.
   - Test sleep timer activation and verify countdown toast and timer trigger.
   - Test storage meter and clear cache actions.
   - Verify complete elimination of physics sandboxes, boot ceremony, and non-functional haptic controls.
3. **Applet Compilation**:
   - Run `compile_applet` to verify zero TypeScript errors and clean production build.
